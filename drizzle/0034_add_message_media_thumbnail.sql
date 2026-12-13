-- Task 162 (CEO 2026-12-13): chat bubbles render a compressed WebP
-- thumbnail (longest side 640px, high compression) instead of the
-- original image; the original loads only when the preview opens
-- (and for download/copy). New sends store the thumbnail beside the
-- original; existing rows start null and the client lazily backfills
-- each one from the original bytes it already downloaded, via the
-- setMessageThumbnail action (first thumbnail wins).
ALTER TABLE messages ADD COLUMN media_thumb_blob_key TEXT;
