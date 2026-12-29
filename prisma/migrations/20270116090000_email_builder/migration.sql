-- Emails are designed in the email builder now. The two text columns came with the previous migration and were never released.
ALTER TABLE "email_templates" DROP COLUMN "subject",
DROP COLUMN "body",
ADD COLUMN "designId" TEXT;

CREATE TABLE "email_designs" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "subject" TEXT NOT NULL,
    "design" JSONB NOT NULL,
    "rev" INTEGER NOT NULL DEFAULT 1,
    "publishedRev" INTEGER,
    "publishedSubject" TEXT,
    "publishedDesign" JSONB,
    "publishedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_designs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "email_images" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_images_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "email_designs_orgId_event_idx" ON "email_designs"("orgId", "event");
CREATE INDEX "email_images_orgId_idx" ON "email_images"("orgId");

ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_designId_fkey" FOREIGN KEY ("designId") REFERENCES "email_designs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "email_designs" ADD CONSTRAINT "email_designs_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "email_images" ADD CONSTRAINT "email_images_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
