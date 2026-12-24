/**
 * Novara Financial — Branded Transactional Email Templates
 *
 * Single-column 600px table-based HTML layout with:
 * - Strict HTML escaping on every user-supplied value
 * - Dark-mode meta tags & prefers-color-scheme support
 * - Bulletproof table-based CTA buttons (+ Outlook VML fallback)
 * - Preheader text & plain-text alternative for every template
 * - Total HTML well under Gmail's ~100 KB clip limit
 */

import { EMAIL_BRAND } from '../../../../emails/brand.config.ts';

export type EmailTemplateId =
  | 'order_received'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded'
  | 'admin_new_order'
  | 'contact_admin_notification'
  | 'contact_auto_reply'
  | 'welcome'
  | 'email_verification'
  | 'password_reset';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface OrderLineItem {
  name: string;
  sku?: string;
  variant?: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  imageUrl?: string;
}

export interface OrderTemplateData {
  orderNumber: string;
  orderDate: string;
  currency: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  items: OrderLineItem[];
  subtotal: string;
  discount?: string;
  shipping?: string;
  tax?: string;
  total: string;
  paymentMethod?: string;
  shippingAddress?: string;
  shippingMethod?: string;
  billingAddress?: string;
  paymentInstructions?: string;
  deliveryEstimate?: string;
  trackingCarrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  reason?: string;
  refundAmount?: string;
  refundTiming?: string;
  orderUrl?: string;
  adminOrderUrl?: string;
  notes?: string;
  isWholesale?: boolean;
  promoLabel?: string;
}

export function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(rawUrl: string | undefined, fallback: string): string {
  if (!rawUrl) return fallback;
  const trimmed = rawUrl.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    return escapeHtml(trimmed);
  }
  return fallback;
}

function renderLayout(opts: {
  preheader: string;
  heading: string;
  eyebrow?: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  siteUrl: string;
  lang?: string;
}): string {
  const { preheader, heading, eyebrow, bodyHtml, ctaLabel, ctaUrl, siteUrl, lang = 'en' } = opts;
  const c = EMAIL_BRAND.colors;
  const logoHtml = EMAIL_BRAND.logo.pngUrl
    ? `<img src="${escapeHtml(EMAIL_BRAND.logo.pngUrl)}" width="${EMAIL_BRAND.logo.width}" height="${EMAIL_BRAND.logo.height}" alt="${escapeHtml(EMAIL_BRAND.logo.alt)}" style="display:block;border:0;outline:none;text-decoration:none;height:auto;" />`
    : `<span style="font-family:${EMAIL_BRAND.fonts.display};font-size:22px;font-weight:600;color:${c.heading};letter-spacing:-0.02em;">${escapeHtml(EMAIL_BRAND.shortName)}</span>`;

  const buttonHtml = ctaLabel && ctaUrl
    ? `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px 0;">
        <tr>
          <td align="center" bgcolor="${c.primary}" style="border-radius:${EMAIL_BRAND.radii.button};">
            <!--[if mso]>
            <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeHref(ctaUrl, siteUrl)}" style="height:44px;v-text-anchor:middle;width:220px;" arcsize="18%" strokecolor="${c.primary}" fillcolor="${c.primary}">
              <w:anchorlock/>
              <center style="color:#ffffff;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;">${escapeHtml(ctaLabel)}</center>
            </v:roundrect>
            <![endif]-->
            <!--[if !mso]><!-->
            <a href="${safeHref(ctaUrl, siteUrl)}" style="display:inline-block;padding:12px 24px;font-family:${EMAIL_BRAND.fonts.body};font-size:14px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:${EMAIL_BRAND.radii.button};background-color:${c.primary};">
              ${escapeHtml(ctaLabel)}
            </a>
            <!--<![endif]-->
          </td>
        </tr>
      </table>`
    : '';

  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(heading)}</title>
  <style>
    @media (prefers-color-scheme: dark) {
      body, .nv-bg { background-color: #0b1120 !important; }
      .nv-card { background-color: #111827 !important; border-color: #1f2937 !important; }
      .nv-text { color: #e2e8f0 !important; }
      .nv-heading { color: #f8fafc !important; }
      .nv-muted { color: #94a3b8 !important; }
      .nv-divider { border-color: #1f2937 !important; }
    }
    @media only screen and (max-width: 620px) {
      .nv-pad { padding: 22px 18px !important; }
    }
  </style>
</head>
<body class="nv-bg" style="margin:0;padding:0;background-color:${c.background};font-family:${EMAIL_BRAND.fonts.body};color:${c.text};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
    ${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="nv-bg" style="background-color:${c.background};">
    <tr>
      <td align="center" style="padding:28px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="nv-card" style="max-width:600px;background-color:${c.surface};border:1px solid ${c.border};border-radius:${EMAIL_BRAND.radii.card};overflow:hidden;">
          <tr>
            <td style="height:4px;background-color:${c.primary};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td class="nv-pad nv-divider" style="padding:24px 32px 16px 32px;border-bottom:1px solid ${c.border};">
              ${logoHtml}
            </td>
          </tr>
          <tr>
            <td class="nv-pad" style="padding:28px 32px 30px 32px;">
              ${eyebrow ? `<p style="margin:0 0 8px 0;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${c.primary};">${escapeHtml(eyebrow)}</p>` : ''}
              <h1 class="nv-heading" style="margin:0 0 14px 0;font-family:${EMAIL_BRAND.fonts.display};font-size:24px;line-height:1.25;font-weight:500;color:${c.heading};">
                ${escapeHtml(heading)}
              </h1>
              <div class="nv-text" style="font-size:14px;line-height:1.6;color:${c.text};">
                ${bodyHtml}
              </div>
              ${buttonHtml}
            </td>
          </tr>
          <tr>
            <td class="nv-pad nv-divider" style="padding:18px 32px 24px 32px;border-top:1px solid ${c.border};background-color:${c.background};font-size:12px;line-height:1.5;color:${c.muted};">
              <p style="margin:0 0 6px 0;font-weight:600;color:${c.text};">${escapeHtml(EMAIL_BRAND.name)}</p>
              <p style="margin:0 0 8px 0;" class="nv-muted">${escapeHtml(EMAIL_BRAND.footer.address)}</p>
              <p style="margin:0;" class="nv-muted">
                <a href="${safeHref(siteUrl + EMAIL_BRAND.footer.supportPath, siteUrl)}" style="color:${c.primary};text-decoration:underline;">Support</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeHref(siteUrl + EMAIL_BRAND.footer.privacyPath, siteUrl)}" style="color:${c.primary};text-decoration:underline;">Security &amp; Privacy</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderOrderItemsTable(data: OrderTemplateData): string {
  const c = EMAIL_BRAND.colors;
  const rows = data.items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid ${c.border};vertical-align:top;">
          <strong style="color:${c.heading};font-size:13px;">${escapeHtml(item.name)}</strong>
          ${item.sku ? `<div style="font-size:11px;color:${c.muted};font-family:${EMAIL_BRAND.fonts.mono};">SKU: ${escapeHtml(item.sku)}</div>` : ''}
          ${item.variant ? `<div style="font-size:12px;color:${c.muted};">${escapeHtml(item.variant)}</div>` : ''}
        </td>
        <td align="center" style="padding:10px 8px;border-bottom:1px solid ${c.border};font-size:13px;color:${c.text};vertical-align:top;">${escapeHtml(item.quantity)}</td>
        <td align="right" style="padding:10px 0;border-bottom:1px solid ${c.border};font-size:13px;color:${c.heading};font-weight:600;vertical-align:top;white-space:nowrap;">${escapeHtml(item.lineTotal)}</td>
      </tr>`,
    )
    .join('');

  const summaryRow = (label: string, value: string | undefined, bold = false) =>
    value
      ? `<tr>
          <td colspan="2" align="right" style="padding:4px 12px 4px 0;font-size:13px;color:${bold ? c.heading : c.muted};font-weight:${bold ? '700' : '400'};">${escapeHtml(label)}</td>
          <td align="right" style="padding:4px 0;font-size:13px;color:${bold ? c.heading : c.text};font-weight:${bold ? '700' : '500'};white-space:nowrap;">${escapeHtml(value)}</td>
        </tr>`
      : '';

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;border-top:1px solid ${c.border};">
      <thead>
        <tr>
          <th align="left" style="padding:8px 0;font-size:11px;text-transform:uppercase;color:${c.muted};border-bottom:1px solid ${c.border};">Item</th>
          <th align="center" style="padding:8px;font-size:11px;text-transform:uppercase;color:${c.muted};border-bottom:1px solid ${c.border};">Qty</th>
          <th align="right" style="padding:8px 0;font-size:11px;text-transform:uppercase;color:${c.muted};border-bottom:1px solid ${c.border};">Total</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
        ${summaryRow('Subtotal', data.subtotal)}
        ${summaryRow('Discounts', data.discount)}
        ${summaryRow('Shipping', data.shipping)}
        ${summaryRow('Tax', data.tax)}
        ${summaryRow(`Total (${data.currency})`, data.total, true)}
      </tbody>
    </table>`;
}

export function renderOrderEmail(
  template: Exclude<EmailTemplateId, 'contact_admin_notification' | 'contact_auto_reply' | 'welcome' | 'email_verification' | 'password_reset'>,
  data: OrderTemplateData,
  siteUrl: string,
): RenderedEmail {
  const ord = escapeHtml(data.orderNumber);
  const name = escapeHtml(data.customerName);
  const tableHtml = renderOrderItemsTable(data);
  const plainItems = data.items
    .map((i) => `- ${i.name}${i.variant ? ` (${i.variant})` : ''} x${i.quantity}: ${i.lineTotal}`)
    .join('\n');

  if (template === 'admin_new_order') {
    const subject = `New order #${data.orderNumber} - ${data.total} ${data.currency} - ${data.customerName}`;
    const bodyHtml = `
      <p style="margin:0 0 12px 0;">A new order has been placed and recorded.</p>
      <p style="margin:0 0 6px 0;"><strong>Customer:</strong> ${name}${data.customerEmail ? ` (${escapeHtml(data.customerEmail)})` : ''}${data.customerPhone ? ` · ${escapeHtml(data.customerPhone)}` : ''}</p>
      <p style="margin:0 0 6px 0;"><strong>Date:</strong> ${escapeHtml(data.orderDate)} · <strong>Payment:</strong> ${escapeHtml(data.paymentMethod || 'N/A')}</p>
      ${data.shippingAddress ? `<p style="margin:0 0 6px 0;"><strong>Shipping:</strong> ${escapeHtml(data.shippingAddress)}</p>` : ''}
      ${data.billingAddress ? `<p style="margin:0 0 6px 0;"><strong>Billing:</strong> ${escapeHtml(data.billingAddress)}</p>` : ''}
      ${data.isWholesale ? `<p style="margin:0 0 6px 0;"><strong>Type:</strong> Wholesale order</p>` : ''}
      ${data.promoLabel ? `<p style="margin:0 0 6px 0;"><strong>Promo:</strong> ${escapeHtml(data.promoLabel)}</p>` : ''}
      ${data.notes ? `<p style="margin:8px 0 0 0;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;"><strong>Notes:</strong> ${escapeHtml(data.notes)}</p>` : ''}
      ${tableHtml}`;
    const text = `${subject}\n\nCustomer: ${data.customerName}\nDate: ${data.orderDate}\n${plainItems}\nTotal: ${data.total} ${data.currency}\n${data.adminOrderUrl ? `Admin URL: ${data.adminOrderUrl}` : ''}`;
    return {
      subject,
      html: renderLayout({
        preheader: `Operational alert for order #${data.orderNumber} (${data.total} ${data.currency})`,
        eyebrow: 'Admin Operations',
        heading: `New order #${data.orderNumber}`,
        bodyHtml,
        ctaLabel: 'Open in Admin Console',
        ctaUrl: data.adminOrderUrl || `${siteUrl}/#/admin`,
        siteUrl,
      }),
      text,
    };
  }

  const copyMap: Record<
    Exclude<typeof template, 'admin_new_order'>,
    { subject: string; eyebrow: string; heading: string; intro: string; extra?: string; cta?: string }
  > = {
    order_received: {
      subject: `Order #${data.orderNumber} received`,
      eyebrow: 'Order Confirmation',
      heading: `We received order #${data.orderNumber}`,
      intro: `Hello ${name}, thank you for your order placed on ${escapeHtml(data.orderDate)}.`,
      extra: data.paymentInstructions
        ? `<p style="margin:12px 0;padding:12px;background:${EMAIL_BRAND.colors.accentSoft};border:1px solid ${EMAIL_BRAND.colors.accentBorder};border-radius:8px;"><strong>Payment instructions:</strong> ${escapeHtml(data.paymentInstructions)}</p>`
        : undefined,
      cta: 'View your order',
    },
    paid: {
      subject: `Payment confirmed for order #${data.orderNumber}`,
      eyebrow: 'Receipt',
      heading: `Payment confirmed for #${data.orderNumber}`,
      intro: `Hello ${name}, we have verified payment for your order (${escapeHtml(data.total)} ${escapeHtml(data.currency)}). This email serves as your receipt.`,
      cta: 'View receipt',
    },
    processing: {
      subject: `Your order #${data.orderNumber} is being prepared`,
      eyebrow: 'Status Update',
      heading: `Order #${data.orderNumber} is being prepared`,
      intro: `Hello ${name}, our team is preparing your order.${data.deliveryEstimate ? ` Estimated delivery: ${escapeHtml(data.deliveryEstimate)}.` : ''}`,
      cta: 'View order status',
    },
    shipped: {
      subject: `Your order #${data.orderNumber} has shipped`,
      eyebrow: 'Shipped',
      heading: `Order #${data.orderNumber} is on the way`,
      intro: `Hello ${name}, your order has shipped.`,
      extra: data.trackingNumber
        ? `<p style="margin:12px 0;"><strong>Carrier:</strong> ${escapeHtml(data.trackingCarrier || 'Carrier')}<br/><strong>Tracking:</strong> <span style="font-family:${EMAIL_BRAND.fonts.mono};">${escapeHtml(data.trackingNumber)}</span></p>`
        : undefined,
      cta: data.trackingUrl ? 'Track your package' : 'View your order',
    },
    delivered: {
      subject: `Your order #${data.orderNumber} was delivered`,
      eyebrow: 'Delivered',
      heading: `Order #${data.orderNumber} was delivered`,
      intro: `Hello ${name}, your order has been marked delivered. If anything looks wrong, reply to this email or contact our support team.`,
      cta: 'View order details',
    },
    cancelled: {
      subject: `Your order #${data.orderNumber} was cancelled`,
      eyebrow: 'Order Cancelled',
      heading: `Order #${data.orderNumber} has been cancelled`,
      intro: `Hello ${name}, order #${ord} has been cancelled.${data.reason ? ` Reason: ${escapeHtml(data.reason)}.` : ''}${data.refundTiming ? ` ${escapeHtml(data.refundTiming)}` : ''}`,
      cta: 'View order details',
    },
    refunded: {
      subject: `Refund issued for order #${data.orderNumber}`,
      eyebrow: 'Refund Issued',
      heading: `Refund confirmed for #${data.orderNumber}`,
      intro: `Hello ${name}, a full refund of ${escapeHtml(data.refundAmount || data.total)} ${escapeHtml(data.currency)} has been issued.${data.refundTiming ? ` ${escapeHtml(data.refundTiming)}` : ''}`,
      cta: 'View order details',
    },
    partially_refunded: {
      subject: `Partial refund issued for order #${data.orderNumber}`,
      eyebrow: 'Partial Refund',
      heading: `Partial refund for #${data.orderNumber}`,
      intro: `Hello ${name}, a partial refund of ${escapeHtml(data.refundAmount || '')} ${escapeHtml(data.currency)} has been issued.${data.refundTiming ? ` ${escapeHtml(data.refundTiming)}` : ''}`,
      cta: 'View order details',
    },
  };

  const c = copyMap[template];
  const ctaUrl = template === 'shipped' && data.trackingUrl ? data.trackingUrl : data.orderUrl || `${siteUrl}/#/portal`;
  const bodyHtml = `
    <p style="margin:0 0 12px 0;">${c.intro}</p>
    ${c.extra || ''}
    ${tableHtml}
    ${data.shippingAddress ? `<p style="margin:12px 0 0 0;font-size:13px;color:${EMAIL_BRAND.colors.muted};"><strong style="color:${EMAIL_BRAND.colors.text};">Shipping address:</strong> ${escapeHtml(data.shippingAddress)}</p>` : ''}`;

  const text = `${c.heading}\n\n${c.intro.replace(/<[^>]+>/g, '')}\n\n${plainItems}\nTotal: ${data.total} ${data.currency}\n${ctaUrl}`;
  return {
    subject: c.subject,
    html: renderLayout({
      preheader: `${c.heading} — ${data.total} ${data.currency}`,
      eyebrow: c.eyebrow,
      heading: c.heading,
      bodyHtml,
      ctaLabel: c.cta,
      ctaUrl,
      siteUrl,
    }),
    text,
  };
}

export function renderContactEmails(
  data: { name: string; email: string; topic: string; message: string; referenceId: string },
  siteUrl: string,
): { admin: RenderedEmail; autoReply: RenderedEmail } {
  const adminHtml = renderLayout({
    preheader: `New inquiry from ${data.name} (${data.topic})`,
    eyebrow: 'Contact Inquiry',
    heading: `New message: ${data.topic}`,
    bodyHtml: `
      <p style="margin:0 0 8px 0;"><strong>Reference:</strong> <span style="font-family:${EMAIL_BRAND.fonts.mono};">${escapeHtml(data.referenceId)}</span></p>
      <p style="margin:0 0 8px 0;"><strong>From:</strong> ${escapeHtml(data.name)} &lt;${escapeHtml(data.email)}&gt;</p>
      <p style="margin:14px 0 0 0;padding:14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;white-space:pre-wrap;">${escapeHtml(data.message)}</p>
      <p style="margin:12px 0 0 0;font-size:12px;color:#64748b;">Reply directly to this email to respond to the sender.</p>`,
    ctaLabel: 'Open Admin Console',
    ctaUrl: `${siteUrl}/#/admin`,
    siteUrl,
  });

  const autoHtml = renderLayout({
    preheader: `We received your message (${data.referenceId})`,
    eyebrow: 'Support Confirmation',
    heading: 'We received your message',
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Hello ${escapeHtml(data.name)},</p>
      <p style="margin:0 0 12px 0;">Thank you for contacting ${escapeHtml(EMAIL_BRAND.name)} about <strong>${escapeHtml(data.topic)}</strong>. Our team will respond as soon as possible.</p>
      <p style="margin:0;font-size:13px;color:#64748b;">Reference: <strong style="font-family:${EMAIL_BRAND.fonts.mono};color:#0f172a;">${escapeHtml(data.referenceId)}</strong></p>`,
    ctaLabel: 'Visit Help Center',
    ctaUrl: `${siteUrl}/#/contact`,
    siteUrl,
  });

  return {
    admin: {
      subject: `[Contact ${data.referenceId}] ${data.topic} — ${data.name}`,
      html: adminHtml,
      text: `Reference: ${data.referenceId}\nFrom: ${data.name} <${data.email}>\nTopic: ${data.topic}\n\n${data.message}`,
    },
    autoReply: {
      subject: `We received your message (${data.referenceId})`,
      html: autoHtml,
      text: `Hello ${data.name},\n\nWe received your message about "${data.topic}". Reference: ${data.referenceId}.\n\n${EMAIL_BRAND.name}`,
    },
  };
}

export function renderAuthEmail(
  template: 'welcome' | 'email_verification' | 'password_reset',
  data: { name: string; actionUrl?: string; expiresIn?: string },
  siteUrl: string,
): RenderedEmail {
  const safeName = escapeHtml(data.name || 'there');
  if (template === 'email_verification') {
    return {
      subject: `Verify your email address — ${EMAIL_BRAND.shortName}`,
      html: renderLayout({
        preheader: 'Confirm your email address to activate your account.',
        eyebrow: 'Account Security',
        heading: 'Verify your email address',
        bodyHtml: `<p style="margin:0 0 12px 0;">Hello ${safeName}, please confirm your email address using the button below.${data.expiresIn ? ` This link expires in ${escapeHtml(data.expiresIn)}.` : ''}</p><p style="margin:0;font-size:12px;color:#64748b;">If you did not request this, you can safely ignore this email.</p>`,
        ctaLabel: 'Verify email',
        ctaUrl: data.actionUrl || `${siteUrl}/#/portal`,
        siteUrl,
      }),
      text: `Hello ${data.name || 'there'}, verify your email: ${data.actionUrl || siteUrl}`,
    };
  }
  if (template === 'password_reset') {
    return {
      subject: `Reset your password — ${EMAIL_BRAND.shortName}`,
      html: renderLayout({
        preheader: 'A password reset was requested for your account.',
        eyebrow: 'Account Security',
        heading: 'Reset your password',
        bodyHtml: `<p style="margin:0 0 12px 0;">Hello ${safeName}, use the button below to choose a new password.${data.expiresIn ? ` This single-use link expires in ${escapeHtml(data.expiresIn)}.` : ''}</p><p style="margin:0;font-size:12px;color:#64748b;">If you did not request a reset, no action is needed.</p>`,
        ctaLabel: 'Reset password',
        ctaUrl: data.actionUrl || `${siteUrl}/#/portal`,
        siteUrl,
      }),
      text: `Hello ${data.name || 'there'}, reset your password: ${data.actionUrl || siteUrl}`,
    };
  }
  return {
    subject: `Welcome to ${EMAIL_BRAND.name}`,
    html: renderLayout({
      preheader: 'Your account is ready to explore.',
      eyebrow: 'Welcome',
      heading: `Welcome, ${safeName}`,
      bodyHtml: `<p style="margin:0 0 12px 0;">Your ${escapeHtml(EMAIL_BRAND.name)} workspace is ready. You can review accounts, currency wallets, and security settings anytime.</p>`,
      ctaLabel: 'Open your workspace',
      ctaUrl: data.actionUrl || `${siteUrl}/#/portal`,
      siteUrl,
    }),
    text: `Welcome, ${data.name || 'there'}. Open your workspace: ${data.actionUrl || siteUrl}`,
  };
}
