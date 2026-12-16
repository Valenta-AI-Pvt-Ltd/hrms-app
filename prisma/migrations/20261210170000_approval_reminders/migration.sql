-- AlterTable
ALTER TABLE "leave_requests" ADD COLUMN     "remindedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "timesheets" ADD COLUMN     "remindedAt" TIMESTAMP(3);

