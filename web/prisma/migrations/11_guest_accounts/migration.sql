-- Guests with accounts: a registration can belong to an account, and an organizer can require guests to log in.
ALTER TABLE "public"."Event" ADD COLUMN "guestsNeedAccount" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "public"."Registration" ADD COLUMN "userId" TEXT;
CREATE INDEX "Registration_userId_idx" ON "public"."Registration"("userId");
ALTER TABLE "public"."Registration" ADD CONSTRAINT "Registration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
