/**
 * Novara Financial — Single Order-Status Choke Point & State Machine
 *
 * Every order creation and status change MUST pass through this module.
 * - Strict transition validation (invalid transitions throw).
 * - Same-status updates are a complete no-op (zero history, zero emails).
 * - New order triggers two separate emails: customer + admin.
 * - Every status transition triggers CUSTOMER ONLY email (never admin).
 * - Email failures NEVER block or roll back an order or status update.
 */

import crypto from 'node:crypto';
import { emailService } from './email.service.ts';
import type { OrderTemplateData, OrderLineItem } from './templates.ts';

export type OrderStatus =
  | 'pending'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded';

export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['paid', 'cancelled'],
  paid: ['processing', 'cancelled', 'refunded', 'partially_refunded'],
  processing: ['shipped', 'cancelled', 'refunded', 'partially_refunded'],
  shipped: ['delivered', 'refunded', 'partially_refunded'],
  delivered: ['refunded', 'partially_refunded'],
  cancelled: [],
  refunded: [],
  partially_refunded: ['refunded'],
};

export interface OrderRecord {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  status: OrderStatus;
  currency: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  items: OrderLineItem[];
  subtotal: string;
  total: string;
  paymentMethod?: string;
  shippingAddress?: string;
  deliveryEstimate?: string;
  trackingCarrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  history: Array<{
    from: OrderStatus | null;
    to: OrderStatus;
    actor: string;
    reason?: string;
    at: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

class OrderStatusService {
  private readonly ordersById = new Map<string, OrderRecord>();
  private readonly orderIdByIdempotency = new Map<string, string>();

  public clearForTesting(): void {
    this.ordersById.clear();
    this.orderIdByIdempotency.clear();
  }

  public async createOrder(input: {
    idempotencyKey: string;
    orderNumber: string;
    currency: string;
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    items: OrderLineItem[];
    subtotal: string;
    total: string;
    paymentMethod?: string;
    shippingAddress?: string;
    paymentInstructions?: string;
    actor?: string;
  }): Promise<{ order: OrderRecord; duplicate: boolean }> {
    const existingId = this.orderIdByIdempotency.get(input.idempotencyKey);
    if (existingId) {
      return { order: this.ordersById.get(existingId)!, duplicate: true };
    }

    const now = new Date().toISOString();
    const order: OrderRecord = {
      id: crypto.randomUUID(),
      orderNumber: input.orderNumber,
      idempotencyKey: input.idempotencyKey,
      status: 'pending',
      currency: input.currency,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      customerPhone: input.customerPhone,
      items: input.items,
      subtotal: input.subtotal,
      total: input.total,
      paymentMethod: input.paymentMethod,
      shippingAddress: input.shippingAddress,
      history: [{ from: null, to: 'pending', actor: input.actor || 'system', at: now }],
      createdAt: now,
      updatedAt: now,
    };

    this.ordersById.set(order.id, order);
    this.orderIdByIdempotency.set(input.idempotencyKey, order.id);

    // Email dispatch must NEVER fail order creation
    try {
      await emailService.dispatchNewOrder(
        order.id,
        this.toTemplateData(order, { paymentInstructions: input.paymentInstructions }),
        order.customerEmail,
      );
    } catch {
      // Logged inside EmailService outbox; order remains safely persisted
    }

    return { order, duplicate: false };
  }

  /**
   * Single choke point for ALL order status transitions.
   */
  public async updateOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    options: {
      actor: string;
      reason?: string;
      trackingInfo?: { carrier?: string; number?: string; url?: string };
      refundInfo?: { amount?: string; timing?: string };
    },
  ): Promise<{ order: OrderRecord; changed: boolean }> {
    const order = this.ordersById.get(orderId);
    if (!order) {
      throw new Error(`ORDER_NOT_FOUND: ${orderId}`);
    }

    // Same-status update is a strict no-op
    if (order.status === newStatus) {
      return { order, changed: false };
    }

    const allowed = ALLOWED_TRANSITIONS[order.status] || [];
    if (!allowed.includes(newStatus)) {
      throw new Error(`INVALID_STATUS_TRANSITION: Cannot move order from "${order.status}" to "${newStatus}".`);
    }

    const previous = order.status;
    const now = new Date().toISOString();
    order.status = newStatus;
    order.updatedAt = now;
    if (options.trackingInfo) {
      order.trackingCarrier = options.trackingInfo.carrier ?? order.trackingCarrier;
      order.trackingNumber = options.trackingInfo.number ?? order.trackingNumber;
      order.trackingUrl = options.trackingInfo.url ?? order.trackingUrl;
    }
    order.history.push({
      from: previous,
      to: newStatus,
      actor: options.actor,
      reason: options.reason,
      at: now,
    });

    // Email dispatch must NEVER fail or roll back the committed status update
    if (newStatus !== 'pending') {
      try {
        await emailService.dispatchOrderStatusChange(
          order.id,
          newStatus,
          this.toTemplateData(order, {
            reason: options.reason,
            refundAmount: options.refundInfo?.amount,
            refundTiming: options.refundInfo?.timing,
          }),
          order.customerEmail,
        );
      } catch {
        // Logged inside EmailService outbox
      }
    }

    return { order, changed: true };
  }

  private toTemplateData(
    order: OrderRecord,
    extra?: { paymentInstructions?: string; reason?: string; refundAmount?: string; refundTiming?: string },
  ): OrderTemplateData {
    return {
      orderNumber: order.orderNumber,
      orderDate: order.createdAt.slice(0, 10),
      currency: order.currency,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      items: order.items,
      subtotal: order.subtotal,
      total: order.total,
      paymentMethod: order.paymentMethod,
      shippingAddress: order.shippingAddress,
      deliveryEstimate: order.deliveryEstimate,
      trackingCarrier: order.trackingCarrier,
      trackingNumber: order.trackingNumber,
      trackingUrl: order.trackingUrl,
      paymentInstructions: extra?.paymentInstructions,
      reason: extra?.reason,
      refundAmount: extra?.refundAmount,
      refundTiming: extra?.refundTiming,
    };
  }
}

export const orderStatusService = new OrderStatusService();
