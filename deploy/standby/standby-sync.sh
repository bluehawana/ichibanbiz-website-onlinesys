#!/bin/bash
# Oracle standby: keep a fresh copy of Prepaid's Ichiban (data every minute, code when the version changes).
# Does nothing while the standby itself is serving (its data is then the newest).
set -euo pipefail
S="ssh -i /root/.ssh/ichiban_standby -o BatchMode=yes -o ConnectTimeout=8 root@204.11.1.37"
systemctl is-active -q ichiban && exit 0
[ -e /var/lib/ichiban-standby/failed-over ] && exit 0        # after a failover, never overwrite until failback is done
mkdir -p /var/lib/ichiban-standby
v=$($S version) || exit 0                                     # Prepaid unreachable: keep what we have
if [ "$v" != "$(cat /var/lib/ichiban-standby/version 2>/dev/null)" ]; then
  # the settings folder is replaced, not added to: a file removed on Prepaid must go here too (a left-over
  # demo-baseurl.conf made the standby answer as demo.bluehawana.com, found 2026-12-20)
  d=$(mktemp -d)
  if $S pull | tar -xz -C /opt && $S dropins | tar -xz -C "$d" && [ -s "$d/ichiban.service" ]; then
    rm -rf /etc/systemd/system/ichiban.service.d; cp -a "$d"/. /etc/systemd/system/; systemctl daemon-reload; echo "$v" > /var/lib/ichiban-standby/version
  fi
  rm -rf "$d"
else
  tmp=$(mktemp -d /opt/ichiban/.data.XXXX); $S pull-data | tar -xz -C "$tmp"
  [ -s "$tmp/data/orders.json" ] || { rm -rf "$tmp"; exit 1; }
  rm -rf /opt/ichiban/data.old; mv /opt/ichiban/data /opt/ichiban/data.old; mv "$tmp/data" /opt/ichiban/data; rm -rf "$tmp" /opt/ichiban/data.old
fi
chown -R ichiban:ichiban /opt/ichiban/data; chown root:ichiban /opt/ichiban/.env; chmod 640 /opt/ichiban/.env
date +%s > /var/lib/ichiban-standby/last-sync
