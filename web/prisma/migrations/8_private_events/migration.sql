-- Private and code-only events (always online). Guests register with name and email, without an account.
-- Link and guest-page tokens are never stored: only their SHA-256 hashes.
-- AlterTable
ALTER TABLE "public"."Event" ADD COLUMN     "access" TEXT NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN     "linkMode" TEXT,
ADD COLUMN     "registrationClosesAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "public"."EventGuestInfo" (
    "eventId" TEXT NOT NULL,
    "meetingUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventGuestInfo_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "public"."EventInvite" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "email" TEXT,
    "tokenHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "sentAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventId" TEXT NOT NULL,

    CONSTRAINT "EventInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."AccessCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "maxUses" INTEGER,
    "endsAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventId" TEXT NOT NULL,

    CONSTRAINT "AccessCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Registration" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "eventId" TEXT NOT NULL,
    "ticketTypeId" TEXT NOT NULL,
    "inviteId" TEXT,
    "accessCodeId" TEXT,

    CONSTRAINT "Registration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventInvite_tokenHash_key" ON "public"."EventInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "EventInvite_eventId_kind_status_idx" ON "public"."EventInvite"("eventId", "kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AccessCode_eventId_code_key" ON "public"."AccessCode"("eventId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Registration_tokenHash_key" ON "public"."Registration"("tokenHash");

-- CreateIndex
CREATE INDEX "Registration_email_idx" ON "public"."Registration"("email");

-- CreateIndex
CREATE INDEX "Registration_accessCodeId_status_idx" ON "public"."Registration"("accessCodeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Registration_eventId_email_key" ON "public"."Registration"("eventId", "email");

-- AddForeignKey
ALTER TABLE "public"."EventGuestInfo" ADD CONSTRAINT "EventGuestInfo_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EventInvite" ADD CONSTRAINT "EventInvite_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."AccessCode" ADD CONSTRAINT "AccessCode_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Registration" ADD CONSTRAINT "Registration_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Registration" ADD CONSTRAINT "Registration_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "public"."TicketType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Registration" ADD CONSTRAINT "Registration_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "public"."EventInvite"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Registration" ADD CONSTRAINT "Registration_accessCodeId_fkey" FOREIGN KEY ("accessCodeId") REFERENCES "public"."AccessCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "public"."Event" ADD CONSTRAINT "Event_access_check" CHECK ("access" IN ('PUBLIC', 'CODE', 'PRIVATE'));
ALTER TABLE "public"."Event" ADD CONSTRAINT "Event_linkMode_check" CHECK ("linkMode" IS NULL OR "linkMode" IN ('PERSONAL', 'SHARED'));
ALTER TABLE "public"."EventInvite" ADD CONSTRAINT "EventInvite_kind_check" CHECK ("kind" IN ('PERSONAL', 'SHARED'));
ALTER TABLE "public"."AccessCode" ADD CONSTRAINT "AccessCode_uses_positive" CHECK ("maxUses" IS NULL OR "maxUses" > 0);
