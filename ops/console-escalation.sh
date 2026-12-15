#!/usr/bin/env bash
# Console escalation watcher: polls the console database for pending
# assistant escalations and wakes the GM with them.
# Setup: replace <APP_DIR> below with this artifact's directory
# (the folder that contains app.db, e.g. ~/workspace/ts-spaces/<slug>).
set -euo pipefail
source "$HATCH_HOOK_RUNTIME"

DB="file:<APP_DIR>/app.db?mode=ro"
STATE_DIR="$HOME/hooks/state"
WM_FILE="$STATE_DIR/console-escalation-watermark"
mkdir -p "$STATE_DIR"

# escalations table may not exist before the assistant-identity build lands
HAS_TABLE="$(sqlite3 "$DB" "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='escalations';" 2>/dev/null || echo 0)"
if [[ "$HAS_TABLE" != "1" ]]; then
  silent "escalations table not present yet" "{}"
fi

if [[ -f "$WM_FILE" ]]; then
  WATERMARK="$(cat "$WM_FILE")"
else
  WATERMARK="$(sqlite3 "$DB" "SELECT coalesce(max(id),0) FROM escalations;")"
  if [[ "${HATCH_HOOK_DRY_RUN:-0}" != "1" ]]; then
    echo "$WATERMARK" > "$WM_FILE"
  fi
  silent "watermark seeded" "{\"watermark\": $WATERMARK}"
fi

ROWS="$(sqlite3 -batch -noheader -separator '|' "$DB" "
  SELECT id, coalesce(task_id,''), message_id, coalesce(assistant_no,''), detail
  FROM escalations
  WHERE status = 'pending' AND id > $WATERMARK
  ORDER BY id;
")"

if [[ -z "$ROWS" ]]; then
  silent "no new escalations" "{\"watermark\": $WATERMARK}"
fi

MAX_ID="$(echo "$ROWS" | tail -1 | cut -d'|' -f1)"
# Build a JSON payload with the escalation rows verbatim (detail may contain
# quotes/newlines, so let sqlite produce JSON).
PAYLOAD="$(sqlite3 -batch -noheader "$DB" "
  SELECT json_object('escalations', (
    SELECT json_group_array(json_object(
      'id', id, 'task_id', task_id, 'message_id', message_id,
      'assistant_no', assistant_no, 'detail', detail))
    FROM (SELECT * FROM escalations WHERE status='pending' AND id > $WATERMARK ORDER BY id)
  ));
")"

log "new GM escalations" "{\"max_id\": $MAX_ID}"
if [[ "${HATCH_HOOK_DRY_RUN:-0}" == "1" ]]; then
  silent "dry run: would wake for escalations" "$PAYLOAD"
fi
echo "$MAX_ID" > "$WM_FILE"
wake "Muse控制台子进程升级：需要应用外 Muse 本人处理" "$PAYLOAD"
