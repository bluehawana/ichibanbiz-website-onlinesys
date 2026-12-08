#!/usr/bin/env bash
# Moves the Stripe webhook from demo.bluehawana.com to www.ichiban.biz at the switch from Wix.
# Run ON THE VPS, after www.ichiban.biz answers from our server (DNS through the Cloudflare tunnel).
#
#   bash /opt/ichiban/scripts/stripe-webhook-cutover.sh            # look only: prints what it would do
#   bash /opt/ichiban/scripts/stripe-webhook-cutover.sh --apply    # do it
#
# What --apply does, in the live Stripe account the server's own key belongs to:
#   1. points the demo destination at https://www.ichiban.biz/api/stripe/webhook — its signing secret stays
#      the same, so .env and the server need no change and no restart;
#   2. deletes the old, disabled https://ichiban.biz/api/stripe/webhook destination (it was created before
#      the switch, never had the right secret in .env, and was turned off by Stripe on 2026-12-07).
# The bare domain answers with a 301 to www, and Stripe does not follow redirects: the URL must be www.
set -euo pipefail

NEW_URL="https://www.ichiban.biz/api/stripe/webhook"
DEMO_URL="https://demo.bluehawana.com/api/stripe/webhook"
OLD_URL="https://ichiban.biz/api/stripe/webhook"
ENV_FILE="${ENV_FILE:-/opt/ichiban/.env}"
APPLY=0; [ "${1:-}" = "--apply" ] && APPLY=1

KEY=$(sudo -n grep -h '^STRIPE_SECRET_KEY=' "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d "\"'")
[ -n "$KEY" ] || { echo "no STRIPE_SECRET_KEY in $ENV_FILE"; exit 1; }

# 1. is www.ichiban.biz our server? Ours answers an unsigned webhook with {"error":"bad signature"}; Wix with a 403 page.
body=$(curl -sS -m 20 -X POST "$NEW_URL" | tr -s ' \n\t' ' ' || true)
if [ "$body" != '{"error":"bad signature"}' ]; then
  echo "STOP: $NEW_URL is not answered by our server yet (got: ${body:0:80})."
  echo "      Switch DNS first (docs/cutover-wix.md, step 3), then run this again."
  exit 1
fi
echo "ok: $NEW_URL is answered by our server"

list() { curl -sS -u "$KEY:" "https://api.stripe.com/v1/webhook_endpoints?limit=100"; }
id_for() { list | python3 -c 'import sys,json; u=sys.argv[1]; print(next((e["id"] for e in json.load(sys.stdin)["data"] if e["url"]==u), ""))' "$1"; }

demo_id=$(id_for "$DEMO_URL"); new_id=$(id_for "$NEW_URL"); old_id=$(id_for "$OLD_URL")
echo "demo destination: ${demo_id:-none}   www destination: ${new_id:-none}   old bare-domain destination: ${old_id:-none}"

if [ -n "$new_id" ]; then
  echo "www destination already exists — nothing to move."
elif [ -n "$demo_id" ]; then
  echo "will point $demo_id at $NEW_URL"
  [ $APPLY = 1 ] && curl -sS -u "$KEY:" "https://api.stripe.com/v1/webhook_endpoints/$demo_id" \
      --data-urlencode "url=$NEW_URL" -d "description=Ichiban Sushi (www.ichiban.biz) — secret in /opt/ichiban/.env" -o /dev/null -w "  moved: HTTP %{http_code}\n"
else
  echo "STOP: no demo destination to move. Create one for $NEW_URL in Stripe and put its secret in .env."; exit 1
fi

if [ -n "$old_id" ]; then
  echo "will delete the old bare-domain destination $old_id"
  [ $APPLY = 1 ] && curl -sS -u "$KEY:" -X DELETE "https://api.stripe.com/v1/webhook_endpoints/$old_id" -o /dev/null -w "  deleted: HTTP %{http_code}\n"
fi

[ $APPLY = 1 ] || { echo; echo "Nothing changed. Run again with --apply to do it."; exit 0; }
echo; echo "Destinations now:"
list | python3 -c 'import sys,json; [print(" ", e["id"], e["status"], e["url"]) for e in json.load(sys.stdin)["data"]]'
echo "Next: place one test order on https://www.ichiban.biz and check Stripe shows a 200 for its delivery."
