-- A run can make one group of forecasts: "people" (headcount, people leaving) or "time" (attendance, leave). Empty: all.
ALTER TABLE "forecast_runs" ADD COLUMN "parts" TEXT[] DEFAULT ARRAY[]::TEXT[];
