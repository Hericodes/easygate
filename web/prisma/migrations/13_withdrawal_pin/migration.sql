-- The organizer's 4-digit withdrawal PIN (only a hash), its wrong tries and lock, and the emailed code that resets it.
CREATE TABLE "public"."WithdrawalPin" (
    "userId" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "failedTries" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "resetCodeHash" TEXT,
    "resetExpiresAt" TIMESTAMP(3),
    "resetTries" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WithdrawalPin_pkey" PRIMARY KEY ("userId")
);

ALTER TABLE "public"."WithdrawalPin" ADD CONSTRAINT "WithdrawalPin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
