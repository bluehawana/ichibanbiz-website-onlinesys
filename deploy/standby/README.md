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

- `cloudflared-standby.yml` + `.service` — on Oracle (`/etc/cloudflared/standby.yml`): a second connector of the
  same Cloudflare tunnel as Prepaid, our own load balancer, no paid add-on. It runs only during a failover. When
  Prepaid is dead its connector is gone, so Cloudflare sends every request to Oracle: demo.bluehawana.com,
  www.ichiban.biz and ichiban.biz go to Node here; the tunnel's other names (grab, jobs, cdn-eu) answer 503.
  Never enable or start it by hand while Prepaid is up: Cloudflare would split visitors between the two servers.

**Drilled 2026-12-08, `FAILOVER=1` since then.** Prepaid played dead (connector and app stopped, SSH from Oracle
blocked) from 03:03:35 Swedish time. Site down (Cloudflare 530) for about 2 min 10 s; Oracle serving from 03:05:54.
Prepaid back at 03:08:35; the first hand-backs were refused (`push-data` unpacked one folder too deep: fixed), Oracle
kept serving meanwhile; hand-back done 03:15:21 with a file written on Oracle during the outage present on Prepaid.
Not repeated after the fix: the fixed hand-back ran once, for real, at the end of this drill.

Known gap: when Prepaid comes back, both servers can answer for up to 30 s until the watchdog hands over; an order
taken by Prepaid in that window is replaced by Oracle's data (the replaced data stays in
`/opt/ichiban/data.before-failback-*` on Prepaid). During a failover grab, jobs and cdn-eu are down (they live only
on Prepaid). Never run the standby service or connector by hand while Prepaid is up.
