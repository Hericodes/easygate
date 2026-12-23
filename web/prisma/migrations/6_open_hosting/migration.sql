-- Open hosting: anyone with a confirmed email can host. An admin verifies organisers (always before their first
-- payout); verified organisers' events go live without waiting for review, everyone else's are reviewed.
ALTER TABLE "public"."User" ADD COLUMN "organizerVerifiedAt" TIMESTAMP(3);
-- An organizer can ask to be verified early ("Get verified"), instead of waiting for their first payout request.
ALTER TABLE "public"."User" ADD COLUMN "verificationRequestedAt" TIMESTAMP(3);

-- Everyone already approved as an organiser (and admins) counts as verified.
UPDATE "public"."User" SET "organizerVerifiedAt" = CURRENT_TIMESTAMP WHERE "role" IN ('ORGANIZER', 'ADMIN', 'SUPER_ADMIN');

-- Applications still waiting under the old rule: those people can host now (if their email is confirmed), unverified.
UPDATE "public"."User" SET "role" = 'ORGANIZER'
WHERE "role" = 'STUDENT' AND "emailVerifiedAt" IS NOT NULL
  AND "id" IN (SELECT "userId" FROM "public"."OrganizerApplication" WHERE "status" = 'PENDING');
UPDATE "public"."OrganizerApplication" SET "status" = 'APPROVED', "reviewedAt" = CURRENT_TIMESTAMP
WHERE "status" = 'PENDING'
  AND "userId" IN (SELECT "id" FROM "public"."User" WHERE "role" IN ('ORGANIZER', 'ADMIN', 'SUPER_ADMIN'));
