-- Bogus 「特助无响应」 cleanup (2026-12-14): the unresponsive-assistant
-- guard judged a batched send's rows with a ±5s sibling heuristic, so
-- when a batch's chunks landed more than 5s apart, media rows that
-- were NOT the batch's dispatch anchor (the batch's text row, else
-- its first row) collected a program-written no_response verdict even
-- though the spawned assistant had reported fully against the anchor.
-- Those verdicts are false by construction — a non-anchor batch row
-- can never carry stage events — so delete exactly those: no_response
-- events on a batch row that has a text-row sibling (it is not the
-- anchor), or on a non-first row of a text-less batch. Genuine
-- verdicts (on the anchor itself, and on all non-batch messages) are
-- untouched. The guard itself is fixed in actions.ts to resolve the
-- anchor by batch_key, so no new rows of this shape are written.
DELETE FROM stage_events
WHERE stage = 'no_response'
  AND message_id IN (
    SELECT m.id FROM messages m
    WHERE m.batch_key IS NOT NULL
      AND (
        (trim(m.body) = '' AND EXISTS (SELECT 1 FROM messages t WHERE t.batch_key = m.batch_key AND trim(t.body) <> ''))
        OR
        (NOT EXISTS (SELECT 1 FROM messages t WHERE t.batch_key = m.batch_key AND trim(t.body) <> '')
         AND m.id > (SELECT min(id) FROM messages WHERE batch_key = m.batch_key))
      )
  );
