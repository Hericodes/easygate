-- "Find my ticket": one-time codes emailed to ticket holders so they can see their tickets on the event page.
CREATE TABLE "public"."TicketLookup" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "tries" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventId" TEXT NOT NULL,

    CONSTRAINT "TicketLookup_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TicketLookup_eventId_email_idx" ON "public"."TicketLookup"("eventId", "email");
CREATE INDEX "TicketLookup_expiresAt_idx" ON "public"."TicketLookup"("expiresAt");

ALTER TABLE "public"."TicketLookup" ADD CONSTRAINT "TicketLookup_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
