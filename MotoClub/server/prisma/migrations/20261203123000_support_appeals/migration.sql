ALTER TYPE "ReportTargetType" ADD VALUE 'COMMENT';
CREATE TABLE "SupportAppeal" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "message" TEXT NOT NULL,
  "blockReason" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'OPEN',
  "reply" TEXT NOT NULL DEFAULT '', "reviewerId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupportAppeal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SupportAppeal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SupportAppeal_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "SupportAppeal_userId_createdAt_idx" ON "SupportAppeal"("userId", "createdAt");
CREATE INDEX "SupportAppeal_status_createdAt_idx" ON "SupportAppeal"("status", "createdAt");
