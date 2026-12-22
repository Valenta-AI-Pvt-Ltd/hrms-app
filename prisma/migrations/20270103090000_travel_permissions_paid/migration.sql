-- AlterEnum
ALTER TYPE "TravelStatus" ADD VALUE 'PAID';

-- AlterTable
ALTER TABLE "travel_expenses" ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "paidById" TEXT;

-- CreateTable
CREATE TABLE "travel_access" (
    "orgId" TEXT NOT NULL,
    "policy" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "travel_access_pkey" PRIMARY KEY ("orgId")
);

