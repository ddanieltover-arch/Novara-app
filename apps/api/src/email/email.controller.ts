/**
 * Novara Financial — Email, Contact Form & Resend Webhook Controller
 */

import { Request, Response } from 'express';
import { z } from 'zod';
import { emailService } from './email.service.ts';
import { renderAuthEmail, renderContactEmails, renderOrderEmail, type EmailTemplateId } from './templates.ts';

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name.').max(120, 'Name is too long.'),
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  topic: z.string().trim().min(2).max(120),
  message: z.string().trim().min(10, 'Message must be at least 10 characters.').max(4000, 'Message is too long.'),
  // Hidden honeypot field — must stay empty for real users
  website: z.string().optional().default(''),
});

interface RateBucket {
  count: number;
  resetAt: number;
}

const CONTACT_LIMIT = 5;
const CONTACT_WINDOW_MS = 10 * 60 * 1000;
const contactBuckets = new Map<string, RateBucket>();

function isContactRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = contactBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    contactBuckets.set(ip, { count: 1, resetAt: now + CONTACT_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > CONTACT_LIMIT;
}

export const emailController = {
  submitContact: async (req: Request, res: Response): Promise<void> => {
    const ip = (req.ip || req.socket?.remoteAddress || 'unknown').toString();
    if (isContactRateLimited(ip)) {
      res.status(429).json({
        success: false,
        statusCode: 429,
        message: 'Too many messages sent recently. Please try again in a few minutes.',
      });
      return;
    }

    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        statusCode: 400,
        message: 'Please review the highlighted fields.',
        errors: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    // Honeypot triggered: accept silently without storing or emailing
    if (parsed.data.website && parsed.data.website.trim() !== '') {
      res.status(200).json({
        success: true,
        data: { referenceId: 'INQ-RECEIVED' },
        meta: { timestamp: new Date().toISOString() },
      });
      return;
    }

    const result = await emailService.handleContactInquiry({
      name: parsed.data.name,
      email: parsed.data.email,
      topic: parsed.data.topic,
      message: parsed.data.message,
    });

    res.status(201).json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() },
    });
  },

  handleResendWebhook: (req: Request, res: Response): void => {
    try {
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body || '');
      const result = emailService.verifyAndProcessWebhook(rawBody, {
        id: req.header('svix-id'),
        timestamp: req.header('svix-timestamp'),
        signature: req.header('svix-signature'),
      });
      res.status(200).json({ received: true, ...result });
    } catch (err: any) {
      const isUnconfigured = String(err?.message || '').includes('not configured');
      res.status(isUnconfigured ? 503 : 400).json({
        received: false,
        error: isUnconfigured ? 'Webhook secret not configured' : 'Invalid webhook signature',
      });
    }
  },

  getAdminEmailLogs: (_req: Request, res: Response): void => {
    res.status(200).json({
      success: true,
      data: {
        config: emailService.getPublicConfigSummary(),
        contactInquiryCount: emailService.getContactInquiryCount(),
        logs: emailService.listSanitizedLogs(),
      },
      meta: { timestamp: new Date().toISOString() },
    });
  },

  resendEmail: async (req: Request, res: Response): Promise<void> => {
    const actor = (req as any).user?.email || (req as any).user?.userId || 'admin';
    const entry = await emailService.resendByLogId(req.params.id, String(actor));
    if (!entry) {
      res.status(404).json({
        success: false,
        statusCode: 404,
        message: 'Email log record not found.',
      });
      return;
    }
    res.status(200).json({
      success: true,
      data: {
        id: entry.id,
        status: entry.status,
        attempts: entry.attempts,
        lastError: entry.lastError,
      },
      meta: { timestamp: new Date().toISOString() },
    });
  },

  devPreviewTemplate: (req: Request, res: Response): void => {
    if (process.env.NODE_ENV === 'production') {
      res.status(403).json({ success: false, message: 'Preview disabled in production.' });
      return;
    }
    const template = String(req.query.template || 'order_received') as EmailTemplateId;
    const siteUrl = emailService.getConfig().siteUrl;
    const sampleOrder = {
      orderNumber: 'NV-1042',
      orderDate: '2026-12-23',
      currency: 'USD',
      customerName: 'Sophia Martinez',
      customerEmail: 'sophia@example.com',
      items: [{ name: 'Sample Item', sku: 'NV-SKU-01', variant: 'Standard', quantity: 1, unitPrice: '$120.00', lineTotal: '$120.00' }],
      subtotal: '$120.00',
      total: '$120.00',
      paymentMethod: 'Card',
      shippingAddress: 'Austin, TX, United States',
      trackingCarrier: 'DHL',
      trackingNumber: 'SAMPLE-TRK-001',
    };

    let html: string;
    if (template === 'contact_admin_notification' || template === 'contact_auto_reply') {
      const rendered = renderContactEmails(
        { name: 'Sophia Martinez', email: 'sophia@example.com', topic: 'Multi-Currency Accounts', message: 'Sample preview message for layout testing.', referenceId: 'INQ-PREVIEW' },
        siteUrl,
      );
      html = template === 'contact_admin_notification' ? rendered.admin.html : rendered.autoReply.html;
    } else if (template === 'welcome' || template === 'email_verification' || template === 'password_reset') {
      html = renderAuthEmail(template, { name: 'Sophia Martinez', actionUrl: `${siteUrl}/#/portal`, expiresIn: '30 minutes' }, siteUrl).html;
    } else {
      html = renderOrderEmail(template, sampleOrder, siteUrl).html;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(html);
  },
};
