-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "sandboxOfId" TEXT;

-- CreateTable
CREATE TABLE "sandboxes" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "activeKey" TEXT,
    "copyOrgId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "copyNumber" INTEGER NOT NULL DEFAULT 1,
    "publishCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "copiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastModifiedAt" TIMESTAMP(3),
    "lastPublishedAt" TIMESTAMP(3),
    "testingSince" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "lastValidatedAt" TIMESTAMP(3),
    "lastValidatedRev" TEXT,
    "lastErrors" INTEGER NOT NULL DEFAULT 0,
    "lastWarnings" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "sandboxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sandbox_items" (
    "id" TEXT NOT NULL,
    "sandboxId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "sandboxItemId" TEXT NOT NULL,
    "base" JSONB NOT NULL,

    CONSTRAINT "sandbox_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sandbox_deployments" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "sandboxId" TEXT NOT NULL,
    "copyOrgId" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "note" TEXT,
    "message" TEXT,
    "applyAllowances" BOOLEAN NOT NULL DEFAULT false,
    "rollbackOfId" TEXT,
    "changeCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sandbox_deployments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sandbox_deployment_changes" (
    "id" TEXT NOT NULL,
    "deploymentId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productionId" TEXT NOT NULL,
    "sandboxItemId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "result" TEXT NOT NULL DEFAULT 'APPLIED',
    "note" TEXT,

    CONSTRAINT "sandbox_deployment_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sandbox_events" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "sandboxId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "itemType" TEXT,
    "itemId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OK',
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sandbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "held_emails" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "held_emails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sandbox_tickets" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "targetUserId" TEXT NOT NULL,
    "realUserId" TEXT NOT NULL,
    "realSessionVersion" INTEGER NOT NULL,
    "leaving" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sandbox_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sandboxes_activeKey_key" ON "sandboxes"("activeKey");

-- CreateIndex
CREATE UNIQUE INDEX "sandboxes_copyOrgId_key" ON "sandboxes"("copyOrgId");

-- CreateIndex
CREATE INDEX "sandboxes_orgId_createdAt_idx" ON "sandboxes"("orgId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "sandbox_items_sandboxId_type_productionId_key" ON "sandbox_items"("sandboxId", "type", "productionId");

-- CreateIndex
CREATE UNIQUE INDEX "sandbox_items_sandboxId_type_sandboxItemId_key" ON "sandbox_items"("sandboxId", "type", "sandboxItemId");

-- CreateIndex
CREATE INDEX "sandbox_deployments_orgId_createdAt_idx" ON "sandbox_deployments"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "sandbox_deployments_rollbackOfId_idx" ON "sandbox_deployments"("rollbackOfId");

-- CreateIndex
CREATE INDEX "sandbox_deployment_changes_deploymentId_position_idx" ON "sandbox_deployment_changes"("deploymentId", "position");

-- CreateIndex
CREATE INDEX "sandbox_events_sandboxId_createdAt_idx" ON "sandbox_events"("sandboxId", "createdAt");

-- CreateIndex
CREATE INDEX "sandbox_events_sandboxId_itemType_itemId_createdAt_idx" ON "sandbox_events"("sandboxId", "itemType", "itemId", "createdAt");

-- CreateIndex
CREATE INDEX "held_emails_orgId_createdAt_idx" ON "held_emails"("orgId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "sandbox_tickets_tokenHash_key" ON "sandbox_tickets"("tokenHash");

-- CreateIndex
CREATE INDEX "sandbox_tickets_expiresAt_idx" ON "sandbox_tickets"("expiresAt");

-- CreateIndex
CREATE INDEX "organizations_sandboxOfId_idx" ON "organizations"("sandboxOfId");

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_sandboxOfId_fkey" FOREIGN KEY ("sandboxOfId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sandboxes" ADD CONSTRAINT "sandboxes_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sandboxes" ADD CONSTRAINT "sandboxes_copyOrgId_fkey" FOREIGN KEY ("copyOrgId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sandbox_items" ADD CONSTRAINT "sandbox_items_sandboxId_fkey" FOREIGN KEY ("sandboxId") REFERENCES "sandboxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sandbox_deployments" ADD CONSTRAINT "sandbox_deployments_sandboxId_fkey" FOREIGN KEY ("sandboxId") REFERENCES "sandboxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sandbox_deployment_changes" ADD CONSTRAINT "sandbox_deployment_changes_deploymentId_fkey" FOREIGN KEY ("deploymentId") REFERENCES "sandbox_deployments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sandbox_events" ADD CONSTRAINT "sandbox_events_sandboxId_fkey" FOREIGN KEY ("sandboxId") REFERENCES "sandboxes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

