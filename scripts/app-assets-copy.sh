#!/bin/bash
# Copy of what the phone apps and the website need to show the menu: menu, public settings and dish photos.
# Two places (owner, 20 Dec 2026): this Mac (~/Backups/ichiban-app-assets) and a Cloudflare key-value store
# ("ichiban-app-assets"). Public things only — no orders, no guests. Nothing is ever deleted in the copies.
# Run by hand, or daily by the LaunchAgent biz.ichiban.app-assets-copy (see deploy/mac/).
#   scripts/app-assets-copy.sh          copy what changed
#   scripts/app-assets-copy.sh --all    send every file to Cloudflare again
set -u
DEST="${ICHIBAN_ASSETS_DIR:-$HOME/Backups/ichiban-app-assets}"
SITE=https://www.ichiban.biz
KV=cd35dc5f2c58436a973246679394a3f6
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
mkdir -p "$DEST/menu-photos" "$DEST/uploads" "$DEST/menu-history"
log() { echo "$(date '+%F %T') $*"; }
changed=$(mktemp); trap 'rm -f "$changed"' EXIT

# 1. menu and public settings: kept only when they are whole (a broken answer never replaces a good copy)
for what in menu config; do
  tmp=$(mktemp)
  if curl -fsS -m 30 "$SITE/api/$what" -o "$tmp" && python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); sys.exit(0 if (sys.argv[2]!="menu" or len(d["categories"])>0) else 1)' "$tmp" "$what" 2>/dev/null; then
    if ! cmp -s "$tmp" "$DEST/$what.json"; then
      cp "$tmp" "$DEST/$what.json"; echo "$what.json" >> "$changed"
      [ "$what" = menu ] && cp "$tmp" "$DEST/menu-history/menu-$(date +%F).json"
    fi
  else log "could not fetch /api/$what — kept the old copy"; fi
  rm -f "$tmp"
done

# 2. photos from the server (only new or changed ones travel)
rsync -az --itemize-changes -e 'ssh -o BatchMode=yes -o ConnectTimeout=20' prepaid:/opt/ichiban/public/assets/img/menu/ "$DEST/menu-photos/" 2>/dev/null | awk '$1 ~ /^>f/ {print "menu-photos/" $2}' >> "$changed" || log "photos: server not reachable"
rsync -az --itemize-changes -e 'ssh -o BatchMode=yes -o ConnectTimeout=20' prepaid:/opt/ichiban/data/uploads/ "$DEST/uploads/" 2>/dev/null | awk '$1 ~ /^>f/ {print "uploads/" $2}' >> "$changed" || log "uploads: server not reachable"

# 3. the same files to Cloudflare
[ "${1:-}" = "--all" ] && (cd "$DEST" && find menu.json config.json menu-photos uploads -type f ! -name '.*') > "$changed"
n=0; bad=0
if command -v wrangler >/dev/null; then
  while IFS= read -r f; do
    [ -f "$DEST/$f" ] || continue
    if wrangler kv key put --namespace-id "$KV" --remote "$f" --path "$DEST/$f" >/dev/null 2>&1; then n=$((n+1)); else bad=$((bad+1)); fi
  done < "$changed"
  [ "$n" -gt 0 ] && wrangler kv key put --namespace-id "$KV" --remote LAST_COPY "$(date -u +%FT%TZ)" >/dev/null 2>&1
else log "wrangler not found — Cloudflare copy skipped"; fi
date > "$DEST/LAST_COPY.txt"
log "done: $(wc -l < "$changed" | tr -d ' ') changed, $n sent to Cloudflare, $bad failed"
[ "$bad" -eq 0 ]
