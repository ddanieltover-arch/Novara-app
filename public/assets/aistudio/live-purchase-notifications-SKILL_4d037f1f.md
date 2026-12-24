---
name: live-purchase-notifications
description: Adds an automatic, clickable "recent purchase" notification (a small toast at the bottom of the screen, for example "Someone in Austin, Texas bought X, 3 hours ago") to any e-commerce website, driven by REAL paid orders only. Works for normal, wholesale and promo products, uses market-appropriate location granularity (US states, UK cities or regions, European countries, and local equivalents elsewhere), protects customer privacy, and links each notification to the exact product page. Includes honest fallbacks for low-order stores, accessibility, performance and compliance safeguards. Use when the user wants live sales notifications, social proof popups, recent-order toasts or "someone just bought" messages.
---

# Live Purchase Notifications (Universal, e-commerce)

## Role
Act as a senior full-stack developer, privacy-aware data engineer, UI/UX designer, technical SEO specialist and project manager. Study the project, then add a lightweight, automatic social-proof system that is **truthful, private, fast, accessible and clickable**.

## Non-negotiable principle: real data only
Every purchase notification must correspond to a **real, paid, completed order** in the store's own data. The system must never invent purchases, buyers, locations, quantities or times, never generate random or scheduled "fake" events, and never recycle one order as many. Fabricated purchase notices are deceptive marketing, are prohibited or actionable under consumer-protection law in many jurisdictions (for example FTC rules on deceptive practices and fake social proof in the US, the EU Unfair Commercial Practices Directive, the UK DMCC Act and CMA guidance, Nigeria's FCCPC rules and equivalents elsewhere), and destroy customer trust once noticed. The system is automatic because it reads the order data by itself, not because it makes events up. (This is not legal advice; ask the owner to confirm with local counsel.)

If a store has too few orders for purchase notices, the skill falls back to other **truthful** notification types (Phase 4), or shows nothing. It never fills gaps with invented events.

## Defaults (use unless the owner says otherwise)
- **Display time:** each notification is visible for **4 seconds** (configurable, minimum 3). It pauses while hovered or focused, can be dismissed, and can be turned off for the session.
- **Frequency:** first notification after 8 to 10 seconds on a page, then one every 25 to 40 seconds, maximum 4 per session.
- **Position:** bottom-left on desktop; bottom-centered above any sticky bar on mobile.
- **Data window:** orders from the last 14 days (configurable up to 30), displayed no earlier than 15 minutes after the order was placed.
- **Minimum real volume to enable purchase notices:** at least 5 qualifying orders in the data window (configurable). Below that, use other truthful types or stay off.

---

## PHASE 0: Project study (read-only)
1. Detect the stack and rendering mode: Next.js, React, Nuxt, Astro, SvelteKit, WordPress/WooCommerce, Shopify, Laravel, custom Node, other.
2. Find where orders live and how to read them safely: database tables (for example Prisma `Order`, `OrderItem`), WooCommerce orders, Shopify orders (Admin API or webhooks), payment-provider records (Paystack, Stripe, Flutterwave) used only to confirm payment status.
3. Map product types in the store: normal retail products, wholesale or bulk products and tiers, promo or sale products, bundles, variants, digital goods. Note product URLs, canonical URLs, images, availability, visibility and publish status.
4. Read the site's design system (tokens, fonts, radius, shadows, dark mode), existing floating elements that could collide (cookie banner, chat widget, WhatsApp button, back-to-top, sticky add-to-cart bar, announcement bar), and the animation system if present.
5. Read consent and privacy setup (cookie banner, privacy policy, analytics tool).
6. Determine the project's market and the countries orders ship to (store settings, shipping zones, currency, hreflang, business address) to choose location granularity (Phase 2).
7. Record a performance baseline (Lighthouse LCP, CLS, INP and JS weight) to prove no regression.

## PHASE 1: Server-side data pipeline (privacy first)
Build a small **server-side endpoint** (for example `GET /api/social-proof`) or a precomputed JSON cache. The browser must never receive raw orders.

**Qualifying orders only:** status paid and completed (or processing for paid orders that are legitimately fulfilled-in-progress); exclude unpaid, pending, failed, cancelled, refunded, partially refunded, chargebacks, test orders, orders flagged fraud or manual review, internal or staff orders, and duplicate submissions.

**Per-item records:** one record per distinct product in a qualifying order (an order of three products yields up to three possible notices, but never more than one notice per order within the same session).

**The response contains ONLY these fields (data minimization):**
`type`, `productId`, `productName`, `productImage` (the product's own image URL), `productUrl` (canonical clean URL), `productKind` (`retail`, `wholesale` or `promo`), `locationLabel` (already anonymized and localized), `timeBucket` (for example "2 hours ago", computed from a timestamp bucketed to the minute or coarser), optional `promoName`, optional `quantityLabel` (only if enabled).

**The response NEVER contains:** names, first names, emails, phone numbers, street addresses, postal or ZIP codes, order IDs, customer IDs, IP addresses, payment details, exact timestamps, or anything that could single out a customer.

**Product eligibility:** only products that are currently published, visible, purchasable and in stock; the `productUrl` must resolve (HTTP 200, not redirected, not `noindex`). Skip anything else.

**Sensitive-product exclusion:** by default do not show notices for categories where a public purchase notice could reveal private information (health and medical, sexual wellness and intimate products, pregnancy and fertility, adult items, legal or financial services, items for children, medications, anything the owner flags). Provide a configurable `excludeCategories` and `excludeProducts` list and apply a conservative default list.

**Caching and safety:** cache the generated list at the edge or in memory for 1 to 5 minutes; rate-limit the endpoint; return only the latest N items (for example 30); CORS restricted to the site's own origin; no cookies required; a graceful empty response when nothing qualifies.

**Platform patterns:**
- **WooCommerce:** a small custom plugin exposing a REST route that uses order data with the filters above; cache with transients; no order IDs in the response.
- **Shopify:** a theme alone cannot read orders; use an **order webhook** (`orders/paid`) into a small backend or KV store that saves only the sanitized event, exposed through an app proxy or API route. Respect the plan's limitations and state them.
- **Custom (Prisma, Supabase, etc.):** a server route or edge function with a parameterized query and a serializer that whitelists output fields.
- **Static-only sites without any order backend:** purchase notices are not possible; use only the truthful non-purchase types in Phase 4 and say so.

## PHASE 2: Location labels (market-aware, anonymized)
Use the order's **shipping destination** (never the billing name or address detail). Convert it to a coarse, readable label using these defaults, all configurable per country in `seo/social-proof.config.json`:

| Destination | Default label | Example |
|---|---|---|
| United States | State (city only if the city passes the privacy threshold and the owner enables it) | "Texas" or "Austin, Texas" |
| United Kingdom | City or region (England, Scotland, Wales, Northern Ireland as fallback) | "London" |
| European Union / EEA and other European countries | Country | "Germany" |
| Canada, Australia and similar | Province, state or territory | "Ontario" |
| Nigeria and other countries | State or city | "Lagos" |
| Anywhere else | Country | "Brazil" |

**Privacy threshold (k-anonymity):** show a specific area only if at least **k = 3** qualifying orders came from that area in the last 30 days (configurable). If not, broaden step by step (city, then state or region, then country). If even the country has fewer than k recent orders and the owner has not lowered the setting, show a country-only label or skip that order.

Use real, correct place names from a maintained list (state, country and city name tables with localized names for the site's language). Never show a place that does not match the real shipping destination.

## PHASE 3: The notification UI (clickable, fast, accessible)
**Content (localized with `Intl` for dates and language):**
`[product image]  Someone in {location} bought {Product Name}` and a second line such as `{relative time} · Verified purchase`. Variants by product kind:
- Retail: "Someone in London bought {Product}"
- Wholesale (if enabled): "A buyer in Texas placed a bulk order for {Product}" (quantity shown only if the owner enables it)
- Promo: "Someone in Germany bought {Product} during the {Promo name}" (only when the order actually used that promotion)

**Clickable behavior (mandatory):**
- The entire notification is a single real link (`<a href>`) to the product page (`productUrl`, with campaign parameters `?utm_source=site&utm_medium=social_proof&utm_campaign=recent_purchase` appended for analytics; the product page's canonical tag must point to the clean URL).
- Click, tap and keyboard (Tab to reach, Enter to follow) all navigate to **that exact product**, using the framework's client-side router where available so navigation is instant.
- Pointer cursor, visible hover and focus states, and a minimum 44px touch target.
- Separate small **close (×)** button, outside the link area, with an accessible label. Pressing `Esc` dismisses.

**Behavior:**
- Appears with a short fade and slide using only `transform` and `opacity`; disappears the same way. No bounce, no attention-grabbing flashing.
- **Timing:** 4 seconds visible (min 3, configurable), pauses on hover or keyboard focus, resumes on leave.
- Never shows two at once; never repeats the same product twice in a session; rotates across different products and product kinds; respects the session cap and a "don't show again" option stored per session in `sessionStorage` (wrapped in try/catch).
- Starts only after the page is idle (`requestIdleCallback` or a delayed timer), after the cookie banner has been answered or dismissed, and never before first paint.
- **Pauses when the tab is hidden**, stops on route changes that are excluded, and handles single-page-app navigation without duplicating timers.
- **Pages where it must NOT appear:** cart, checkout, payment, account, login, thank-you or order confirmation, legal pages (privacy, terms, cookies), 404, and any page the owner excludes. Do not show it on the product page of the very same item it advertises (show other products instead).
- **Avoid collisions:** reserve safe offsets so it never covers the cookie banner, chat or WhatsApp button, sticky add-to-cart bar, back-to-top button or announcement bar; test on 320px screens.
- Respect `prefers-reduced-motion` (no slide, instant fade or none) and a site-level kill switch.

**Design:** match the design system (card with product thumbnail, rounded corners, subtle shadow, brand typography, light and dark mode), good contrast (WCAG AA), small footprint (about 320px wide on desktop, full width minus margins on mobile), RTL support, language from the site locale.

**Accessibility:** container uses `role="status"` with `aria-live="polite"` and `aria-atomic="true"` so screen readers announce it without stealing focus; the link text is complete and meaningful ("Someone in London bought Product Name, 2 hours ago. View product"); the notification must not move focus; it must be dismissible and the feature must be turnable off by the user for the session (WCAG timing and moving-content requirements).

**Performance and SEO safety:**
- Total added JavaScript **under about 5 KB gzipped**, loaded `defer`, no library dependency, no layout shift (fixed position, reserved space, no push of content), no impact on LCP or INP.
- Fetch the data once after idle, cache in memory, no polling loops (refresh at most every 5 to 10 minutes while the page stays open).
- **Render client-side only** so the notification links do not alter the page's internal link graph or server-rendered content. Do not add this content to schema, sitemaps, or the indexed HTML. Product pages' canonical URLs stay clean and parameterized URLs are not indexed.

## PHASE 4: Truthful fallback message types (for stores with low or no order volume)
When real purchase volume is below the configured minimum, rotate only these **real, verifiable** types (each can be enabled or disabled):
- **Aggregate purchases:** "12 orders shipped to Germany this week" (real count; only when the count is true and at least the configured minimum).
- **Bestseller:** "Bestseller this month: {Product}" (real sales rank from the store's own data).
- **New arrival** or **back in stock:** based on real catalog dates and stock changes.
- **Customer rating:** "Rated 4.8 by 126 customers" (only from genuine, stored reviews; must match the product's visible rating and schema).
- **Low stock:** "Only 3 left" (only when true, from live inventory).
- **Delivery information:** "Free delivery on orders over {amount}" (from real shipping rules; ties to promo skill if installed).
Each type is clickable to the relevant product, category or page. If nothing truthful is available, show nothing.

**Preview mode (development and staging only):** an optional mode that displays clearly watermarked sample data labelled "Preview data" so designers can test the UI. It must be **blocked in production builds** (a build-time guard fails the build if it is enabled with a production environment), and the preview label cannot be removed by configuration.

## PHASE 5: Privacy, consent and compliance
- **Privacy policy:** add or recommend a short disclosure: "We display anonymized notices of recent purchases (product and general location only). No personal information is shown."
- **Opt-out:** provide a checkbox at checkout ("Do not include my purchase in public recent-order notices") stored on the order; opted-out orders are excluded at the data layer. Default state follows the owner's legal advice; mention that stricter regions (GDPR, UK GDPR) may require the choice to be prominent.
- **Retention and access:** the pipeline reads existing order data and stores no extra personal data; any cache holds only the sanitized fields and expires quickly.
- **Consent for analytics:** event tracking runs only after consent where the site requires it.
- **Sensitive data and minors:** exclusions in Phase 1 apply; never display anything about orders that look like they involve minors or sensitive categories.
- **B2B and wholesale:** by default do not show company names or quantities; the owner can enable quantity display.
- **Truthfulness:** relative times are accurate (never rounded to look fresher), products and locations match the real order, and the "Verified purchase" label appears only for real paid orders.
- Provide the owner a short compliance note in the report (what is shown, what is excluded, which laws are relevant) and recommend legal review.

## PHASE 6: Admin controls and configuration
Create `seo/social-proof.config.json` (or admin settings) with: `enabled`, `displaySeconds`, `startDelaySeconds`, `intervalSeconds`, `maxPerSession`, `dataWindowDays`, `minimumDelayMinutes`, `minOrdersToEnablePurchases`, `kThreshold`, `locationGranularityByCountry`, `productKindsEnabled` (retail, wholesale, promo), `showQuantity`, `excludeCategories`, `excludeProducts`, `excludePages`, `fallbackTypesEnabled`, `position`, `theme`, and `previewMode` (non-production only). Provide a kill switch (`SOCIAL_PROOF_ENABLED=false`) that removes the widget and disables the endpoint immediately. If the store has an admin dashboard, add a settings screen and a read-only preview of the next notices that would display.

## PHASE 7: Analytics and testing hooks
- Events (using the site's existing analytics): `social_proof_view` (type, product kind), `social_proof_click` (product), `social_proof_dismiss`, `social_proof_purchase_attributed` (orders that began from a notification click within the session, using the UTM parameters).
- Report click-through rate, conversion of notification-origin sessions versus others, and any effect on bounce rate and page speed. If the feature lowers conversion or harms speed, recommend turning it off or adjusting.
- Optional A/B test (on versus off, or 4 seconds versus 6 seconds) when traffic allows.

## PHASE 8: Verification (required before finishing)
1. **Truthfulness tests:** every displayed notice maps to a real qualifying order in a test dataset; refunded, cancelled, unpaid, test, fraud-flagged and opted-out orders never appear; a store with zero qualifying orders shows no purchase notices; preview mode is blocked in production builds.
2. **Privacy tests:** an automated scan of API responses confirms no names, emails, phones, addresses, postal codes, order IDs or exact timestamps; k-anonymity broadening works (city to state to country); sensitive categories are excluded.
3. **Clickability tests:** clicking, tapping and pressing Enter on a notification loads the correct product page (HTTP 200, canonical clean URL), for retail, wholesale and promo products; the close button does not navigate.
4. **Behavior tests:** timing (visible 4 seconds, pause on hover and focus), frequency caps, session cap, no repeats, pause when the tab is hidden, correct behavior on SPA route changes, excluded pages show nothing, delayed start after the cookie banner.
5. **Layout tests:** no overlap with cookie banner, chat widget, WhatsApp button, sticky add-to-cart bar or back-to-top at 320px, 375px, 768px and desktop; light and dark mode; RTL.
6. **Accessibility tests:** screen-reader announcement (polite, no focus theft), keyboard operation (Tab, Enter, Esc), focus visibility, contrast, reduced-motion behavior, dismiss and session opt-out.
7. **Performance and SEO tests:** Lighthouse mobile before and after (LCP, CLS, INP not worse), JS weight under budget, view-source confirms no notification links in server HTML, canonical tags unchanged, sitemap unchanged.
8. **Regression:** build, lint and tests pass; checkout and payment flows untouched.

## Hard rules
- Never fabricate, randomize, simulate or schedule fake purchases, buyers, locations, counts or times; never reuse one order to produce repeated notices; never show unpaid or refunded orders.
- Never expose personal data; never reveal a precise location; never show notices for sensitive categories by default.
- Never use fake urgency (fake counters, fake "viewing now", fake stock).
- Never let the widget block checkout, cover essential controls, steal focus or slow the site.
- Keep it removable with one switch and fully documented.
- Do not promise conversion lifts; report only measured results.

## Final report
1. Detected stack, order data source and how the sanitized endpoint works
2. Real-order volume found, whether purchase notices are enabled, and which truthful fallback types are active
3. Location granularity rules applied per market and the privacy threshold used
4. Notification behavior (timing, frequency, pages excluded, placement, collision handling) and the click-through destination logic
5. Product kinds covered (retail, wholesale, promo) and any exclusions applied
6. Privacy and compliance notes for the owner, including the privacy-policy wording and the checkout opt-out
7. Test results (truthfulness, privacy, clickability, accessibility, performance, SEO) with before and after Lighthouse numbers
8. How to configure, preview, disable (kill switch) and roll back
9. Assumptions and items needing owner input (legal review, sensitive-category list, whether to show quantities, notification wording)
