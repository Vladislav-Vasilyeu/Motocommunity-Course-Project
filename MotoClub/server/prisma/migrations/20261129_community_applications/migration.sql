-- Add application states without changing existing active memberships.
ALTER TYPE "MembershipStatus" ADD VALUE 'PENDING';
ALTER TYPE "MembershipStatus" ADD VALUE 'DECLINED';
ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_JOIN_REQUEST';
ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_JOIN_ACCEPTED';
ALTER TYPE "NotificationType" ADD VALUE 'COMMUNITY_JOIN_DECLINED';
ALTER TABLE "Notification" ADD COLUMN "preview" TEXT NOT NULL DEFAULT '',
ADD COLUMN "communityId" TEXT;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_communityId_fkey"
FOREIGN KEY ("communityId") REFERENCES "Community"("id") ON DELETE CASCADE ON UPDATE CASCADE;
