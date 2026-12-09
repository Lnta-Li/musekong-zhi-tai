CREATE TABLE messages_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER REFERENCES members(id),
  kind TEXT NOT NULL DEFAULT 'chat',
  body TEXT NOT NULL,
  task_id INTEGER REFERENCES tasks(id),
  media_kind TEXT,
  media_blob_key TEXT,
  media_name TEXT NOT NULL DEFAULT '',
  media_mime TEXT NOT NULL DEFAULT '',
  reply_to_id INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
WITH expanded AS (
  SELECT id AS orig_id, 0 AS part,
    sender_id, kind,
    CASE WHEN kind = 'assignment' THEN ''
         WHEN media_kind IS NOT NULL THEN ''
         ELSE body END AS body,
    task_id, media_kind, media_blob_key, media_name, media_mime,
    reply_to_id, created_at
  FROM messages
  UNION ALL
  SELECT id, 1,
    sender_id,
    CASE WHEN kind = 'assignment' THEN 'chat' ELSE kind END,
    body,
    task_id, NULL, NULL, '', '',
    NULL, created_at
  FROM messages
  WHERE body <> '' AND (kind = 'assignment' OR media_kind IS NOT NULL)
),
numbered AS (
  SELECT e.*, ROW_NUMBER() OVER (ORDER BY e.orig_id, e.part) AS new_id
  FROM expanded e
)
INSERT INTO messages_new (id, sender_id, kind, body, task_id, media_kind, media_blob_key, media_name, media_mime, reply_to_id, created_at)
SELECT n.new_id, n.sender_id, n.kind, n.body, n.task_id, n.media_kind, n.media_blob_key, n.media_name, n.media_mime,
  (SELECT m.new_id FROM numbered m WHERE m.orig_id = n.reply_to_id AND m.part = 0),
  n.created_at
FROM numbered n;
--> statement-breakpoint
DROP TABLE messages;
--> statement-breakpoint
ALTER TABLE messages_new RENAME TO messages;
--> statement-breakpoint
UPDATE sqlite_sequence SET seq = (SELECT COALESCE(MAX(id), 0) FROM messages) WHERE name = 'messages';
