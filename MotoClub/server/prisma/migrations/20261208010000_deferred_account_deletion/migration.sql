ALTER TABLE "User" ADD COLUMN "deletionRequestedAt" TIMESTAMP(3), ADD COLUMN "deletionScheduledAt" TIMESTAMP(3);
CREATE INDEX "User_deletionScheduledAt_idx" ON "User"("deletionScheduledAt");
CREATE TABLE "AccountDeletionFile" ("storageName" TEXT NOT NULL PRIMARY KEY, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
ALTER TABLE "Community" DROP CONSTRAINT "Community_ownerId_fkey";
ALTER TABLE "Community" ADD CONSTRAINT "Community_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GroupConversation" DROP CONSTRAINT "GroupConversation_ownerId_fkey";
ALTER TABLE "GroupConversation" ADD CONSTRAINT "GroupConversation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Serialize ownership assignment against deletion requests. A previously started
-- transfer must not give shared data to an account after its sessions are revoked.
CREATE FUNCTION "reject_pending_deletion_owner"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE scheduled TIMESTAMP(3);
BEGIN
  SELECT "deletionScheduledAt" INTO scheduled FROM "User" WHERE id = NEW."ownerId" FOR UPDATE;
  IF scheduled IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot assign ownership to an account pending deletion' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Community_active_owner" BEFORE INSERT OR UPDATE OF "ownerId" ON "Community" FOR EACH ROW EXECUTE FUNCTION "reject_pending_deletion_owner"();
CREATE TRIGGER "GroupConversation_active_owner" BEFORE INSERT OR UPDATE OF "ownerId" ON "GroupConversation" FOR EACH ROW EXECUTE FUNCTION "reject_pending_deletion_owner"();
