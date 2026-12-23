#!/bin/sh
# Weekly copies of the newest Memgraph snapshot in R2. Runs in the rclone image, see README.md.
#
#   backup.sh run              keep running, make sure this week has a backup (checked every hour)
#   backup.sh once             the same check, a single time
#   backup.sh list             show the stored backups
#   backup.sh restore <week>   replace the database with a backup, for example 2026-W52
set -eu

: "${BACKUP_BUCKET:?is not set}"
DATA_DIR="${DATA_DIR:-/memgraph/memgraph/in-memory}"
KEEP_WEEKS="${KEEP_WEEKS:-26}"
CHECK_INTERVAL_SEC="${CHECK_INTERVAL_SEC:-3600}"
SETTLE_SEC="${SETTLE_SEC:-10}"
HEALTH_FILE=/tmp/last-success
REMOTE="r2:${BACKUP_BUCKET}/weekly"

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }
fail() { log "ERROR: $*" >&2; exit 1; }

# Prints the stored weeks, oldest first. rclone exits with 3 when nothing is stored yet.
weeks() {
	code=0
	found=$(rclone lsf --dirs-only "$REMOTE") || code=$?
	[ "$code" -eq 0 ] || [ "$code" -eq 3 ] || return "$code"
	echo "$found" | sed 's:/$::' | grep -E '^[0-9]{4}-W[0-9]{2}$' | sort || true
}

backup() {
	week=$(date -u +%G-W%V)
	stored=$(weeks) || fail "cannot list the backups in R2"
	if echo "$stored" | grep -qx "$week"; then
		touch "$HEALTH_FILE"
		return 0
	fi

	# Memgraph starts the names with a timestamp, so the last one is the newest.
	snapshot=$(find "$DATA_DIR/snapshots" -maxdepth 1 -type f | sort | tail -n 1)
	[ -n "$snapshot" ] || fail "there is no snapshot in $DATA_DIR/snapshots yet"

	# Leave a snapshot alone while Memgraph is still writing it.
	size=$(stat -c %s "$snapshot")
	sleep "$SETTLE_SEC"
	[ "$size" -gt 0 ] && [ "$size" = "$(stat -c %s "$snapshot")" ] || fail "$snapshot is still being written"

	# The name is kept, and rclone checks the uploaded copy.
	rclone copyto "$snapshot" "$REMOTE/$week/$(basename "$snapshot")" || fail "the upload failed"
	log "stored $(basename "$snapshot") ($size bytes) as $week"
	touch "$HEALTH_FILE"

	# Old weeks are only removed after a successful upload.
	weeks | head -n "-$KEEP_WEEKS" | while read -r old; do
		rclone delete "$REMOTE/$old" && log "removed $old"
	done
}

restore() {
	week="$1"
	echo "$week" | grep -qE '^[0-9]{4}-W[0-9]{2}$' || fail "give a week from the list, for example 2026-W52"
	if nc -z -w 2 memgraph 7687 2>/dev/null; then
		fail "Memgraph is running, stop it first"
	fi

	# Download everything before touching the current data.
	new="$DATA_DIR.restoring"
	rm -rf "$new"
	mkdir -p "$new/snapshots"
	rclone copy "$REMOTE/$week" "$new/snapshots" || fail "the download failed, nothing was changed"
	[ -n "$(find "$new/snapshots" -type f)" ] || fail "$week is empty, nothing was changed"

	if [ -e "$DATA_DIR" ]; then
		old="$DATA_DIR.before-restore-$(date -u +%Y%m%d%H%M%S)"
		mv "$DATA_DIR" "$old"
		log "the previous data is in $old"
	fi
	mv "$new" "$DATA_DIR"
	log "restored $week, start Memgraph now"
}

case "${1:-run}" in
run)
	while true; do
		# In its own process, so a failure is retried instead of ending the loop.
		sh "$0" once || true
		sleep "$CHECK_INTERVAL_SEC"
	done
	;;
once) backup ;;
list) weeks ;;
restore) restore "${2:-}" ;;
*) fail "unknown command: $1" ;;
esac
