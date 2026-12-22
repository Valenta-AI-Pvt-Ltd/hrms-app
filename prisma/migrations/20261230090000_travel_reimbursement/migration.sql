-- CreateEnum
CREATE TYPE "TravelStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "travel_requests" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "number" INTEGER,
    "fromCity" TEXT NOT NULL,
    "toCity" TEXT NOT NULL,
    "departureDate" DATE NOT NULL,
    "returnDate" DATE NOT NULL,
    "purpose" TEXT NOT NULL,
    "billable" BOOLEAN NOT NULL DEFAULT false,
    "customerName" TEXT,
    "perDiem" TEXT,
    "visaAgreed" BOOLEAN NOT NULL DEFAULT false,
    "status" "TravelStatus" NOT NULL DEFAULT 'PENDING',
    "approverId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "travel_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "travel_expenses" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "number" INTEGER,
    "requestId" TEXT,
    "placeOfVisit" TEXT NOT NULL,
    "tripStartDate" DATE NOT NULL,
    "tripEndDate" DATE NOT NULL,
    "purpose" TEXT NOT NULL,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "tickets" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lodging" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "incidentals" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "localConveyance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "misc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" "TravelStatus" NOT NULL DEFAULT 'PENDING',
    "approverId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "travel_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "travel_requests_orgId_status_idx" ON "travel_requests"("orgId", "status");

-- CreateIndex
CREATE INDEX "travel_requests_employeeId_idx" ON "travel_requests"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "travel_requests_orgId_number_key" ON "travel_requests"("orgId", "number");

-- CreateIndex
CREATE INDEX "travel_expenses_orgId_status_idx" ON "travel_expenses"("orgId", "status");

-- CreateIndex
CREATE INDEX "travel_expenses_employeeId_idx" ON "travel_expenses"("employeeId");

-- CreateIndex
CREATE INDEX "travel_expenses_requestId_idx" ON "travel_expenses"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "travel_expenses_orgId_number_key" ON "travel_expenses"("orgId", "number");

-- AddForeignKey
ALTER TABLE "travel_requests" ADD CONSTRAINT "travel_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "travel_expenses" ADD CONSTRAINT "travel_expenses_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "travel_expenses" ADD CONSTRAINT "travel_expenses_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "travel_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

