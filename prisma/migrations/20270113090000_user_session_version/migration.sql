-- Goes up when a password is reset, so sessions signed in before that end.
ALTER TABLE "users" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
