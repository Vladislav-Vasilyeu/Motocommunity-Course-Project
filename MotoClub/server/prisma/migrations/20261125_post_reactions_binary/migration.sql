-- Preserve existing positive reactions when switching to likes and dislikes.
UPDATE "PostReaction"
SET "kind" = 'LIKE'
WHERE "kind" IN ('LOVE', 'FIRE');
