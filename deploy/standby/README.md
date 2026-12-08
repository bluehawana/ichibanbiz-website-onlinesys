# Standby on Oracle Stockholm (set up 2026-12-08)

Prepaid-Host Frankfurt (204.11.1.37) is the main server. Oracle Stockholm (79.76.63.242, ARM, Node 24.19) holds a
stopped copy in `/opt/ichiban` and watches Prepaid.

- `ichiban-standby` — on Prepaid, `/usr/local/sbin/`. The only thing Oracle's key may run there (forced command in
  root's `authorized_keys`, limited to Oracle's address): health, restart, stop, start, version, pull, pull-data,
  dropins, push-data. No shell.
- `standby-sync.sh` + timer — on Oracle, every minute: data from Prepaid; code and service settings when the version
  changes. Skipped while the standby serves.
- `standby-watchdog.sh` + timer — on Oracle, every 30 s. Service on Prepaid unhealthy twice running: restart it
  (drill 2026-12-08: stopped at 02:57:33, back with health 200 about 55 s later). Log: `/var/log/ichiban-standby.log`.
- `/etc/default/ichiban-standby` — `FAILOVER=0` today: restart only. With `FAILOVER=1`, when Prepaid is unreachable
  both by SSH and from outside 4 times running (2 min), the standby starts here; when Prepaid answers again the
  standby stops, its data goes back (`push-data`, the old data is kept beside it), Prepaid starts.

**Not done:** nothing sends visitors to Oracle yet. That needs Cloudflare Load Balancing (paid, not bought) or a
second connector of the tunnel on Oracle, and then `FAILOVER=1` and a failover drill. Never run the standby service
by hand while Prepaid is up: both would send e-mails and talk to Stripe.
