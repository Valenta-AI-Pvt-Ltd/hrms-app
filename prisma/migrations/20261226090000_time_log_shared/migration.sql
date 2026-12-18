-- A timer can run on several projects; its time is split between them when it stops
ALTER TABLE "time_logs" ADD COLUMN "sharedWith" TEXT[] DEFAULT ARRAY[]::TEXT[];
