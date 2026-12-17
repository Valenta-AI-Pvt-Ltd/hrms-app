-- DropIndex
DROP INDEX "timesheets_employeeId_weekStart_key";

-- AlterTable
ALTER TABLE "time_logs" ADD COLUMN     "client" TEXT;

-- AlterTable
ALTER TABLE "timesheets" ADD COLUMN     "day" DATE,
ADD COLUMN     "note" TEXT,
ADD COLUMN     "number" INTEGER;

-- CreateTable
CREATE TABLE "timesheet_events" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "timesheetId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "byId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timesheet_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "timesheet_events_timesheetId_createdAt_idx" ON "timesheet_events"("timesheetId", "createdAt");

-- CreateIndex
CREATE INDEX "timesheets_employeeId_weekStart_idx" ON "timesheets"("employeeId", "weekStart");

-- CreateIndex
CREATE UNIQUE INDEX "timesheets_employeeId_day_key" ON "timesheets"("employeeId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "timesheets_orgId_number_key" ON "timesheets"("orgId", "number");

-- AddForeignKey
ALTER TABLE "timesheet_events" ADD CONSTRAINT "timesheet_events_timesheetId_fkey" FOREIGN KEY ("timesheetId") REFERENCES "timesheets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

