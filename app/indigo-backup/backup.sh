#!/usr/bin/env bash
# Dumps Indigo's MySQL database, encrypts it, and uploads it with rclone.
# Exits non-zero on any problem so that Railway shows the run as failed.
set -euo pipefail
umask 077

: "${MYSQLHOST:?}" "${MYSQLUSER:?}" "${MYSQLPASSWORD:?}" "${MYSQLDATABASE:?}"
: "${AGE_RECIPIENT:?public key that backups are encrypted to}"
: "${BACKUP_REMOTE:?rclone destination, for example backup:folder}"
MYSQLPORT="${MYSQLPORT:-3306}"
KEEP_DAYS="${KEEP_DAYS:-90}"
[[ "$KEEP_DAYS" =~ ^[1-9][0-9]*$ ]] || { echo "KEEP_DAYS must be a whole number above 0" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
name="indigo-$(date -u +%Y-%m-%dT%H%M%SZ).sql.gz.age"

MYSQL_PWD="$MYSQLPASSWORD" mysqldump \
  --host="$MYSQLHOST" --port="$MYSQLPORT" --user="$MYSQLUSER" --protocol=TCP \
  --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF \
  "$MYSQLDATABASE" | gzip > "$work/dump.sql.gz"

# A dump that was cut short lacks the closing line; an empty database has no User table.
gzip -dc "$work/dump.sql.gz" | tail -n 1 | grep -q '^-- Dump completed' \
  || { echo "The dump is incomplete" >&2; exit 1; }
gzip -dc "$work/dump.sql.gz" | grep -c '^CREATE TABLE `User`' >/dev/null \
  || { echo "The dump has no User table" >&2; exit 1; }

age --encrypt --recipient "$AGE_RECIPIENT" --output "$work/$name" "$work/dump.sql.gz"
size="$(stat -c %s "$work/$name")"
rclone copyto "$work/$name" "$BACKUP_REMOTE/$name"

stored="$(rclone lsf --format s "$BACKUP_REMOTE/$name")"
[[ "$stored" == "$size" ]] || { echo "Uploaded size does not match" >&2; exit 1; }
echo "Uploaded $name ($size bytes)"

# Only reached after a verified upload, so old copies stay if backups stop working.
rclone delete --min-age "${KEEP_DAYS}d" --include 'indigo-*.sql.gz.age' "$BACKUP_REMOTE"
