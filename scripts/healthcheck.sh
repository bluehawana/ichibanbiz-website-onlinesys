#!/usr/bin/env bash
# Morning check before the restaurant opens (systemd timer: Mon–Fri 09:00, Sat–Sun 11:00, server time = Swedish time).
# Looks at everything an online order depends on, repairs what a restart or a permission fix can repair,
# and mails the owner (NOTIFY_EMAIL) only when something was wrong. Runs as root.
#   HEALTH_FORCE_MAIL=1  send the report even when all is well (to test the mail)
#   HEALTH_NO_REPAIR=1   look only, change nothing
set -u
ROOT=/opt/ichiban
ENVF=$ROOT/.env
SITE=https://www.ichiban.biz
REQUIRED="ADMIN_PIN SECRET STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET RESEND_API_KEY BASE_URL"
PROBLEMS=(); FIXED=(); OPEN=(); NOTES=()
repair() { [ "${HEALTH_NO_REPAIR:-}" != 1 ]; }
val() { grep -E "^$1=" "$ENVF" 2>/dev/null | tail -1 | cut -d= -f2-; }
code() { curl -s -o /dev/null -m 15 -w '%{http_code}' "$@" 2>/dev/null; }
bad() { PROBLEMS+=("$1"); }

# 1. the settings file: there, readable by the server (root:ichiban 640), nothing essential empty
ENV_OK=1
if [ ! -s "$ENVF" ]; then
  bad "settings file $ENVF is missing or empty"; OPEN+=("put $ENVF back from a backup ($ROOT/.env.bak-*)"); ENV_OK=0
else
  if [ "$(stat -c '%U:%G %a' "$ENVF")" != "root:ichiban 640" ]; then
    bad "settings file had owner/mode $(stat -c '%U:%G %a' "$ENVF"), the server could not be sure to read it"
    if repair && chown root:ichiban "$ENVF" && chmod 640 "$ENVF"; then FIXED+=("settings file set back to root:ichiban 640"); NEED_RESTART=1; else OPEN+=("chown root:ichiban $ENVF; chmod 640 $ENVF"); fi
  fi
  for k in $REQUIRED; do
    [ -n "$(val "$k")" ] || { bad "setting $k is empty or missing"; OPEN+=("fill in $k in $ENVF and restart ichiban"); ENV_OK=0; }
  done
fi
PORT=$(val PORT); PORT=${PORT:-3000}

# 2. the services
for s in ichiban cloudflared nginx ichiban-mailwatch.timer; do
  if ! systemctl is-active -q "$s"; then
    bad "$s was not running"
    if repair && systemctl restart "$s" && sleep 4 && systemctl is-active -q "$s"; then FIXED+=("$s started again"); else OPEN+=("$s does not start: journalctl -u $s"); fi
  fi
done

# 3. the server started without its settings (default PIN) -> restart so it reads them
if journalctl -u ichiban -n 400 --no-pager 2>/dev/null | grep 'Ichiban server ig' | tail -1 | grep -q 'PIN: 1234'; then
  bad "the server was running with the default admin PIN (it had not read its settings)"; NEED_RESTART=1
fi
if [ "${NEED_RESTART:-0}" = 1 ] && [ "$ENV_OK" = 1 ]; then
  if repair && systemctl restart ichiban && sleep 4 && systemctl is-active -q ichiban; then FIXED+=("server restarted to read its settings"); else OPEN+=("restart ichiban by hand"); fi
fi

# 4. the site answers on the machine itself; a restart is the repair
local_ok() { [ "$(code "http://127.0.0.1:$PORT/")" = 200 ] && curl -s -m 15 "http://127.0.0.1:$PORT/api/menu" | python3 -c 'import sys,json; d=json.load(sys.stdin); sys.exit(0 if sum(len(c["items"]) for c in d["categories"])>20 else 1)' 2>/dev/null; }
if ! local_ok; then
  bad "the website or its menu did not answer on the server"
  if repair && systemctl restart ichiban && sleep 5 && local_ok; then FIXED+=("server restarted, site and menu answer again"); else OPEN+=("site still not answering on the server: journalctl -u ichiban -n 80"); fi
fi

# 5. the site answers from outside (through Cloudflare); restart the tunnel and the web server if not
pub_ok() { for i in 1 2 3; do [ "$(code "$SITE/")" = 200 ] && [ "$(code "$SITE/api/menu")" = 200 ] && return 0; sleep 5; done; return 1; }
if ! pub_ok; then
  bad "$SITE did not answer from outside"
  if repair && systemctl restart cloudflared nginx && sleep 8 && pub_ok; then FIXED+=("tunnel and web server restarted, $SITE answers again"); else OPEN+=("$SITE still unreachable from outside: check Cloudflare and journalctl -u cloudflared"); fi
fi

# 6. ordering and payment as the customer sees them
CFG=$(curl -s -m 15 "http://127.0.0.1:$PORT/api/config")
if [ -n "$CFG" ]; then
  echo "$CFG" | grep -q '"onlinePayment":true' || { bad "card payment is switched off on the site"; OPEN+=("check STRIPE_SECRET_KEY in $ENVF"); }
  echo "$CFG" | grep -q '"orderingPaused":true' && NOTES+=("online ordering is paused (the switch in Admin) — fine if that is meant")
fi
SK=$(val STRIPE_SECRET_KEY)
if [ -n "$SK" ]; then
  c=$(code -u "$SK:" https://api.stripe.com/v1/balance)
  [ "$c" = 200 ] || { bad "Stripe refused the key (answer $c): customers cannot pay by card"; OPEN+=("check the key in the Stripe dashboard"); }
fi

# 7. room on the disk, data files readable, the till registered for the alarm
USED=$(df --output=pcent "$ROOT" | tail -1 | tr -dc 0-9)
[ "${USED:-0}" -lt 90 ] || { bad "disk is ${USED}% full"; OPEN+=("free space on the server"); }
for f in "$ROOT"/data/*.json; do
  python3 -c 'import sys,json; json.load(open(sys.argv[1]))' "$f" 2>/dev/null || { bad "data file $(basename "$f") cannot be read as JSON"; OPEN+=("restore $(basename "$f") from backup"); }
done
python3 - "$ROOT/data/push-tokens.json" <<'P' 2>/dev/null || NOTES+=("no till or kitchen device is registered for the order alarm")
import sys,json
sys.exit(0 if any(t.get('role') in ('kassa','kok') for t in json.load(open(sys.argv[1]))) else 1)
P

# 8. what the phone apps depend on. Installed apps cannot be changed from here, so everything they call must keep
#    answering: both server names (builds up to 8 of the customer app call demo.bluehawana.com, later ones www),
#    the menu, the settings, a dish photo in both sizes, and the store pages the website sends customers to.
for H in https://www.ichiban.biz https://demo.bluehawana.com; do
  for P in /api/menu /api/config /api/liseberg /api/pickup-slots; do
    c=$(code "$H$P"); [ "$c" = 200 ] || { sleep 5; c=$(code "$H$P"); }
    [ "$c" = 200 ] || { bad "the apps cannot reach $H$P (answer $c)"; OPEN+=("$H$P must answer 200: installed apps depend on it"); }
  done
  IMG=$(curl -s -m 15 "$H/api/menu" | python3 -c 'import sys,json; i=json.load(sys.stdin)["categories"][0]["items"][0]["img"]; print(i if i.startswith("/") else "/assets/img/menu/s/"+i)' 2>/dev/null)
  if [ -n "$IMG" ]; then
    t=$(curl -s -o /dev/null -m 20 -w '%{http_code} %{content_type}' "$H$IMG"); case "$t" in "200 image/"*) ;; *) bad "a dish photo does not load for the apps: $H$IMG ($t)"; OPEN+=("dish photos must load on $H");; esac
  fi
done
for U in $(grep -ohE 'https://(apps\.apple\.com|play\.google\.com)/[^"]+' "$ROOT/public/index.html" "$ROOT/public/app.html" 2>/dev/null | sed 's/&amp;/\&/g' | sort -u); do
  c=$(code -L -A 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15' "$U")
  # a button we have hidden (hidden … href="…") is not a promise to customers: only say when its app is back
  if grep -qF "hidden style=\"display:none\" href=\"$U\"" "$ROOT/public/index.html" "$ROOT/public/app.html" 2>/dev/null; then
    # (only the App Store button: it was hidden because the app left the store; Google Play was hidden while the app is being fixed)
    case "$U" in *apps.apple.com*) ;; *) continue;; esac
    [ "$c" = 200 ] && { bad "the app is back in the store, but its button on our website is still hidden: $U"; OPEN+=("show the store button again in public/index.html and public/app.html"); }
    continue
  fi
  [ "$c" = 200 ] || { bad "the store link on our website does not open (answer $c): $U"; OPEN+=("the app is not in that store: check its availability in App Store Connect / Play Console, or take the button off the site until it is"); }
done

# report
NOW=$(date '+%Y-%m-%d %H:%M')
if [ ${#PROBLEMS[@]} -eq 0 ]; then
  echo "HEALTH ok $NOW${NOTES[*]:+ — notes: ${NOTES[*]}}"
  [ "${HEALTH_FORCE_MAIL:-}" = 1 ] || exit 0
  SUBJECT="Ichiban morgonkoll $NOW: allt fungerar"
elif [ ${#OPEN[@]} -eq 0 ]; then
  SUBJECT="Ichiban morgonkoll $NOW: fel hittat och åtgärdat"
else
  SUBJECT="Ichiban morgonkoll $NOW: KRÄVER ÅTGÄRD"
fi
BODY="Morning check $NOW (server time)"$'\n'
[ ${#PROBLEMS[@]} -gt 0 ] && BODY+=$'\nFound:\n'"$(printf ' - %s\n' "${PROBLEMS[@]}")"$'\n'
[ ${#FIXED[@]} -gt 0 ] && BODY+=$'\nRepaired automatically:\n'"$(printf ' - %s\n' "${FIXED[@]}")"$'\n'
[ ${#OPEN[@]} -gt 0 ] && BODY+=$'\nNOT repaired, needs a person:\n'"$(printf ' - %s\n' "${OPEN[@]}")"$'\n'
[ ${#NOTES[@]} -gt 0 ] && BODY+=$'\nNotes:\n'"$(printf ' - %s\n' "${NOTES[@]}")"$'\n'
[ ${#PROBLEMS[@]} -eq 0 ] && BODY+=$'\nSettings, services, site (inside and outside), menu, card payment, Stripe key, disk, data files, what the apps call on both server names, and the store links: all fine.\n'
echo "HEALTH $SUBJECT"; echo "$BODY"
TO=$(val NOTIFY_EMAIL); FROM=$(val MAIL_FROM); RK=$(val RESEND_API_KEY)
if [ -n "$TO" ] && [ -n "$RK" ]; then
  python3 - "$TO" "${FROM:-Ichiban Sushi <info@ichiban.biz>}" "$SUBJECT" "$BODY" <<'P' | curl -s -m 20 -o /dev/null -w 'HEALTH mail: %{http_code}\n' https://api.resend.com/emails -H "Authorization: Bearer $RK" -H 'Content-Type: application/json' -H 'User-Agent: ichiban-healthcheck/1' --data-binary @-
import sys,json
print(json.dumps({'from':sys.argv[2],'to':[sys.argv[1]],'subject':sys.argv[3],'text':sys.argv[4]}))
P
else
  echo "HEALTH mail not sent: NOTIFY_EMAIL or RESEND_API_KEY missing"
fi
[ ${#OPEN[@]} -eq 0 ]
