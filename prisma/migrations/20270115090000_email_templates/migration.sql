-- One-time code step for invite and reset links
ALTER TABLE "organization_invites" ADD COLUMN "codeHash" TEXT,
ADD COLUMN "codeExpiry" TIMESTAMP(3),
ADD COLUMN "codeTries" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "codesSent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "ticketHash" TEXT;

ALTER TABLE "password_resets" ADD COLUMN "codeHash" TEXT,
ADD COLUMN "codeExpiry" TIMESTAMP(3),
ADD COLUMN "codeTries" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "codesSent" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "ticketHash" TEXT;

-- A company's own wording and extra people for an email
CREATE TABLE "email_templates" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "enabled" BOOLEAN,
    "subject" TEXT,
    "body" TEXT,
    "toPeople" TEXT[],
    "ccPeople" TEXT[],
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_templates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "email_templates_orgId_event_key" ON "email_templates"("orgId", "event");

ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
