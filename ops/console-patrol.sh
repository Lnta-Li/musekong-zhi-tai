#!/usr/bin/env bash
set -euo pipefail
source "$HATCH_HOOK_RUNTIME"

DB="file:/home/hatch/workspace/ts-spaces/musekong-zhi-tai/app.db?mode=ro"
STATE_DIR="$HOME/hooks/state"
WM_FILE="$STATE_DIR/console-patrol-watermark"
LAST_FILE="$STATE_DIR/console-patrol-last-check"
TIMING_FILE="$STATE_DIR/console-patrol-timing.jsonl"
mkdir -p "$STATE_DIR"

# Effective patrol interval is CEO-adjustable in the console settings page
# (settings key: patrol_interval_secs). Default 10s, minimum 1s
# (Lnta总 set the floor to 1s on 2026-12-09; settings UI advises >= 5s).
# The hook itself polls at its base cadence; this script only runs the
# real check when the configured interval has elapsed since the last one.
INTERVAL="$(sqlite3 "$DB" "SELECT value FROM settings WHERE key = 'patrol_interval_secs';" 2>/dev/null || true)"
if ! [[ "$INTERVAL" =~ ^[0-9]+$ ]]; then INTERVAL=10; fi
if [[ "$INTERVAL" -lt 1 ]]; then INTERVAL=1; fi

NOW="$(date +%s)"
LAST=0
if [[ -f "$LAST_FILE" ]]; then LAST="$(cat "$LAST_FILE")"; fi
if [[ "$((NOW - LAST))" -lt "$INTERVAL" ]]; then
  silent "patrol not due yet" "{\"interval_secs\": $INTERVAL}"
fi
if [[ "${HATCH_HOOK_DRY_RUN:-0}" != "1" ]]; then
  echo "$NOW" > "$LAST_FILE"
fi

# Watermark: id of the newest console message already handed to the GM.
# Seeded at 46 (max message id when the patrol was created on 2026-12-09),
# so only CEO messages posted after setup trigger a wake.
if [[ -f "$WM_FILE" ]]; then
  WATERMARK="$(cat "$WM_FILE")"
else
  WATERMARK=46
  if [[ "${HATCH_HOOK_DRY_RUN:-0}" != "1" ]]; then
    echo "$WATERMARK" > "$WM_FILE"
  fi
fi

# Read the batch and its newest message from the same database snapshot.
BATCH="$(sqlite3 -batch -noheader "$DB" "
  WITH new_messages AS (
    SELECT id, created_at, mentions
    FROM messages
    WHERE sender_id = 1 AND id > $WATERMARK
  )
  SELECT latest.id,
         (SELECT count(*) FROM new_messages),
         (SELECT group_concat(id) FROM (SELECT id FROM new_messages ORDER BY id)),
         strftime('%Y-%m-%dT%H:%M:%fZ', latest.created_at / 1000.0, 'unixepoch'),
         coalesce((
           SELECT CASE WHEN count(DISTINCT members.id) = 1 THEN min(members.id) END
           FROM json_each(
             CASE WHEN json_valid(latest.mentions) THEN latest.mentions ELSE '{}' END,
             '$.ids'
           ) AS mention
           JOIN members ON members.id = mention.value
           WHERE mention.type = 'integer'
             AND (CASE WHEN json_valid(latest.mentions)
                       THEN json_type(latest.mentions, '$.ids') END) = 'array'
             AND (CASE WHEN json_valid(latest.mentions)
                       THEN json_extract(latest.mentions, '$.all') END) IS NOT 1
         ), 2)
  FROM new_messages AS latest
  ORDER BY latest.id DESC
  LIMIT 1;
")"

if [[ -z "$BATCH" ]]; then
  silent "no new CEO messages" "{\"watermark\": $WATERMARK, \"interval_secs\": $INTERVAL}"
fi

if [[ "${HATCH_HOOK_DRY_RUN:-0}" != "1" ]]; then
  PATROL_HIT_AT="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)" || PATROL_HIT_AT=''
fi

IFS='|' read -r MAX_ID COUNT IDS_CSV TRIGGER_AT MEMBER_ID <<< "$BATCH"

# Slim-chain context bundle (task 56): the wake payload used to carry only
# ids, forcing the patrol worker to read the full console state (~200KB)
# before it could even classify the message. Now the script pre-builds a
# compact context file — the new messages verbatim, the last 12 group
# messages, the member roster — and the worker reads that first, falling
# back to getstate only when the bundle is not enough.
if [[ "${HATCH_HOOK_DRY_RUN:-0}" == "1" ]]; then
  CONTEXT_FILE="$STATE_DIR/console-patrol-context.dryrun.json"
else
  CONTEXT_FILE="$STATE_DIR/console-patrol-context.json"
fi
sqlite3 -batch -noheader "$DB" "
  SELECT json_object(
    'new_messages', (
      SELECT json_group_array(json_object(
        'id', id,
        'created_at', strftime('%Y-%m-%dT%H:%M:%fZ', created_at / 1000.0, 'unixepoch'),
        'body', coalesce(body, ''),
        'mentions', CASE WHEN json_valid(mentions) THEN json(mentions) ELSE json('{}') END
      ))
      FROM (SELECT * FROM messages WHERE sender_id = 1 AND id > $WATERMARK ORDER BY id)
    ),
    'recent_context', (
      SELECT json_group_array(json_object(
        'id', id,
        'created_at', created_at,
        'sender_id', sender_id,
        'sender_name', sender_name,
        'body', body,
        'task_id', task_id
      ))
      FROM (
        SELECT m.id AS id,
               strftime('%Y-%m-%dT%H:%M:%fZ', m.created_at / 1000.0, 'unixepoch') AS created_at,
               m.sender_id AS sender_id,
               coalesce(mb.name, '') AS sender_name,
               substr(coalesce(m.body, ''), 1, 800) AS body,
               m.task_id AS task_id
        FROM (SELECT * FROM messages WHERE id <= $MAX_ID ORDER BY id DESC LIMIT 12) AS m
        JOIN members AS mb ON mb.id = m.sender_id
        ORDER BY m.id
      )
    ),
    'members', (
      SELECT json_group_array(json_object('id', id, 'name', name, 'department', department, 'title', title))
      FROM (SELECT * FROM members ORDER BY id)
    )
  );
" > "$CONTEXT_FILE" 2>/dev/null || true

WAKE_FIELDS="\"new_message_ids\": \"$IDS_CSV\", \"count\": $COUNT, \"watermark\": $MAX_ID, \"triggerAt\": \"$TRIGGER_AT\", \"memberId\": $MEMBER_ID, \"context_file\": \"$CONTEXT_FILE\""

log "new CEO messages detected" "{\"ids\": \"$IDS_CSV\", \"count\": $COUNT}"

if [[ "${HATCH_HOOK_DRY_RUN:-0}" == "1" ]]; then
  silent "dry run: would wake for new CEO messages" "{$WAKE_FIELDS, \"would_wake_ids\": \"$IDS_CSV\"}"
fi

record_wake_timing() {
  local wake_emitted_at
  if [[ -n "$PATROL_HIT_AT" ]] &&
     wake_emitted_at="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)" &&
     printf '{"message_id":%s,"count":%s,"message_created_at":"%s","patrol_hit_at":"%s","wake_emitted_at":"%s"}\n' \
       "$MAX_ID" "$COUNT" "$TRIGGER_AT" "$PATROL_HIT_AT" "$wake_emitted_at" >> "$TIMING_FILE"; then
    return 0
  fi
  log "could not record console patrol timing" "{\"message_id\": $MAX_ID}" || true
}

echo "$MAX_ID" > "$WM_FILE"
# wake emits its result and exits. Record only after a successful emission.
trap 'if [[ $? -eq 0 ]]; then record_wake_timing; fi' EXIT
wake "CEO posted new message(s) in Muse console group" "{$WAKE_FIELDS}"
