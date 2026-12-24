/**
 * Novara Financial — Single Resend Mail Wrapper, Idempotent Outbox & Webhook Handler
 *
 * Hard rules enforced here:
 * - No other module calls Resend directly.
 * - New order emails send separately to customer and admin (never CC/BCC).
 * - Order status-change emails go to CUSTOMER ONLY (admin sending hard-blocked).
 * - Idempotency enforced by unique key `entityId:eventType:recipientRole`
 *   plus Resend's `idempotencyKey` option.
 * - EMAIL_ENABLED=false acts as an immediate kill switch.
 * - EMAIL_TEST_RECIPIENT redirects all outbound mail in non-production.
 * - Never exposes API keys, full email bodies, or raw recipient addresses in logs.
 */

import crypto from 'node:crypto';
import { Resend } from 'resend';
import {
  EmailTemplateId,
  RenderedEmail,
  renderAuthEmail,
  renderContactEmails,
  renderOrderEmail,
  type OrderTemplateData,
} from './templates.ts';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';

export type RecipientRole = 'customer' | 'admin' | 'sender';
export type EmailDeliveryStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'skipped_disabled'
  | 'skipped_unconfigured';

export interface EmailLogEntry {
  id: string;
  idempotencyKey: string;
  entityId: string;
  eventType: string;
  template: EmailTemplateId;
  recipientRole: RecipientRole;
  recipientMasked: string;
  /** Internal flag only; never returned raw in public logs */
  bouncedHard: boolean;
  subject: string;
  status: EmailDeliveryStatus;
  providerMessageId: string | null;
  attempts: number;
  lastError: string | null;
  redirectedToTestInbox: boolean;
  createdAt: string;
  updatedAt: string;
  /** Stored only for explicit logged admin resend action (never exposed in API responses) */
  _toAddress: string;
  _replyTo?: string;
  _html: string;
  _text: string;
}

export interface ContactInquiryRecord {
  id: string;
  referenceId: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  createdAt: string;
}

const CUSTOMER_ONLY_STATUS_EVENTS = new Set<string>([
  'paid',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
  'partially_refunded',
]);

export function maskEmail(address: string): string {
  const [local, domain] = address.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export type ResendSendFn = (
  payload: {
    from: string;
    to: string[];
    replyTo?: string;
    subject: string;
    html: string;
    text: string;
    tags?: Array<{ name: string; value: string }>;
  },
  options?: { idempotencyKey?: string },
) => Promise<{ data?: { id?: string } | null; error?: { message?: string; statusCode?: number } | null }>;

export class EmailService {
  private readonly logger = new StructuredLogger('EmailService');
  private readonly logsByKey = new Map<string, EmailLogEntry>();
  private readonly logsById = new Map<string, EmailLogEntry>();
  private readonly logsByProviderId = new Map<string, EmailLogEntry>();
  private readonly bouncedEmails = new Set<string>();
  private readonly contactInquiries: ContactInquiryRecord[] = [];
  private readonly maxRetries = 3;
  private resendClient: Resend | null = null;
  private customSendFn: ResendSendFn | null = null;

  public getConfig() {
    const enabledEnv = (process.env.EMAIL_ENABLED ?? 'true').trim().toLowerCase();
    const enabled = !(enabledEnv === 'false' || enabledEnv === '0' || enabledEnv === 'off');
    const apiKey = (process.env.RESEND_API_KEY ?? '').trim();
    const from = (process.env.EMAIL_FROM ?? 'Novara Financial <support@novarafinance.org>').trim();
    const replyTo = (process.env.EMAIL_REPLY_TO ?? 'support@novarafinance.org').trim() || undefined;
    const rawAdminEmails = (process.env.ADMIN_ORDER_EMAILS ?? 'support@novarafinance.org')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const adminEmails = rawAdminEmails.length > 0 ? rawAdminEmails : ['support@novarafinance.org'];
    const siteUrl = (process.env.SITE_URL ?? 'https://www.novarafinance.org').trim().replace(/\/+$/, '');
    const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET ?? '').trim();
    const testRecipient = (process.env.EMAIL_TEST_RECIPIENT ?? '').trim();
    const isProduction = process.env.NODE_ENV === 'production';
    const newOrderAdminTrigger: 'created' | 'paid' =
      (process.env.NEW_ORDER_ADMIN_TRIGGER ?? 'created').trim().toLowerCase() === 'paid'
        ? 'paid'
        : 'created';

    return {
      enabled,
      configured: Boolean(apiKey),
      from,
      replyTo,
      adminEmails,
      siteUrl,
      webhookConfigured: Boolean(webhookSecret),
      webhookSecret,
      testRecipient: !isProduction && testRecipient ? testRecipient : null,
      newOrderAdminTrigger,
      isProduction,
    };
  }

  private getResendClient(): Resend | null {
    if (this.resendClient) return this.resendClient;
    const { configured } = this.getConfig();
    if (!configured) return null;
    this.resendClient = new Resend(process.env.RESEND_API_KEY);
    return this.resendClient;
  }

  /** Used exclusively by automated tests to simulate provider responses / errors. */
  public setSendAdapterForTesting(fn: ResendSendFn | null): void {
    this.customSendFn = fn;
  }

  public clearForTesting(): void {
    this.logsByKey.clear();
    this.logsById.clear();
    this.logsByProviderId.clear();
    this.bouncedEmails.clear();
    this.contactInquiries.length = 0;
    this.customSendFn = null;
  }

  public isEmailFlaggedBounced(email: string): boolean {
    return this.bouncedEmails.has(email.trim().toLowerCase());
  }

  public getPublicConfigSummary() {
    const cfg = this.getConfig();
    return {
      enabled: cfg.enabled,
      configured: cfg.configured,
      from: cfg.from,
      replyToConfigured: Boolean(cfg.replyTo),
      adminRecipientCount: cfg.adminEmails.length,
      webhookConfigured: cfg.webhookConfigured,
      testRedirectActive: Boolean(cfg.testRecipient),
      newOrderAdminTrigger: cfg.newOrderAdminTrigger,
      planWarnings: [
        'Resend Free tier caps at 100 emails/day and 3,000/month (hard stop at midnight UTC). Upgrade to Pro before peak volume.',
        'API rate limit is 10 requests/second per team across all tiers.',
      ],
    };
  }

  /**
   * Core idempotent sender with strict recipient-rule guard.
   */
  public async sendOnce(params: {
    entityId: string;
    eventType: string;
    template: EmailTemplateId;
    recipientRole: RecipientRole;
    to: string;
    replyTo?: string;
    rendered: RenderedEmail;
    forceResend?: boolean;
    resendActor?: string;
  }): Promise<EmailLogEntry> {
    // Hard architectural guard: NEVER send status-change emails to admin
    if (CUSTOMER_ONLY_STATUS_EVENTS.has(params.eventType) && params.recipientRole === 'admin') {
      throw new Error(
        `RECIPIENT_RULE_VIOLATION: Status event "${params.eventType}" must go to customer only, never admin.`,
      );
    }

    const baseKey = `${params.entityId}:${params.eventType}:${params.recipientRole}`;
    const idempotencyKey = params.forceResend ? `${baseKey}:resend:${Date.now()}` : baseKey;

    if (!params.forceResend) {
      const existing = this.logsByKey.get(baseKey);
      if (existing) {
        return existing;
      }
    }

    const cfg = this.getConfig();
    // Safety invariant: in non-production, redirect all outbound mail if EMAIL_TEST_RECIPIENT is set
    const finalRecipient = cfg.testRecipient || params.to;
    const redirected = Boolean(cfg.testRecipient);
    const now = new Date().toISOString();

    const entry: EmailLogEntry = {
      id: crypto.randomUUID(),
      idempotencyKey,
      entityId: params.entityId,
      eventType: params.eventType,
      template: params.template,
      recipientRole: params.recipientRole,
      recipientMasked: maskEmail(params.to),
      bouncedHard: false,
      subject: params.rendered.subject,
      status: 'queued',
      providerMessageId: null,
      attempts: 0,
      lastError: null,
      redirectedToTestInbox: redirected,
      createdAt: now,
      updatedAt: now,
      _toAddress: params.to,
      _replyTo: params.replyTo ?? cfg.replyTo,
      _html: params.rendered.html,
      _text: params.rendered.text,
    };

    this.logsByKey.set(idempotencyKey, entry);
    this.logsById.set(entry.id, entry);

    if (params.forceResend && params.resendActor) {
      this.logger.info('Explicit admin resend triggered', {
        logId: entry.id,
        eventType: params.eventType,
        actor: params.resendActor,
      });
    }

    if (!cfg.enabled) {
      entry.status = 'skipped_disabled';
      entry.lastError = 'EMAIL_ENABLED=false kill switch active';
      entry.updatedAt = new Date().toISOString();
      return entry;
    }

    const senderFn = this.customSendFn || this.getResendSendFn();
    if (!senderFn) {
      entry.status = 'skipped_unconfigured';
      entry.lastError = 'RESEND_API_KEY not configured yet';
      entry.updatedAt = new Date().toISOString();
      return entry;
    }

    // Never allow CC/BCC — strictly single `to` recipient per send
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      entry.attempts = attempt;
      try {
        const result = await senderFn(
          {
            from: cfg.from,
            to: [finalRecipient],
            replyTo: entry._replyTo,
            subject: entry.subject,
            html: entry._html,
            text: entry._text,
            tags: [
              { name: 'event', value: params.eventType },
              { name: 'role', value: params.recipientRole },
            ],
          },
          { idempotencyKey },
        );

        if (result?.error) {
          throw new Error(result.error.message || `Resend error (${result.error.statusCode || 'unknown'})`);
        }

        entry.status = 'sent';
        entry.providerMessageId = result?.data?.id || null;
        entry.lastError = null;
        entry.updatedAt = new Date().toISOString();
        if (entry.providerMessageId) {
          this.logsByProviderId.set(entry.providerMessageId, entry);
        }
        return entry;
      } catch (err: any) {
        entry.lastError = err?.message || 'Email delivery failed';
        entry.updatedAt = new Date().toISOString();
        if (attempt < this.maxRetries) {
          await new Promise((r) => setTimeout(r, 25 * attempt));
        } else {
          entry.status = 'failed';
        }
      }
    }

    return entry;
  }

  private getResendSendFn(): ResendSendFn | null {
    const client = this.getResendClient();
    if (!client) return null;
    return async (payload, options) => {
      const res = await client.emails.send(
        {
          from: payload.from,
          to: payload.to,
          replyTo: payload.replyTo,
          subject: payload.subject,
          html: payload.html,
          text: payload.text,
          tags: payload.tags,
        },
        options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined,
      );
      return res as any;
    };
  }

  /**
   * Dispatch new order emails: TWO separate sends (customer + admin).
   */
  public async dispatchNewOrder(orderId: string, data: OrderTemplateData, customerEmail: string) {
    const cfg = this.getConfig();
    const customerEntry = await this.sendOnce({
      entityId: orderId,
      eventType: 'order_received',
      template: 'order_received',
      recipientRole: 'customer',
      to: customerEmail,
      rendered: renderOrderEmail('order_received', data, cfg.siteUrl),
    });

    let adminEntries: EmailLogEntry[] = [];
    if (cfg.newOrderAdminTrigger === 'created' && cfg.adminEmails.length > 0) {
      // Never leak customer email into admin operational template unless configured;
      // separate send with admin recipients only.
      const adminData: OrderTemplateData = { ...data, customerEmail: undefined };
      const renderedAdmin = renderOrderEmail('admin_new_order', adminData, cfg.siteUrl);
      adminEntries = await Promise.all(
        cfg.adminEmails.map((adminAddr, idx) =>
          this.sendOnce({
            entityId: orderId,
            eventType: `new_order_admin_${idx}`,
            template: 'admin_new_order',
            recipientRole: 'admin',
            to: adminAddr,
            rendered: renderedAdmin,
          }),
        ),
      );
    }

    return { customerEntry, adminEntries };
  }

  /**
   * Dispatch order status transition email: STRICTLY customer only.
   */
  public async dispatchOrderStatusChange(
    orderId: string,
    status: Exclude<
      EmailTemplateId,
      'order_received' | 'admin_new_order' | 'contact_admin_notification' | 'contact_auto_reply' | 'welcome' | 'email_verification' | 'password_reset'
    >,
    data: OrderTemplateData,
    customerEmail: string,
  ): Promise<EmailLogEntry> {
    const cfg = this.getConfig();
    return this.sendOnce({
      entityId: orderId,
      eventType: status,
      template: status,
      recipientRole: 'customer',
      to: customerEmail,
      rendered: renderOrderEmail(status, data, cfg.siteUrl),
    });
  }

  /**
   * Persist contact inquiry and send admin notification (reply-to = sender) + sender auto-reply.
   */
  public async handleContactInquiry(input: {
    name: string;
    email: string;
    topic: string;
    message: string;
  }) {
    const cfg = this.getConfig();
    const referenceId = `INQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const record: ContactInquiryRecord = {
      id: crypto.randomUUID(),
      referenceId,
      name: input.name,
      email: input.email,
      topic: input.topic,
      message: input.message,
      createdAt: new Date().toISOString(),
    };
    this.contactInquiries.unshift(record);

    const rendered = renderContactEmails({ ...input, referenceId }, cfg.siteUrl);

    const autoReply = await this.sendOnce({
      entityId: referenceId,
      eventType: 'contact_auto_reply',
      template: 'contact_auto_reply',
      recipientRole: 'sender',
      to: input.email,
      rendered: rendered.autoReply,
    });

    const adminNotifications = await Promise.all(
      cfg.adminEmails.map((adminAddr, idx) =>
        this.sendOnce({
          entityId: referenceId,
          eventType: `contact_admin_${idx}`,
          template: 'contact_admin_notification',
          recipientRole: 'admin',
          to: adminAddr,
          replyTo: input.email,
          rendered: rendered.admin,
        }),
      ),
    );

    return { referenceId, autoReplyStatus: autoReply.status, adminSentCount: adminNotifications.length };
  }

  public async sendAuthTemplate(
    entityId: string,
    template: 'welcome' | 'email_verification' | 'password_reset',
    to: string,
    data: { name: string; actionUrl?: string; expiresIn?: string },
  ) {
    const cfg = this.getConfig();
    return this.sendOnce({
      entityId,
      eventType: template,
      template,
      recipientRole: 'customer',
      to,
      rendered: renderAuthEmail(template, data, cfg.siteUrl),
    });
  }

  public async resendByLogId(logId: string, actor: string): Promise<EmailLogEntry | null> {
    const original = this.logsById.get(logId);
    if (!original) return null;
    return this.sendOnce({
      entityId: original.entityId,
      eventType: original.eventType,
      template: original.template,
      recipientRole: original.recipientRole,
      to: original._toAddress,
      replyTo: original._replyTo,
      rendered: {
        subject: original.subject,
        html: original._html,
        text: original._text,
      },
      forceResend: true,
      resendActor: actor,
    });
  }

  /**
   * Verify Svix signature via Resend SDK and update delivery status in email log.
   */
  public verifyAndProcessWebhook(
    rawPayload: string,
    headers: { id?: string; timestamp?: string; signature?: string },
  ): { verified: boolean; eventType?: string; updatedLogId?: string } {
    const cfg = this.getConfig();
    if (!cfg.webhookSecret) {
      throw new Error('RESEND_WEBHOOK_SECRET is not configured.');
    }
    const client = this.getResendClient() || new Resend('re_webhook_verify_only');
    const event = client.webhooks.verify({
      payload: rawPayload,
      headers: {
        id: headers.id || '',
        timestamp: headers.timestamp || '',
        signature: headers.signature || '',
      },
      webhookSecret: cfg.webhookSecret,
    }) as { type?: string; data?: { email_id?: string; bounce?: { type?: string } } };

    const providerId = event?.data?.email_id;
    const entry = providerId ? this.logsByProviderId.get(providerId) : undefined;
    if (entry && event?.type) {
      this.applyDeliveryEvent(entry, event.type, event.data?.bounce?.type === 'hard');
    }

    return {
      verified: true,
      eventType: event?.type,
      updatedLogId: entry?.id,
    };
  }

  public applyDeliveryEvent(entry: EmailLogEntry, eventType: string, isHardBounce = false): void {
    if (eventType === 'email.delivered') entry.status = 'delivered';
    else if (eventType === 'email.bounced') {
      entry.status = 'bounced';
      if (isHardBounce) {
        entry.bouncedHard = true;
        this.bouncedEmails.add(entry._toAddress.trim().toLowerCase());
      }
    } else if (eventType === 'email.complained') entry.status = 'complained';
    else if (eventType === 'email.failed') entry.status = 'failed';
    entry.updatedAt = new Date().toISOString();
  }

  public listSanitizedLogs() {
    return Array.from(this.logsById.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((entry) => ({
        id: entry.id,
        idempotencyKey: entry.idempotencyKey,
        entityId: entry.entityId,
        eventType: entry.eventType,
        template: entry.template,
        recipientRole: entry.recipientRole,
        recipientMasked: entry.recipientMasked,
        bouncedHard: entry.bouncedHard,
        subject: entry.subject,
        status: entry.status,
        providerMessageId: entry.providerMessageId,
        attempts: entry.attempts,
        lastError: entry.lastError,
        redirectedToTestInbox: entry.redirectedToTestInbox,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
      }));
  }

  public getContactInquiryCount(): number {
    return this.contactInquiries.length;
  }
}

export const emailService = new EmailService();
