-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CLOSED');

-- AlterTable
ALTER TABLE "leave_requests" ADD COLUMN     "details" JSONB,
ADD COLUMN     "fileAddedAt" TIMESTAMP(3),
ADD COLUMN     "fileName" TEXT,
ADD COLUMN     "fileSize" INTEGER,
ADD COLUMN     "fileType" TEXT,
ADD COLUMN     "fileUrl" TEXT,
ADD COLUMN     "fromHalf" TEXT,
ADD COLUMN     "toHalf" TEXT;

-- CreateTable
CREATE TABLE "leave_drafts" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leave_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "client" TEXT,
    "status" "ProjectStatus" NOT NULL DEFAULT 'APPROVED',
    "note" TEXT,
    "requestedById" TEXT,
    "createdById" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "leave_drafts_employeeId_key" ON "leave_drafts"("employeeId");

-- CreateIndex
CREATE INDEX "projects_orgId_status_idx" ON "projects"("orgId", "status");

-- AddForeignKey
ALTER TABLE "leave_drafts" ADD CONSTRAINT "leave_drafts_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- The project names already used in time logs become the first projects, one per name, so
-- nobody loses the projects they work on. Managers can close the ones that are not needed.
INSERT INTO "projects" ("id", "orgId", "name", "status", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, t."orgId", t."name", 'APPROVED', NOW(), NOW()
FROM (
    SELECT DISTINCT ON ("orgId", lower(trim("project"))) "orgId", trim("project") AS "name"
    FROM "time_logs"
    WHERE trim("project") <> '' AND "project" <> 'Break'
    ORDER BY "orgId", lower(trim("project")), "createdAt" DESC
) t;
