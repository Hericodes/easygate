-- DropForeignKey
ALTER TABLE "public"."Payout" DROP CONSTRAINT "Payout_recordedById_fkey";

-- AlterTable
ALTER TABLE "public"."Event" ADD COLUMN     "activationPaidAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "public"."PayoutAccount" ADD COLUMN     "recipientCode" TEXT;

-- AlterTable
ALTER TABLE "public"."Payout" ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "failureReason" TEXT,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'SUCCESS',
ADD COLUMN     "transferCode" TEXT,
ADD COLUMN     "transferReference" TEXT,
ALTER COLUMN "recordedById" DROP NOT NULL;

-- CreateTable
CREATE TABLE "public"."EventActivation" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amountKobo" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "EventActivation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventActivation_reference_key" ON "public"."EventActivation"("reference");

-- CreateIndex
CREATE INDEX "EventActivation_eventId_idx" ON "public"."EventActivation"("eventId");

-- CreateIndex
CREATE INDEX "EventActivation_status_paidAt_idx" ON "public"."EventActivation"("status", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_transferReference_key" ON "public"."Payout"("transferReference");

-- CreateIndex
CREATE INDEX "Payout_status_createdAt_idx" ON "public"."Payout"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "public"."Payout" ADD CONSTRAINT "Payout_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EventActivation" ADD CONSTRAINT "EventActivation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EventActivation" ADD CONSTRAINT "EventActivation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

