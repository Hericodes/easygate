-- Materials for private and code-only events' guests: files (private storage), links and instructions, each released now, at a time, or after the event.
-- CreateTable
CREATE TABLE "public"."EventMaterial" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "url" TEXT,
    "text" TEXT,
    "filePath" TEXT,
    "fileName" TEXT,
    "fileType" TEXT,
    "fileSize" INTEGER,
    "release" TEXT NOT NULL DEFAULT 'NOW',
    "releaseAt" TIMESTAMP(3),
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "eventId" TEXT NOT NULL,

    CONSTRAINT "EventMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventMaterial_eventId_position_idx" ON "public"."EventMaterial"("eventId", "position");

-- AddForeignKey
ALTER TABLE "public"."EventMaterial" ADD CONSTRAINT "EventMaterial_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "public"."EventMaterial" ADD CONSTRAINT "EventMaterial_kind_check" CHECK ("kind" IN ('FILE', 'LINK', 'NOTE'));
ALTER TABLE "public"."EventMaterial" ADD CONSTRAINT "EventMaterial_release_check" CHECK ("release" IN ('NOW', 'AT', 'AFTER_END'));
ALTER TABLE "public"."EventMaterial" ADD CONSTRAINT "EventMaterial_release_at_check" CHECK ("release" <> 'AT' OR "releaseAt" IS NOT NULL);
