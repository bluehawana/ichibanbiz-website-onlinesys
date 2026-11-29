#!/bin/bash
# Nightly offsite backup: everything the owner has created (orders, customers, bookings, settings, menu changes,
# uploaded photos = the data directory) goes to the private Cloudflare bucket behind deploy/cloudflare-backup.
# The code itself is in git and is not part of the archive; neither is .env (payment keys stay off the backup).
#
#   BACKUP_URL, BACKUP_TOKEN   from ~/.ichiban-backup.env (or the environment)
#   DATA_PARENT (default /opt/ichiban), NAME (default ichiban)
#
# Kept: 35 daily archives, plus the archive of every 1st of the month for 13 months.
set -euo pipefail
[ -f "$HOME/.ichiban-backup.env" ] && . "$HOME/.ichiban-backup.env"
: "${BACKUP_URL:?BACKUP_URL is not set}" "${BACKUP_TOKEN:?BACKUP_TOKEN is not set}"
DATA_PARENT="${DATA_PARENT:-/opt/ichiban}"; NAME="${NAME:-ichiban}"
TODAY=$(date +%F)
TMP=$(mktemp); trap 'rm -f "$TMP"' EXIT
api() { curl -fsS --retry 3 --max-time 300 -H "Authorization: Bearer $BACKUP_TOKEN" "$@"; }

sudo -n tar czf - -C "$DATA_PARENT" data > "$TMP"
tar tzf "$TMP" > /dev/null                       # an archive that cannot be read back is not a backup
SIZE=$(wc -c < "$TMP" | tr -d ' ')
api -X PUT --data-binary @"$TMP" -H 'Content-Type: application/gzip' "$BACKUP_URL/b/daily/$NAME-data-$TODAY.tar.gz" > /dev/null
[ "$(date +%d)" = "01" ] && api -X PUT --data-binary @"$TMP" -H 'Content-Type: application/gzip' "$BACKUP_URL/b/monthly/$NAME-data-$TODAY.tar.gz" > /dev/null

# check what the bucket now holds, then thin out old archives
STORED=$(api "$BACKUP_URL/list?prefix=daily/$NAME-data-$TODAY" | python3 -c 'import sys,json; o=json.load(sys.stdin)["objects"]; print(o[0]["size"] if o else 0)')
[ "$STORED" = "$SIZE" ] || { echo "backup $TODAY: uploaded $SIZE bytes but the bucket holds $STORED" >&2; exit 1; }
api "$BACKUP_URL/list?prefix=" | python3 -c '
import sys, json, datetime
today = datetime.date.today()
for o in json.load(sys.stdin)["objects"]:
    k = o["key"]
    try: d = datetime.date.fromisoformat(k[-17:-7])
    except ValueError: continue
    keep = 35 if k.startswith("daily/") else 400 if k.startswith("monthly/") else None
    if keep and (today - d).days > keep: print(k)
' | while read -r OLD; do api -X DELETE "$BACKUP_URL/b/$OLD" > /dev/null; done
echo "backup $TODAY ok: $SIZE bytes"
