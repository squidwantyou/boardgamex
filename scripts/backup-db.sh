#!/usr/bin/env bash
# 每日备份 BGX 的 SQLite 数据库（在线热备，不锁库），保留 3 天（2026-12-19 主人决定，原 14 天）。
# 由 /etc/cron.d/bgx-backup 以 root 身份每天 04:30 调用；也可手动 sudo 运行。
set -euo pipefail

DB="${DB_PATH:-/var/lib/bgx/bgx.db}"
DIR="${BACKUP_DIR:-/var/backups/bgx}"
KEEP_DAYS="${KEEP_DAYS:-3}"
STAMP="$(date +%Y%m%d)"
OUT="$DIR/bgx-$STAMP.db"
TMP="$OUT.tmp"

[ -r "$DB" ] || { echo "ERROR: cannot read $DB" >&2; exit 1; }

mkdir -p "$DIR"
chmod 750 "$DIR"

rm -f "$TMP"
sqlite3 "$DB" ".backup '$TMP'"
sqlite3 "$TMP" 'pragma integrity_check;' | grep -qx 'ok' || {
  echo "ERROR: integrity check failed for $TMP" >&2
  rm -f "$TMP"
  exit 1
}
chmod 640 "$TMP"
chown root:bgx "$TMP" 2>/dev/null || true
mv -f "$TMP" "$OUT"

# 保留最近 KEEP_DAYS 天：-mtime +((KEEP_DAYS-1)) 使“含今天共 3 份”
find "$DIR" -maxdepth 1 -name 'bgx-*.db' -type f -mtime "+$((KEEP_DAYS - 1))" -delete

echo "$(date '+%F %T') backup ok: $OUT ($(du -h "$OUT" | cut -f1)), kept $(find "$DIR" -maxdepth 1 -name 'bgx-*.db' | wc -l) files"
