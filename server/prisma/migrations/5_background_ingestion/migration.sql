ALTER TABLE "KnowledgeDocument" ADD COLUMN "articleId" TEXT;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "source" BYTEA;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "KnowledgeDocument" ADD COLUMN "lockedAt" TIMESTAMP(3);
ALTER TABLE "KnowledgeDocument" ADD COLUMN "lockId" TEXT;

-- Link article documents only where the match is unambiguous
UPDATE "KnowledgeDocument" d SET "articleId" = a."id" FROM "Article" a
WHERE d."orgId" = a."orgId" AND d."title" = a."title" AND d."filename" = a."title" || '.txt' AND d."mime" = 'text/plain'
  AND (SELECT count(*) FROM "Article" a2 WHERE a2."orgId" = a."orgId" AND a2."title" = a."title") = 1
  AND (SELECT count(*) FROM "KnowledgeDocument" d2 WHERE d2."orgId" = a."orgId" AND d2."title" = a."title" AND d2."filename" = d."filename") = 1;

-- Index articles that have no search document at all (for example the seeded one)
INSERT INTO "KnowledgeDocument" ("id","orgId","articleId","title","filename","mime","status","updatedAt")
SELECT 'art_' || a."id", a."orgId", a."id", a."title", a."title" || '.txt', 'text/plain', 'QUEUED', CURRENT_TIMESTAMP FROM "Article" a
WHERE NOT EXISTS (SELECT 1 FROM "KnowledgeDocument" d WHERE d."orgId" = a."orgId" AND d."title" = a."title");

-- Work interrupted under the old synchronous code
UPDATE "KnowledgeDocument" SET "status" = 'QUEUED' WHERE "status" = 'PROCESSING' AND "articleId" IS NOT NULL;
UPDATE "KnowledgeDocument" SET "status" = 'FAILED', "error" = 'Processing was interrupted. Upload the file again.' WHERE "status" = 'PROCESSING';

CREATE UNIQUE INDEX "KnowledgeDocument_articleId_key" ON "KnowledgeDocument"("articleId");
CREATE INDEX "KnowledgeDocument_status_nextAttemptAt_idx" ON "KnowledgeDocument"("status","nextAttemptAt");
ALTER TABLE "KnowledgeDocument" ADD CONSTRAINT "KnowledgeDocument_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KnowledgeDocument" ALTER COLUMN "status" SET DEFAULT 'QUEUED';
