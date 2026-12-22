-- Count wrong one-time codes per candidate, so a guessed code can be dropped after too many tries.
ALTER TABLE "joiners" ADD COLUMN "otpAttempts" INTEGER NOT NULL DEFAULT 0;

-- Keep the candidate's blood group when they become an employee.
ALTER TABLE "employee_profiles" ADD COLUMN "bloodGroup" TEXT;
