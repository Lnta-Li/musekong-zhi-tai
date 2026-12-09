-- Seed content removed (2026-12-09, CEO directive): this migration
-- originally inserted the MiniMax member, the Fal/MiniMax seed quota
-- rows, the 《往事》 HappyWan trial task, and its backfilled messages.
-- Those rows live in the production database, which this file no longer
-- touches; a fresh install now starts with empty tables. The migration
-- slot itself is kept so the applied-migration sequence is unchanged.
SELECT 1;
