-- AlterTable
ALTER TABLE "public"."Event" ADD COLUMN     "majorChangeAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "public"."Order" ADD COLUMN     "refundAskAnsweredAt" TIMESTAMP(3),
ADD COLUMN     "refundAskNote" TEXT,
ADD COLUMN     "refundAskReason" TEXT,
ADD COLUMN     "refundAskStatus" TEXT,
ADD COLUMN     "refundAskedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Order_refundAskStatus_idx" ON "public"."Order"("refundAskStatus");

