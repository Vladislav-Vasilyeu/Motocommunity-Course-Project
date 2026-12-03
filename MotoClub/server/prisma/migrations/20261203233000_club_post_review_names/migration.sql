ALTER TABLE "Post" ADD COLUMN "moderationStatus" TEXT NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "moderationNote" TEXT NOT NULL DEFAULT '', ADD COLUMN "moderatedAt" TIMESTAMP(3);
ALTER TABLE "Post" ADD CONSTRAINT "Post_moderationStatus_check" CHECK ("moderationStatus" IN ('APPROVED','PENDING','REJECTED'));
CREATE INDEX "Post_communityId_moderationStatus_createdAt_idx" ON "Post"("communityId", "moderationStatus", "createdAt");
ALTER TABLE "Community" ADD COLUMN "normalizedName" TEXT;
CREATE FUNCTION motoclub_club_name_key(value TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE STRICT AS $$
  SELECT lower(btrim(regexp_replace(value, '[[:space:]  ]+', ' ', 'g')));
$$;
-- Keep historical duplicate names and their content. New names cannot duplicate any of them.
WITH ranked AS (
  SELECT id, motoclub_club_name_key(name) AS key, row_number() OVER (PARTITION BY motoclub_club_name_key(name) ORDER BY "createdAt", id) AS position
  FROM "Community"
)
UPDATE "Community" c SET "normalizedName" = CASE WHEN r.position = 1 THEN r.key ELSE r.key || chr(1) || c.id END FROM ranked r WHERE c.id = r.id;
CREATE UNIQUE INDEX "Community_normalizedName_key" ON "Community"("normalizedName");
CREATE FUNCTION motoclub_validate_club_name() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE key TEXT := motoclub_club_name_key(NEW.name);
BEGIN
  IF TG_OP = 'UPDATE' AND motoclub_club_name_key(OLD.name) = key THEN
    NEW."normalizedName" := OLD."normalizedName";
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('community-name:' || key));
  IF EXISTS (SELECT 1 FROM "Community" c WHERE c.id <> NEW.id AND motoclub_club_name_key(c.name) = key) THEN
    RAISE unique_violation USING MESSAGE = 'Club name already exists', CONSTRAINT = 'Community_normalizedName_key';
  END IF;
  NEW."normalizedName" := key;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Community_validate_name" BEFORE INSERT OR UPDATE OF name ON "Community" FOR EACH ROW EXECUTE FUNCTION motoclub_validate_club_name();
