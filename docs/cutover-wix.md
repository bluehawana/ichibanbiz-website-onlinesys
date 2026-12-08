# Moving ichiban.biz from Wix to our own server

Prepared 2026-12-08. Server: Prepaid-Host Frankfurt (204.11.1.37), code in `/opt/ichiban`, service `ichiban`,
nginx in front, reached through the Cloudflare tunnel `c8189f29-1b02-4364-a7fd-cd11dd817a6d`.

## Already in place (checked 2026-12-08)

- `ichiban.service` runs the current `main` (596bcae) on :3000; demo.bluehawana.com is the same server.
- nginx `sites-enabled/ichiban` answers `ichiban.biz` and `www.ichiban.biz` on :80/:443/:8088; the bare
  domain sends a 301 to `https://www.ichiban.biz` (the address Wix used and Google knows).
- The tunnel config (`/etc/cloudflared/config.yml`) already routes `ichiban.biz` and `www.ichiban.biz` to nginx :80.
- Nightly backups of `data/`: on the disk at 03:41 and to Cloudflare R2 at 03:52.
- 301s from the old Wix addresses (`/menu`, `/bokning`, …) are in `server/modules/seo.js`.

- Cloudflare → ichiban.biz → Caching → Browser Cache TTL = **Respect Existing Headers** (changed 2026-12-08 from
  4 hours, which overrode the server's `no-cache` and kept old CSS/JS in browsers for hours after a deploy).

## Stripe webhooks (state on 2026-12-08)

| Destination | State |
|---|---|
| `demo.bluehawana.com/api/stripe/webhook` | enabled, secret in `.env`: the one that works today |
| `ichiban.biz/api/stripe/webhook` | **disabled by Stripe** on 2026-12-07: it was made ahead of the switch, so every event hit Wix (403) for 9 days |
| `order.ichiban.biz/api/stripe/webhook` | **deleted** 2026-12-08 (old vibe-business staging) |
| `grab.bluehawana.com/api/stripe/webhook` | another app (Gråbo Bil), leave it alone |

Lesson: never create a live webhook destination for an address before that address is answered by our server.
Webhooks go to every destination in the account, so a destination nobody answers fails on every event.

The server now accepts several secrets in `STRIPE_WEBHOOK_SECRET`, comma-separated, so two destinations can
reach it at the same time (for example while rotating a secret).

## The switch, in order

1. **Before the day:** deploy `main` to the VPS; lower the TTL of the Cloudflare records for `@` and `www`
   (they are proxied, so this mostly matters for any grey-cloud record).
2. **Google and Facebook sign-in:** add `https://www.ichiban.biz/api/account/oauth/google/callback` and
   `…/facebook/callback` as allowed redirect URIs (Google Cloud project "Ichiban Sushi", Meta app "Ichiban Sushi").
   Keep the demo ones until the apps leave demo.bluehawana.com.
3. **DNS (Cloudflare dashboard → ichiban.biz → DNS; the owner does this, the local token has no DNS scope):**
   - delete only the records that point at Wix for `@` and `www` (A records / CNAME to Wix);
   - add `CNAME @ → c8189f29-1b02-4364-a7fd-cd11dd817a6d.cfargotunnel.com`, proxied;
   - add `CNAME www → c8189f29-1b02-4364-a7fd-cd11dd817a6d.cfargotunnel.com`, proxied;
   - **do not touch MX, TXT (SPF/DKIM/DMARC) or anything for mail**: mail for info@ichiban.biz runs through Cloudflare.
   - Or from the VPS: `cloudflared tunnel route dns c8189f29-… www.ichiban.biz` (only after deleting the Wix record).
4. **Check that it is ours:** `curl -sI https://www.ichiban.biz | grep -i wix` prints nothing, and
   `curl -s -X POST https://www.ichiban.biz/api/stripe/webhook` prints `{"error":"bad signature"}`.
5. **Base URL:** on the VPS, `sudo rm /etc/systemd/system/ichiban.service.d/demo-baseurl.conf`, then
   `sudo systemctl edit ichiban` → `Environment=BASE_URL=https://www.ichiban.biz` (www, not the bare domain: e-mail
   links, receipts and sign-in callbacks are built from it), then `sudo systemctl daemon-reload && sudo systemctl restart ichiban`.
6. **Stripe:** `bash /opt/ichiban/scripts/stripe-webhook-cutover.sh` (look), then `… --apply`. It refuses to run until
   step 4 passes. It moves the demo destination to www (same secret, no restart) and deletes the disabled one.
7. **Test for real:** one paid order on www.ichiban.biz → kitchen rings → e-mail and receipt arrive → refund it.
   In Stripe, Workbench → Webhooks → the www destination shows 200.
8. **After:** Google Business Profile and Search Console on `https://www.ichiban.biz`; Swish callback URL if Swish
   is switched on (it uses BASE_URL); then cancel Wix.

## Undo

Put the Wix records for `@` and `www` back in Cloudflare. Orders taken on our server stay in `/opt/ichiban/data`.
If the Stripe step ran, point the destination back: the same script logic with the URLs swapped, or in Workbench.

## Dates and the plan with the buyer (decided 2026-12-08)

- **Fri 11 Dec 2026:** the buyer pays the deposit for the deal.
- **Before 17 Dec 2026:** move ichiban.biz to our server (the steps above). The Wix plan's renewal on 17 Dec is
  cancelled and Wix still takes the online orders (68 orders / 25,284 kr in 30 days), so the switch has to be done
  before then or online ordering stops.
- **Before 1 Feb 2027:** the buyer decides:
  - **Wix:** we hand the Wix site over to her account; she pays Wix herself. Point the `@` and `www` records back to
    Wix (see Undo), move the Stripe account or keys to her, and take our server out of the loop.
  - **Our system:** a yearly fee from us, covering hosting and upkeep of the website and the three apps
    (customer app, staff app "Ichiban Personal", auto cashier "Ichiban Auto").
