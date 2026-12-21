-- AlterTable
ALTER TABLE "helpdesk_tickets" ADD COLUMN     "categoryId" TEXT;

-- CreateTable
CREATE TABLE "helpdesk_categories" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "icon" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "helpdesk_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "helpdesk_faqs" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "categoryId" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "helpdesk_faqs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "helpdesk_categories_orgId_active_idx" ON "helpdesk_categories"("orgId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "helpdesk_categories_orgId_name_key" ON "helpdesk_categories"("orgId", "name");

-- CreateIndex
CREATE INDEX "helpdesk_faqs_orgId_published_idx" ON "helpdesk_faqs"("orgId", "published");

-- CreateIndex
CREATE INDEX "helpdesk_faqs_orgId_categoryId_idx" ON "helpdesk_faqs"("orgId", "categoryId");

-- CreateIndex
CREATE INDEX "helpdesk_tickets_orgId_categoryId_idx" ON "helpdesk_tickets"("orgId", "categoryId");

-- AddForeignKey
ALTER TABLE "helpdesk_tickets" ADD CONSTRAINT "helpdesk_tickets_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "helpdesk_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "helpdesk_faqs" ADD CONSTRAINT "helpdesk_faqs_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "helpdesk_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

