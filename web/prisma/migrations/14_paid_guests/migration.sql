-- Paid places at private and code-only events: the order remembers how the guest got in, and the registration
-- it creates once paid points back to the order (so a refund ends the guest's access).
ALTER TABLE "public"."Order" ADD COLUMN "inviteId" TEXT, ADD COLUMN "accessCodeId" TEXT;
ALTER TABLE "public"."Registration" ADD COLUMN "orderId" TEXT;

CREATE UNIQUE INDEX "Registration_orderId_key" ON "public"."Registration"("orderId");
CREATE INDEX "Order_inviteId_idx" ON "public"."Order"("inviteId");
CREATE INDEX "Order_accessCodeId_status_idx" ON "public"."Order"("accessCodeId", "status");

ALTER TABLE "public"."Order" ADD CONSTRAINT "Order_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "public"."EventInvite"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Order" ADD CONSTRAINT "Order_accessCodeId_fkey" FOREIGN KEY ("accessCodeId") REFERENCES "public"."AccessCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."Registration" ADD CONSTRAINT "Registration_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "public"."Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
