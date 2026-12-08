#!/bin/bash
# Oracle standby watchdog, every 30 s. Prepaid sick -> restart its service. Still down (and FAILOVER=1) -> serve from
# here; Prepaid back -> hand the data back, start Prepaid, stop here. State in /var/lib/ichiban-standby.
# FAILOVER=0 (default) = restart only: safe while no load balancer sends traffic here.
set -uo pipefail
. /etc/default/ichiban-standby 2>/dev/null || true
FAILOVER=${FAILOVER:-0}; PUBLIC_URL=${PUBLIC_URL:-https://demo.bluehawana.com/api/config}
D=/var/lib/ichiban-standby; mkdir -p $D
S="ssh -i /root/.ssh/ichiban_standby -o BatchMode=yes -o ConnectTimeout=8 root@204.11.1.37"
log() { echo "$(date '+%F %T') $*" >> /var/log/ichiban-standby.log; }
inner=$($S health 2>/dev/null || echo ssh-fail)
outer=$(curl -s -o /dev/null -m 8 -w '%{http_code}' "$PUBLIC_URL" || echo 000)
fails=$(cat $D/fails 2>/dev/null || echo 0)

if [ -e $D/failed-over ]; then                       # we are serving: is Prepaid reachable again?
  [ "$inner" = ssh-fail ] && exit 0
  log "prepaid reachable again (health $inner): failing back"
  # order matters: Prepaid's app off first (its connector then answers 502 for a few seconds), then ours
  $S stop >/dev/null 2>&1; systemctl stop cloudflared-standby; systemctl stop ichiban
  if tar -C /opt/ichiban -cz data | $S push-data >> /var/log/ichiban-standby.log 2>&1; then
    h=$($S start); log "prepaid started, health $h"; [ "$h" = 200 ] && rm -f $D/failed-over && echo 0 > $D/fails
  else log "push-data FAILED: staying on standby"; systemctl start ichiban cloudflared-standby; fi
  exit 0
fi
if [ "$inner" = 200 ] && [ "$outer" = 200 ]; then echo 0 > $D/fails; exit 0; fi
fails=$((fails + 1)); echo $fails > $D/fails; log "prepaid unhealthy #$fails (inside $inner, outside $outer)"
if [ "$inner" != ssh-fail ] && [ "$inner" != 200 ] && [ $fails -ge 2 ]; then log "restart on prepaid -> $($S restart 2>&1 | tail -1)"; fi
# fail over only when Prepaid is unreachable both ways 4 times running (2 min), never on a half-failure
if [ "$FAILOVER" = 1 ] && [ $fails -ge 4 ] && [ "$inner" = ssh-fail ] && [ "$outer" != 200 ]; then
  log "FAILOVER: starting the standby here"; touch $D/failed-over; systemctl start ichiban; sleep 3; systemctl start cloudflared-standby
fi
