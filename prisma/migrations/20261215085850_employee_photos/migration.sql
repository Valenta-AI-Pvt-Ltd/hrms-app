-- CreateTable
CREATE TABLE "employee_photos" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "original" BYTEA NOT NULL,
    "cropped" BYTEA NOT NULL,
    "crop" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "employee_photos_employeeId_key" ON "employee_photos"("employeeId");

-- CreateIndex
CREATE INDEX "employee_photos_orgId_idx" ON "employee_photos"("orgId");

-- AddForeignKey
ALTER TABLE "employee_photos" ADD CONSTRAINT "employee_photos_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
