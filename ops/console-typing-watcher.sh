#!/usr/bin/env bash
# Console typing watcher (shell fallback for the Python watcher):
# fires the "正在输入中" presence signal within ~1-2s of a new CEO
# message in the Muse console group, so the animation reliably lands
# inside the app's 15-second display window (signal created_at vs the
# message's trigger_at). Presence only: the signal carries no speech
# and creates no message.
# Setup: replace <APP_DIR> below with this artifact's directory
# (the folder that contains app.db, e.g. ~/workspace/ts-spaces/<slug>).
set -uo pipefail

DB_RO="file:<APP_DIR>/app.db?mode=ro"
DB_RW="<APP_DIR>/app.db"
STATE_DIR="$HOME/hooks/state"
WM_FILE="$STATE_DIR/console-typing-watermark"
mkdir -p "$STATE_DIR"

# Start from the current newest CEO message: never fire for history.
if [[ ! -f "$WM_FILE" ]]; then
  sqlite3 "$DB_RO" "SELECT coalesce(max(id),0) FROM messages WHERE sender_id=1;" > "$WM_FILE" 2>/dev/null || echo 0 > "$WM_FILE"
fi

while true; do
  WM="$(cat "$WM_FILE" 2>/dev/null || echo 0)"
  ROW="$(sqlite3 -batch -noheader "$DB_RO" "
    SELECT latest.id,
           latest.created_at,
           (
             SELECT CASE WHEN count(DISTINCT members.id) = 1 THEN min(members.id) END
             FROM json_each(
               CASE WHEN json_valid(latest.mentions) THEN latest.mentions ELSE '{}' END, '\$.ids'
             ) AS mention
             JOIN members ON members.id = mention.value
             WHERE mention.type = 'integer'
               AND (CASE WHEN json_valid(latest.mentions) THEN json_type(latest.mentions, '\$.ids') END) = 'array'
               AND (CASE WHEN json_valid(latest.mentions) THEN json_extract(latest.mentions, '\$.all') END) IS NOT 1
           )
    FROM messages AS latest
    WHERE sender_id = 1 AND id > $WM
    ORDER BY latest.id DESC
    LIMIT 1;
  " 2>/dev/null || true)"
  if [[ -n "$ROW" ]]; then
    IFS='|' read -r MID CREATED_MS MEMBER_ID <<< "$ROW"
    NOW_MS="$(( $(date +%s) * 1000 ))"
    # Muse typing gate (CEO, 2026-12-15), mirroring sendMessage:
    # MEMBER_ID is empty unless the message mentions exactly one
    # member — no mention / @所有人 / multiple mentions light
    # NOTHING (dispatch handling is a hidden background service and
    # must never surface as Muse typing). Just advance the
    # watermark for those rows.
    if [[ -z "$MEMBER_ID" ]]; then
      echo "$MID" > "$WM_FILE"
    elif sqlite3 -cmd ".timeout 3000" "$DB_RW" "INSERT INTO typing_signals (member_id, trigger_at, created_at) VALUES ($MEMBER_ID, $CREATED_MS, $NOW_MS);" 2>/dev/null; then
      echo "$MID" > "$WM_FILE"
    fi
  fi
  sleep 1.5
done
