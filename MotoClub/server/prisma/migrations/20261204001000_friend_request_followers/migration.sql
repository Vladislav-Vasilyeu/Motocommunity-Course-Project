-- Preserve relationships; friends follow each other, pending requests follow the recipient.
-- Historical rejected requests are not silently converted into subscriptions.
INSERT INTO "Follow" ("followerId", "followedId", "createdAt")
SELECT "userAId", "userBId", "createdAt" FROM "Friendship"
UNION
SELECT "userBId", "userAId", "createdAt" FROM "Friendship"
UNION
SELECT "senderId", "receiverId", "createdAt" FROM "FriendRequest" WHERE status = 'PENDING'
ON CONFLICT ("followerId", "followedId") DO NOTHING;
