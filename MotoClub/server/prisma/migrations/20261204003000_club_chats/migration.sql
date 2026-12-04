ALTER TABLE "GroupConversation" ADD COLUMN "communityId" TEXT;
CREATE UNIQUE INDEX "GroupConversation_communityId_key" ON "GroupConversation"("communityId");
ALTER TABLE "GroupConversation" ADD CONSTRAINT "GroupConversation_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "GroupConversation" (id, name, "ownerId", "communityId", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, c.name, c."ownerId", c.id, c."createdAt", CURRENT_TIMESTAMP FROM "Community" c JOIN "User" u ON u.id=c."ownerId" WHERE u.role <> 'ADMIN';
INSERT INTO "GroupMember" ("groupId", "userId", role, "joinedAt")
SELECT g.id, m."userId", CASE WHEN m."userId"=c."ownerId" THEN 'OWNER' ELSE 'MEMBER' END, m."joinedAt"
FROM "GroupConversation" g JOIN "Community" c ON c.id=g."communityId" JOIN "CommunityMember" m ON m."communityId"=c.id JOIN "User" u ON u.id=m."userId"
WHERE m.status='ACTIVE' AND NOT u."isBlocked" AND u.role <> 'ADMIN'
ON CONFLICT ("groupId", "userId") DO NOTHING;
INSERT INTO "GroupMember" ("groupId", "userId", role, "joinedAt")
SELECT g.id, c."ownerId", 'OWNER', CURRENT_TIMESTAMP FROM "GroupConversation" g JOIN "Community" c ON c.id=g."communityId" JOIN "User" u ON u.id=c."ownerId" WHERE NOT u."isBlocked" AND u.role <> 'ADMIN'
ON CONFLICT ("groupId", "userId") DO UPDATE SET role='OWNER';
