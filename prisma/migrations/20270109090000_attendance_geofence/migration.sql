-- Check-in by location (geo-fencing): where each office is, and where each check-in and check-out happened.

ALTER TABLE "locations"
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "radiusM" INTEGER NOT NULL DEFAULT 200;

ALTER TABLE "attendance_records"
  ADD COLUMN "checkInLat" DOUBLE PRECISION,
  ADD COLUMN "checkInLng" DOUBLE PRECISION,
  ADD COLUMN "checkInAccuracy" DOUBLE PRECISION,
  ADD COLUMN "checkInDistance" INTEGER,
  ADD COLUMN "checkInInside" BOOLEAN,
  ADD COLUMN "checkInOffice" TEXT,
  ADD COLUMN "checkInReason" TEXT,
  ADD COLUMN "checkOutLat" DOUBLE PRECISION,
  ADD COLUMN "checkOutLng" DOUBLE PRECISION,
  ADD COLUMN "checkOutAccuracy" DOUBLE PRECISION,
  ADD COLUMN "checkOutDistance" INTEGER,
  ADD COLUMN "checkOutInside" BOOLEAN,
  ADD COLUMN "checkOutOffice" TEXT;
