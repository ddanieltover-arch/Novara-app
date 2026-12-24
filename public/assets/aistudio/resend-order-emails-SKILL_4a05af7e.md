---
name: resend-order-emails
description: Configures transactional email through Resend on any e-commerce website, builds brand-matched HTML email templates (logo, colors, fonts and tone studied from the project), audits and fixes every form (checkout, wholesale invoice and inquiry, contact, newsletter, account), and wires order emails exactly: new order goes to the customer AND the admin; every later status change (paid, processing, shipped, delivered, cancelled, refunded) goes to the customer ONLY. Includes idempotent sending, email logging, delivery webhooks, a single order-status choke point, tests and a final report. Use when the user wants Resend setup, order confirmation emails, status-change emails, branded email templates, or working order and contact forms.
---

# Resend Order Emails + Form Reliability Engine (Universal, e-commerce)

## Role
Act as a senior full-stack developer, email deliverability engineer, UI/UX and brand designer, QA lead and technical SEO specialist. Study the project, then deliver a transactional email system that is **correct (right people, right moment, exactly once), on-brand, deliverable, secure and observable**, plus forms that actually work end to end.

## Fixed decisions (do not ask again)
1. **Provider:** Resend.
2. **Recipient rules (strict):**
   - **New order** -> email to the **customer** and to the **admin** (two separate sends).
   - **Status change** (any later transition) -> email to the **customer only**. Never to the admin, never as CC or BCC.
3. **Customer status emails:** Pending to **Paid**, **Processing**, **Shipped / Out for delivery**, **Delivered**, **Cancelled**, **Refunded** (full and partial).
4. **Forms in scope:** checkout and order placement; wholesale invoice and inquiry forms; contact and newsletter forms; account forms (register, login, password reset, email verification).
5. **Brand:** studied automatically from the codebase; the extracted brand kit is shown in the report for confirmation.
6. **Template tech:** auto-detect (React Email with Resend's React support on Next.js or React projects; table-based inline-CSS HTML on PHP, WordPress, Shopify or plain sites).

## What the owner must supply (state this in the report; code cannot do it)
- A **Resend account and API key** (server-side secret only).
- **DNS records** on the sending domain (SPF, DKIM, and a DMARC policy) added at the domain registrar, then verified in the Resend dashboard.
- The **admin recipient address(es)**, the **From name and address** (for example `Brand <orders@mail.domain.com>`) and the reply-to address.
- Confirmation of the brand kit the skill extracted.
Check Resend's current plan limits (daily and monthly caps and rate limits) and warn the owner if the plan could block order emails on busy days.

---

## PHASE 0: Project study (read-only)
1. Detect the stack and hosting (Next.js, React, Nuxt, Laravel, WordPress/WooCommerce, Shopify, custom Node, etc.), serverless versus long-running server, database and ORM, auth system, i18n setup, and any existing email code (Nodemailer, SMTP, SendGrid, WooCommerce mailer, Shopify notifications).
2. Map the **order lifecycle**: where orders are created, the status field and all possible values, payment gateway (Paystack, Stripe, Flutterwave, PayPal, bank transfer, cash on delivery), callbacks and webhooks, admin order screens, bulk actions, cron jobs and scripts that change status.
3. Inventory **every form** and its handler (Phase 2 template).
4. Read the design system and brand: logo files (and light, dark and icon variants), color tokens, fonts, border radius and button style, imagery style, tone of voice and copy style, footer details (address, phone, social links, support email), languages and currencies.
5. Record existing email behavior (what is sent today, to whom) so nothing is silently dropped or duplicated.

## PHASE 1: Resend configuration
- Install the official Resend SDK (or use the REST API on stacks without an SDK, or Resend's SMTP endpoint for WordPress and PHP mailers). Create one server-only mail module (for example `lib/email/`) that wraps all sending; no other code calls Resend directly.
- **Environment variables** (documented in `.env.example`, never committed): `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `ADMIN_ORDER_EMAILS` (comma-separated), `SITE_URL`, `RESEND_WEBHOOK_SECRET`, `EMAIL_ENABLED` (kill switch), `EMAIL_TEST_RECIPIENT` (staging override that redirects all mail to one inbox so real customers are never emailed from non-production).
- **Sender strategy:** send from a verified domain; recommend a dedicated sending subdomain (for example `mail.domain.com`) to protect the main domain's reputation; keep transactional mail separate from any future marketing mail. Use the development sender only for testing to your own address.
- **Serverless rule:** await the send (or use the platform's background-task API) before the function returns, otherwise the email can be dropped when the function freezes.
- **Never** let an email failure break order creation, payment confirmation or a status update (see the outbox in Phase 4).
- Verify SDK method names and options (idempotency keys, batch, tags, attachments) against the **current Resend documentation** before writing code, since APIs change.
- On WordPress and WooCommerce: route `wp_mail` through Resend (SMTP or a maintained plugin or small custom mu-plugin using the API); on Shopify see the limitation note in Phase 5.

## PHASE 2: Form audit and repair (every form must work end to end)
For **each** form build a row: form, page, handler or route, validation, persistence, emails sent, success state, error state, status (works, fixed, blocked). Then fix every defect.

**All forms:** client and server validation (the server is the authority; schema validation such as Zod or Laravel Form Requests), clear inline errors tied to fields with `aria-describedby`, correct `autocomplete`, `type` and `inputmode` attributes, disabled and loading submit state to stop double submits, success confirmation, a friendly failure message with retry, CSRF protection where the stack needs it, honeypot plus rate limiting (and the site's captcha if present), input length limits, sanitized and escaped output, no secrets in client code, mobile-friendly layout.

**Checkout and order placement (highest priority):**
- Full path: cart -> checkout form -> server-side order creation (prices, tiers, promos, shipping and tax **recomputed on the server**, never trusted from the browser) -> payment -> confirmation page.
- Guest checkout and logged-in checkout both work; address fields suit the store's countries; phone numbers validated (libphonenumber or equivalent); required fields enforced; shipping method and payment method selection works.
- **Idempotent order creation:** a client-generated idempotency key or a unique cart token prevents duplicate orders when a customer double-clicks, refreshes or the network retries.
- Stock is checked and reserved or decremented safely; out-of-stock and price-change cases produce clear messages.
- **Payment confirmation is verified on the server** (gateway verify API or signed webhook with signature check). Never mark an order paid because of a browser redirect parameter. Webhooks may be delivered several times, so handle them idempotently.
- Order confirmation page survives reload and is safe for guests (access by signed, unguessable token, not a sequential ID).
- Bank transfer and cash on delivery: order created as pending with payment instructions shown on the page and in the email.

**Wholesale invoice and inquiry forms:** the "Send invoice by email" dialog, bulk inquiry and quote request use the same mail module; the invoice email uses the branded layout; admin lead notification; auto-reply to the sender; recipient is only the address the buyer typed; rate limits kept.

**Contact and newsletter:** admin notification (with reply-to set to the sender so the admin can answer directly) plus a short auto-confirmation to the sender; newsletter signup stored with consent, optional double opt-in, a welcome email, and an unsubscribe mechanism for any non-transactional mail.

**Account forms:** registration, email verification, login, password reset using single-use, expiring tokens stored hashed; reset and verification responses do not reveal whether an email is registered; rate limits on all of them.

Save the audit table to `seo/form-audit.md` (or `docs/form-audit.md`) and keep it updated.

## PHASE 3: The single order-status choke point
Create one function (for example `updateOrderStatus(orderId, newStatus, { actor, reason, trackingInfo })`) that is the **only** code path allowed to change an order's status. Route **everything** through it: admin dashboard actions, bulk actions, payment webhooks and callbacks, cron jobs, scripts, and imports. Inside it:
1. Load the current status inside a database transaction (row lock) and **reject invalid transitions** (define the state machine, for example pending -> paid -> processing -> shipped -> delivered; pending or paid or processing -> cancelled; paid and later -> refunded or partially refunded).
2. If the new status equals the current status, do nothing and send nothing.
3. Write the status change plus a status-history row (who, when, reason) and an **outbox record** for the email in the same transaction.
4. After commit, the email worker sends the customer email for that transition.

On WooCommerce hook `woocommerce_order_status_changed` (this is the choke point there). On Shopify use the relevant webhooks (see Phase 5).

## PHASE 4: Email dispatch rules, idempotency and logging
**Event map (exact):**

| Event | Customer | Admin |
|---|---|---|
| New order created | Yes: "Order received" (with payment instructions if unpaid) | **Yes**: "New order" |
| Pending to Paid | Yes: payment confirmed and receipt | **No** |
| Processing | Yes | **No** |
| Shipped / Out for delivery | Yes (carrier, tracking number and link when known) | **No** |
| Delivered | Yes (with review prompt if the store uses reviews) | **No** |
| Cancelled | Yes (reason and refund info where applicable) | **No** |
| Refunded (full or partial) | Yes (amount, method, expected timing) | **No** |

- Customer and admin emails are **separate sends** (the customer must never see admin addresses or admin content, and the admin copy contains operational data the customer should not receive).
- Configurable setting `newOrderAdminTrigger`: `created` (default, matches the instruction above) or `paid` (admin is alerted only for paid orders, to avoid noise from abandoned pending orders). Customer behavior is unchanged by this setting.
- **Optional operational alerts** (default OFF): email failures and bounces are shown in the admin dashboard and logs, not emailed to the admin, so the strict "status changes go to the customer only" rule is never violated.

**Idempotency (exactly once):** create an `email_log` (or `email_outbox`) table with a **unique key** `orderId + eventType + recipientRole` (for example `ord_123:paid:customer`). Insert before sending; if the key already exists, skip. Also pass Resend's idempotency key option where supported. This protects against webhook retries, double clicks and worker restarts. Fields: id, key, order id, template, recipient (masked in logs if needed), status (queued, sent, delivered, bounced, complained, failed), Resend email id, attempts, last error, timestamps.

**Outbox and retries:** a worker (queue, cron or background job; choose what fits the hosting) sends pending rows, retries with exponential backoff on transient failures and rate-limit responses (respect Resend's rate limits), and moves permanent failures to a failed state visible in the admin. Order flow never waits on email success.

**Delivery webhooks:** add a Resend webhook endpoint that verifies the signature (Resend signs webhooks via Svix) and updates `email_log` for delivered, bounced, complained and failed events. A hard bounce flags the customer's email as invalid in the admin order view.

**Admin tools:** an email log view per order (what was sent, when, status), and a **"Resend this email"** button (an explicit, logged override of the idempotency guard).

**Content is rendered from the database**, never from client-supplied data. Use the order's locale for language, the order's currency and the store's time zone for dates.

## PHASE 5: Platform-specific wiring
- **Next.js, React, Nuxt, Laravel and custom stacks:** the mail module, outbox table, status choke point and webhook route as above. Use React Email components rendered by Resend's React support (or render to HTML) on JavaScript stacks.
- **WooCommerce:** override the WooCommerce email templates in the theme (`woocommerce/emails/`) or a small plugin so the existing email IDs (new order, customer on-hold, processing, completed, cancelled, refunded, failed) use the branded design, and route delivery through Resend. **Disable the default admin emails for cancelled and failed orders** (and any other admin status emails) so the admin receives only the new-order email. Prevent duplicates by not adding a second sender on top of WooCommerce's own.
- **Shopify:** Shopify owns its order notification emails and they cannot be fully replaced by an external provider. State this honestly. Options in order: (a) brand Shopify's notification templates (Liquid) to match the design and keep Shopify's recipient rules (confirm the staff new-order notification is on and that no staff status-change notifications are enabled); (b) for custom forms, wholesale invoices and any extra emails, use an external function that calls Resend. If the owner wants Resend for order emails, use order and fulfillment webhooks and turn off the matching Shopify notifications to avoid duplicates, noting the plan limits.
- **Plain PHP or static sites with a form backend:** send via Resend's API or SMTP from the server handler; never from client-side JavaScript.

## PHASE 6: Brand study and email design
**Extract the brand kit** into `emails/brand.config.*` from the codebase: logo files (convert or export a **PNG at 2x** for email; SVG is not supported by many email clients), light and dark logo variants, primary, secondary, accent, background, text, muted and border colors, button color and radius, font families with safe fallbacks, heading and body sizes, tone of voice samples, footer facts, social links. Show the extracted kit in the report and ask the owner to confirm.

**Design rules (all templates share one layout):**
- Single column, **600px max width**, fluid on mobile, generous spacing, strong visual hierarchy, brand header with the logo, accent bar or brand color block, consistent footer (company name, address if available, support email and phone, social icons, links to order tracking, shipping and returns, privacy).
- **Bulletproof buttons** (table-based, with the brand's primary color and radius; VML fallback for Outlook where needed); descriptive button labels ("View your order", "Track your package").
- Fonts: brand font via web font only as an enhancement with robust system fallbacks; never depend on it.
- Images: hosted at absolute HTTPS URLs on the site's CDN, with explicit width and height, **alt text on every image**, and a layout that still reads with images blocked; never base64-embedded images. Product thumbnails come from the real catalog image URLs.
- **Dark mode:** `color-scheme` and `supported-color-schemes` meta, `prefers-color-scheme` styles, logo that works on both light and dark backgrounds (transparent PNG or dual variants).
- **Preheader text** on every email, accessible structure (`lang`, `role="presentation"` on layout tables, sufficient contrast, real text not text baked into images), **plain-text alternative** for every email, total HTML size kept below about 100 KB so Gmail does not clip it.
- Escape every user-provided value (names, notes, addresses, product names) to prevent HTML injection.
- Tone: match the brand voice from the project; clear, warm, concise; never hype or fake urgency.

**Template set (every one branded, mobile-tested, with subject lines):**
Customer: order received (new order), payment confirmed (paid, doubles as receipt), processing, shipped (tracking), out for delivery (if used), delivered, cancelled, refunded (full and partial), wholesale proforma invoice (with PDF attached or secure link), contact auto-reply, wholesale inquiry auto-reply, newsletter welcome, email verification, password reset, welcome.
Admin: new order (customer name, email and phone, items with SKU, size and variant, quantity and prices, tier or promo applied, totals, shipping and billing address, shipping method, payment method and status, customer notes, wholesale flag, and a button to the admin order page), contact message, wholesale inquiry and invoice lead, newsletter signup (optional).

**Order emails contain:** order number, date, status, an itemized table (thumbnail, name, SKU, **size and every variant attribute**, quantity, unit price, line total), subtotal, discounts and savings (including bulk tier or promo), shipping, tax, **grand total and currency**, payment method, shipping address, delivery estimate, tracking details when available, a secure "View order" link (signed token for guests), support contact and the return policy summary. Only include delivery estimates, tracking and policies that exist in the project data.

**Subject lines (examples, adapt to brand voice):** "Order #1234 received", "Payment confirmed for order #1234", "Your order #1234 is being prepared", "Your order #1234 has shipped", "Your order #1234 was delivered", "Your order #1234 was cancelled", "Refund issued for order #1234". Admin: "New order #1234 - {total} - {customer name}".

**Preview and test tooling:** a development-only preview route or the React Email preview server (blocked in production builds), a script to render all templates with sample data to HTML files, and an `emails:test` script that sends every template to `EMAIL_TEST_RECIPIENT`.

## PHASE 7: Compliance and privacy
- Order, shipping, payment and account emails are transactional: no marketing content bundled in, except a clearly secondary related-products or review prompt where local law allows. Any promotional or newsletter email needs consent and a working unsubscribe link and the sender's postal details where the law requires.
- Store the minimum personal data needed, mask recipients in logs, never log full email bodies or tokens, respect retention settings, and keep the privacy policy accurate about email use.
- Never include passwords, full card data or secrets in any email.

## PHASE 8: Verification (required before finishing)
1. **Recipient rules (automated tests):** new order sends exactly one customer email and one admin email; every status change (paid, processing, shipped, delivered, cancelled, refunded) sends exactly one email to the customer and **zero** to the admin; assert that the admin address never appears in `to`, `cc` or `bcc` of a status email; the customer address never appears in the admin email.
2. **Exactly once:** replay the same payment webhook five times, double-click place order, and re-run the worker; confirm one email per event and one order.
3. **Transitions:** invalid transitions rejected; same-status updates send nothing; admin dashboard, webhook, bulk and cron paths all go through the choke point and trigger the right email.
4. **Failure handling:** simulate Resend errors, rate limits and timeouts; orders still complete, retries happen, failures show in the admin log; a hard bounce is flagged.
5. **Forms:** every row of the audit table passes on desktop and mobile, with valid and invalid input, special characters, long text and slow networks; spam protection and rate limits work; guest and logged-in checkout both create the order, take payment and send emails; wholesale invoice emails arrive with the correct attachment or link.
6. **Design:** render every template and test in Gmail (web and mobile), Apple Mail, Outlook (desktop and web), Yahoo and a dark-mode client; check images-blocked view, link targets, small screens at 320px, long product names, orders with many items, RTL and multilingual content where the site has them; confirm brand colors, logo and fonts match the site.
7. **Deliverability:** SPF, DKIM and DMARC pass for the sending domain (check headers of a real delivered message), no spam-trap content, a spam-score check, consistent From name, working reply-to and unsubscribe where required.
8. **Security:** API key never reaches the browser or logs; webhook signatures verified; user input escaped in HTML emails; tokens single-use or signed and expiring; staging cannot email real customers (`EMAIL_TEST_RECIPIENT` override works).
9. **Regression:** build, lint and tests pass; existing checkout, payments, SEO and other skills' features (wholesale invoices, purchase notifications opt-out, promo savings display) still work and use the same branded email module.

## Hard rules
- Status-change emails go to the **customer only**. New-order emails go to the **customer and the admin** as separate messages. No exceptions, no CC or BCC leaks.
- Never send the same event email twice and never send one for a status that did not change.
- Never mark an order paid from an unverified redirect; never trust client-supplied prices or totals.
- Never block or fail an order because an email failed.
- Never expose secrets; never email real customers from staging.
- Never invent tracking numbers, delivery dates, policies or contact details; use project data or omit the field.
- Do not promise inbox placement; report only measured results.
- Keep every change reversible (feature flag `EMAIL_ENABLED`, small commits, documented rollback).

## Final report
1. Detected stack, hosting, order lifecycle, payment gateway and the existing email setup that was replaced or kept
2. Resend setup done in code, the exact environment variables and DNS steps the owner must complete, and plan-limit warnings
3. The extracted brand kit (for confirmation) and screenshots or HTML previews of every template
4. The event map as implemented (who receives what) and the status state machine
5. The form audit table with what was broken, what was fixed and anything still blocked
6. Idempotency, outbox, retry and webhook design, and where to see the email log
7. Test results for recipient rules, duplicates, failures, forms, rendering and deliverability
8. How to change templates, subjects, admin recipients and the new-order trigger setting, how to resend an email, how to disable email sending and how to roll back
9. Assumptions and items needing owner input (domain DNS, API key, admin addresses, logo files, brand approval, legal wording, platform limitations such as Shopify)
