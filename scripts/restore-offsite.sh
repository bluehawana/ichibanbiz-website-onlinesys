#!/bin/bash
# Get a backup back from the Cloudflare bucket.
#   scripts/restore-offsite.sh                 list what is stored
#   scripts/restore-offsite.sh <key> [dir]     download <key> and unpack it into [dir] (default ./restored)
# Nothing live is touched: copy the unpacked data/ into place yourself (stop the service first), e.g.
#   sudo systemctl stop ichiban && sudo rsync -a --delete restored/data/ /opt/ichiban/data/ && sudo chown -R ichiban: /opt/ichiban/data && sudo systemctl start ichiban
set -euo pipefail
[ -f "$HOME/.ichiban-backup.env" ] && . "$HOME/.ichiban-backup.env"
: "${BACKUP_URL:?BACKUP_URL is not set}" "${BACKUP_TOKEN:?BACKUP_TOKEN is not set}"
api() { curl -fsS --retry 3 --max-time 300 -H "Authorization: Bearer $BACKUP_TOKEN" "$@"; }
if [ $# -eq 0 ]; then
  api "$BACKUP_URL/list" | python3 -c 'import sys,json
for o in sorted(json.load(sys.stdin)["objects"], key=lambda o: o["key"]): print("%10d  %s  %s" % (o["size"], o["uploaded"][:16], o["key"]))'
  exit 0
fi
DIR="${2:-restored}"; mkdir -p "$DIR"
api "$BACKUP_URL/b/$1" | tar xzf - -C "$DIR"
echo "unpacked $1 into $DIR/"
