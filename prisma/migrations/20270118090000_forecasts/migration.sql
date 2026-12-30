-- CreateTable
CREATE TABLE "forecast_runs" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "activeKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "startedById" TEXT,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "forecast_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecasts" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT,
    "method" TEXT,
    "accuracy" TEXT,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "forecast_scenarios" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "assumptions" JSONB NOT NULL,
    "base" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forecast_scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "forecast_runs_activeKey_key" ON "forecast_runs"("activeKey");

-- CreateIndex
CREATE INDEX "forecast_runs_orgId_createdAt_idx" ON "forecast_runs"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "forecasts_orgId_scope_metric_createdAt_idx" ON "forecasts"("orgId", "scope", "metric", "createdAt");

-- CreateIndex
CREATE INDEX "forecasts_runId_idx" ON "forecasts"("runId");

-- CreateIndex
CREATE INDEX "forecast_scenarios_orgId_scope_idx" ON "forecast_scenarios"("orgId", "scope");

-- AddForeignKey
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_runId_fkey" FOREIGN KEY ("runId") REFERENCES "forecast_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

