-- A log of emails to guests of private and code-only events, so failed ones are retried and shown to the organizer.
-- CreateTable
CREATE TABLE "public"."GuestEmail" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimId" TEXT,
    "dedupeKey" TEXT,
    "detail" JSONB,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventId" TEXT NOT NULL,
    "registrationId" TEXT NOT NULL,

    CONSTRAINT "GuestEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuestEmail_dedupeKey_key" ON "public"."GuestEmail"("dedupeKey");
CREATE INDEX "GuestEmail_status_nextAttemptAt_idx" ON "public"."GuestEmail"("status", "nextAttemptAt");
CREATE INDEX "GuestEmail_eventId_status_idx" ON "public"."GuestEmail"("eventId", "status");
CREATE INDEX "GuestEmail_claimId_idx" ON "public"."GuestEmail"("claimId");

-- AddForeignKey
ALTER TABLE "public"."GuestEmail" ADD CONSTRAINT "GuestEmail_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."GuestEmail" ADD CONSTRAINT "GuestEmail_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "public"."Registration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."GuestEmail" ADD CONSTRAINT "GuestEmail_kind_check" CHECK ("kind" IN ('CONFIRMATION', 'REMINDER_DAY', 'REMINDER_HOUR', 'MATERIALS', 'CHANGED', 'CANCELLED'));
ALTER TABLE "public"."GuestEmail" ADD CONSTRAINT "GuestEmail_status_check" CHECK ("status" IN ('PENDING', 'SENT', 'FAILED', 'SKIPPED'));
