-- Receipts (photo or PDF) attached to a travel expense claim.
CREATE TABLE "travel_receipts" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "contentType" TEXT,
    "fileSize" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "travel_receipts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "travel_receipts_expenseId_idx" ON "travel_receipts"("expenseId");

ALTER TABLE "travel_receipts"
    ADD CONSTRAINT "travel_receipts_expenseId_fkey"
    FOREIGN KEY ("expenseId") REFERENCES "travel_expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
