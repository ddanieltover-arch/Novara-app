/**
 * Novara Financial — Resend Email Engine Verification Suite
 * Tests strict recipient rules, idempotency, state machine, failure handling,
 * hard bounces, HTML escaping, template size, test-inbox override & kill switch.
 */

import { emailService, type ResendSendFn } from './email.service.ts';
import { orderStatusService } from './order-status.service.ts';
import { renderOrderEmail } from './templates.ts';

export async function runEmailVerification() {
  const results: Array<{ check: string; passed: boolean; detail: string }> = [];
  const sentPayloads: Array<{
    to: string[];
    replyTo?: string;
    subject: string;
    html: string;
    idempotencyKey?: string;
    tags?: Array<{ name: string; value: string }>;
  }> = [];

  const prevEnv = {
    EMAIL_ENABLED: process.env.EMAIL_ENABLED,
    ADMIN_ORDER_EMAILS: process.env.ADMIN_ORDER_EMAILS,
    EMAIL_TEST_RECIPIENT: process.env.EMAIL_TEST_RECIPIENT,
    NEW_ORDER_ADMIN_TRIGGER: process.env.NEW_ORDER_ADMIN_TRIGGER,
  };

  process.env.EMAIL_ENABLED = 'true';
  process.env.ADMIN_ORDER_EMAILS = 'ops-admin@novara.example';
  process.env.NEW_ORDER_ADMIN_TRIGGER = 'created';
  delete process.env.EMAIL_TEST_RECIPIENT;

  emailService.clearForTesting();
  orderStatusService.clearForTesting();

  let msgCounter = 0;
  const mockSend: ResendSendFn = async (payload, options) => {
    sentPayloads.push({
      to: payload.to,
      replyTo: payload.replyTo,
      subject: payload.subject,
      html: payload.html,
      idempotencyKey: options?.idempotencyKey,
      tags: payload.tags,
    });
    msgCounter += 1;
    return { data: { id: `re_mock_${msgCounter}` }, error: null };
  };
  emailService.setSendAdapterForTesting(mockSend);

  // 1. New order creates 1 customer + 1 admin SEPARATE send; double-submit creates only 1 order & 2 sends total
  const orderInput = {
    idempotencyKey: 'idem-order-1001',
    orderNumber: 'NV-1001',
    currency: 'USD',
    customerName: 'Alex Buyer',
    customerEmail: 'alex.buyer@example.com',
    customerPhone: '+15551234567',
    items: [{ name: 'Starter Kit', sku: 'SKU-1', variant: 'Standard', quantity: 1, unitPrice: '$50.00', lineTotal: '$50.00' }],
    subtotal: '$50.00',
    total: '$50.00',
    paymentMethod: 'Card',
    shippingAddress: 'Austin, TX',
  };

  const firstCreate = await orderStatusService.createOrder(orderInput);
  const dupCreate = await orderStatusService.createOrder(orderInput);
  const customerInitial = sentPayloads.filter((p) => p.to.includes('alex.buyer@example.com'));
  const adminInitial = sentPayloads.filter((p) => p.to.includes('ops-admin@novara.example'));
  const adminLeakedCustomerEmail = adminInitial.some((p) => p.html.includes('alex.buyer@example.com'));
  const customerLeakedAdminEmail = customerInitial.some((p) => p.html.includes('ops-admin@novara.example'));

  results.push({
    check: 'New order sends separately to customer and admin (idempotent)',
    passed:
      !firstCreate.duplicate &&
      dupCreate.duplicate &&
      sentPayloads.length === 2 &&
      customerInitial.length === 1 &&
      adminInitial.length === 1 &&
      !adminLeakedCustomerEmail &&
      !customerLeakedAdminEmail,
    detail: `totalSends=${sentPayloads.length}, cust=${customerInitial.length}, admin=${adminInitial.length}, dup=${dupCreate.duplicate}`,
  });

  // 2. Every status change sends to CUSTOMER ONLY, zero to admin
  const beforeStatusCount = sentPayloads.length;
  await orderStatusService.updateOrderStatus(firstCreate.order.id, 'paid', { actor: 'webhook' });
  await orderStatusService.updateOrderStatus(firstCreate.order.id, 'paid', { actor: 'webhook-replay' }); // same status no-op
  await orderStatusService.updateOrderStatus(firstCreate.order.id, 'processing', { actor: 'admin' });
  await orderStatusService.updateOrderStatus(firstCreate.order.id, 'shipped', {
    actor: 'admin',
    trackingInfo: { carrier: 'DHL', number: 'TRK-9' },
  });
  await orderStatusService.updateOrderStatus(firstCreate.order.id, 'delivered', { actor: 'carrier' });
  await orderStatusService.updateOrderStatus(firstCreate.order.id, 'partially_refunded', {
    actor: 'finance',
    refundInfo: { amount: '$10.00' },
  });
  await orderStatusService.updateOrderStatus(firstCreate.order.id, 'refunded', {
    actor: 'finance',
    refundInfo: { amount: '$50.00' },
  });

  const statusPayloads = sentPayloads.slice(beforeStatusCount);
  const adminGotStatus = statusPayloads.some((p) => p.to.includes('ops-admin@novara.example'));
  const allToCustomer = statusPayloads.every((p) => p.to.length === 1 && p.to[0] === 'alex.buyer@example.com');

  results.push({
    check: 'Status changes go to customer only (zero admin sends, no same-status dupes)',
    passed: statusPayloads.length === 6 && !adminGotStatus && allToCustomer,
    detail: `statusSends=${statusPayloads.length}, adminGotStatus=${adminGotStatus}`,
  });

  // 3. Hard guard blocks direct admin send on status event
  let guardBlocked = false;
  try {
    await emailService.sendOnce({
      entityId: firstCreate.order.id,
      eventType: 'shipped',
      template: 'shipped',
      recipientRole: 'admin',
      to: 'ops-admin@novara.example',
      rendered: renderOrderEmail('shipped', { ...orderInput, orderDate: '2026-12-23' }, 'http://localhost:3000'),
    });
  } catch (err: any) {
    guardBlocked = String(err?.message).includes('RECIPIENT_RULE_VIOLATION');
  }
  results.push({
    check: 'Recipient-rule guard blocks admin on status events',
    passed: guardBlocked,
    detail: `guardBlocked=${guardBlocked}`,
  });

  // 4. Invalid status transition rejected
  let invalidRejected = false;
  try {
    await orderStatusService.updateOrderStatus(firstCreate.order.id, 'processing', { actor: 'test' });
  } catch (err: any) {
    invalidRejected = String(err?.message).includes('INVALID_STATUS_TRANSITION');
  }
  results.push({
    check: 'Invalid transition rejected by state machine',
    passed: invalidRejected,
    detail: `invalidRejected=${invalidRejected}`,
  });

  // 5. Email failure does NOT fail order creation; retries run and log fails cleanly
  emailService.setSendAdapterForTesting(async () => ({ data: null, error: { message: 'rate_limit', statusCode: 429 } }));
  const resilientOrder = await orderStatusService.createOrder({
    ...orderInput,
    idempotencyKey: 'idem-order-fail',
    orderNumber: 'NV-1002',
  });
  const failedLog = emailService.listSanitizedLogs().find((l) => l.entityId === resilientOrder.order.id);
  results.push({
    check: 'Provider failure retries and never blocks order creation',
    passed: Boolean(resilientOrder.order.id) && failedLog?.status === 'failed' && failedLog?.attempts === 3,
    detail: `orderOk=${Boolean(resilientOrder.order.id)}, status=${failedLog?.status}, attempts=${failedLog?.attempts}`,
  });

  // 6. Hard bounce flags recipient email
  emailService.setSendAdapterForTesting(mockSend);
  const bounceEntry = await emailService.sendOnce({
    entityId: 'bounce-test',
    eventType: 'order_received',
    template: 'order_received',
    recipientRole: 'customer',
    to: 'bad@invalid.example',
    rendered: renderOrderEmail('order_received', { ...orderInput, orderDate: '2026-12-23' }, 'http://localhost:3000'),
  });
  emailService.applyDeliveryEvent(bounceEntry, 'email.bounced', true);
  results.push({
    check: 'Hard bounce flags email as bounced',
    passed: bounceEntry.status === 'bounced' && emailService.isEmailFlaggedBounced('bad@invalid.example'),
    detail: `status=${bounceEntry.status}`,
  });

  // 7. HTML escaping prevents XSS & HTML stays under Gmail 100 KB limit
  const xssRendered = renderOrderEmail(
    'order_received',
    {
      ...orderInput,
      orderDate: '2026-12-23',
      customerName: '<script>alert("xss")</script>',
    },
    'http://localhost:3000',
  );
  const byteSize = Buffer.byteLength(xssRendered.html, 'utf8');
  results.push({
    check: 'Templates escape HTML input and stay under 100 KB',
    passed: !xssRendered.html.includes('<script>') && xssRendered.html.includes('&lt;script&gt;') && byteSize < 100_000,
    detail: `bytes=${byteSize}, escaped=${xssRendered.html.includes('&lt;script&gt;')}`,
  });

  // 8. EMAIL_TEST_RECIPIENT override redirects outbound mail in non-production
  process.env.EMAIL_TEST_RECIPIENT = 'qa-inbox@novara.example';
  sentPayloads.length = 0;
  await emailService.sendOnce({
    entityId: 'redirect-test',
    eventType: 'welcome',
    template: 'welcome',
    recipientRole: 'customer',
    to: 'real-customer@example.com',
    rendered: { subject: 'Welcome', html: '<p>Hi</p>', text: 'Hi' },
  });
  results.push({
    check: 'EMAIL_TEST_RECIPIENT redirects mail in non-production',
    passed: sentPayloads[0]?.to[0] === 'qa-inbox@novara.example',
    detail: `routedTo=${sentPayloads[0]?.to[0]}`,
  });

  // 9. EMAIL_ENABLED=false kill switch skips sending
  process.env.EMAIL_ENABLED = 'false';
  const killedEntry = await emailService.sendOnce({
    entityId: 'kill-test',
    eventType: 'welcome',
    template: 'welcome',
    recipientRole: 'customer',
    to: 'anyone@example.com',
    rendered: { subject: 'Test', html: '<p>Test</p>', text: 'Test' },
  });
  results.push({
    check: 'Kill switch EMAIL_ENABLED=false stops outbound sends',
    passed: killedEntry.status === 'skipped_disabled',
    detail: `status=${killedEntry.status}`,
  });

  // Restore env
  for (const [k, v] of Object.entries(prevEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  emailService.clearForTesting();
  orderStatusService.clearForTesting();

  return results;
}
