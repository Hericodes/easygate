-- Promo codes: an organizer's discount on their event's paid tickets. The service fee is worked out on the
-- discounted price, and a code never takes more than 90% off a ticket.
CREATE TABLE "public"."PromoCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "percentOff" INTEGER,
    "amountOffKobo" INTEGER,
    "maxUses" INTEGER,
    "endsAt" TIMESTAMP(3),
    "ticketTypeIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventId" TEXT NOT NULL,

    CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PromoCode_one_discount" CHECK (("percentOff" IS NULL) <> ("amountOffKobo" IS NULL)),
    CONSTRAINT "PromoCode_percent_range" CHECK ("percentOff" IS NULL OR ("percentOff" BETWEEN 1 AND 90)),
    CONSTRAINT "PromoCode_amount_positive" CHECK ("amountOffKobo" IS NULL OR "amountOffKobo" > 0),
    CONSTRAINT "PromoCode_uses_positive" CHECK ("maxUses" IS NULL OR "maxUses" > 0)
);

CREATE UNIQUE INDEX "PromoCode_eventId_code_key" ON "public"."PromoCode"("eventId", "code");

ALTER TABLE "public"."PromoCode" ADD CONSTRAINT "PromoCode_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Which code an order used and what it took off the ticket prices in total.
ALTER TABLE "public"."Order" ADD COLUMN "promoCodeId" TEXT;
ALTER TABLE "public"."Order" ADD COLUMN "discountKobo" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "Order_promoCodeId_status_idx" ON "public"."Order"("promoCodeId", "status");

ALTER TABLE "public"."Order" ADD CONSTRAINT "Order_promoCodeId_fkey" FOREIGN KEY ("promoCodeId") REFERENCES "public"."PromoCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;
