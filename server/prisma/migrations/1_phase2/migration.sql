CREATE TYPE "Category" AS ENUM ('GENERAL','BILLING','TECHNICAL','ACCOUNT');
ALTER TABLE "Ticket" ADD COLUMN "category" "Category" NOT NULL DEFAULT 'GENERAL';
ALTER TABLE "Message" ADD COLUMN "internal" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "Session" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "Session_pkey" PRIMARY KEY ("id"));
CREATE TABLE "Attachment" ("id" TEXT NOT NULL, "name" TEXT NOT NULL, "mime" TEXT NOT NULL, "data" BYTEA NOT NULL, "ticketId" TEXT NOT NULL, CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id"));
CREATE INDEX "Session_userId_idx" ON "Session"("userId");
CREATE INDEX "Attachment_ticketId_idx" ON "Attachment"("ticketId");
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
