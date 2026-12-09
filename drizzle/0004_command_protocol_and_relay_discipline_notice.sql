-- Seed content removed (2026-12-09, CEO directive): this migration
-- originally inserted a system notice announcing the relay discipline.
-- That message lives in the production database, which this file no
-- longer touches; a fresh install starts with no messages. The
-- migration slot itself is kept so the applied-migration sequence is
-- unchanged.
SELECT 1;
