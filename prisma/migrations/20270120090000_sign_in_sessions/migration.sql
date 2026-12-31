-- One row per signed-in browser: signing out deletes it, so that cookie stops working at once
CREATE TABLE "sign_in_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "device" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sign_in_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sign_in_sessions_userId_idx" ON "sign_in_sessions"("userId");

ALTER TABLE "sign_in_sessions" ADD CONSTRAINT "sign_in_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
