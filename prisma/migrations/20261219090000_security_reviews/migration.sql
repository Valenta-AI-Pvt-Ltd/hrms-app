-- CreateTable
CREATE TABLE "security_reviews" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "runById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_checks" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "itemsChecked" INTEGER NOT NULL,
    "issuesFound" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "daysSinceLogin" INTEGER,
    "actionDone" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "security_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "security_reviews_orgId_date_key" ON "security_reviews"("orgId", "date");

-- CreateIndex
CREATE INDEX "security_checks_employeeId_idx" ON "security_checks"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "security_checks_reviewId_employeeId_key" ON "security_checks"("reviewId", "employeeId");

-- AddForeignKey
ALTER TABLE "security_checks" ADD CONSTRAINT "security_checks_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "security_reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_checks" ADD CONSTRAINT "security_checks_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

