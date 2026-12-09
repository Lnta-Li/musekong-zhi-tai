-- Seed content removed (2026-12-09, CEO directive): this migration
-- originally rewrote the seeded `commands` settings row with the fixed
-- command tokens. The production database already carries the fixed
-- value and is untouched; a fresh install has no settings row to fix
-- (the server falls back to its built-in defaults). The migration slot
-- itself is kept so the applied-migration sequence is unchanged.
SELECT 1;
