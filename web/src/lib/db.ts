import { PrismaClient } from "@prisma/client";
import { invalidatePublic } from "@/lib/public-cache";

/** Tables whose rows show up on public pages (see public-cache.ts). */
const PUBLIC_MODELS = new Set(["Event", "TicketType", "User", "Follow", "OrganizerApplication"]);
const WRITES = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany", "updateManyAndReturn", "upsert", "delete", "deleteMany"]);
const RAW_WRITE = /\b(insert\s+into|update|delete\s+from)\s+"(Event|TicketType|User|Follow|OrganizerApplication)"/i;
const RAW_OPS = new Set(["$executeRaw", "$executeRawUnsafe", "$queryRaw", "$queryRawUnsafe"]);

/** The SQL text of a raw query, whichever way it was called. */
function rawText(args: unknown): string {
  if (typeof args === "string") return args;
  if (Array.isArray(args)) return args.map(rawText).join(" ");
  if (args && typeof args === "object") {
    const a = args as { strings?: unknown; sql?: unknown; text?: unknown; query?: unknown };
    if (Array.isArray(a.strings)) return a.strings.join(" ");
    for (const v of [a.sql, a.text, a.query]) if (typeof v === "string") return v;
  }
  return "";
}

/** True when a finished database call changed something a public page shows. */
export function changesPublicData(model: string | undefined, operation: string, args: unknown, result: unknown): boolean {
  if (model) {
    if (!PUBLIC_MODELS.has(model) || !WRITES.has(operation)) return false;
    // updateMany/deleteMany/createMany that touched nothing changed nothing.
    const count = (result as { count?: unknown } | null)?.count;
    return typeof count === "number" ? count > 0 : true;
  }
  if (!RAW_OPS.has(operation) || !RAW_WRITE.test(rawText(args))) return false;
  // $executeRaw returns how many rows it changed.
  return typeof result === "number" ? result > 0 : true;
}

function createClient() {
  const client = new PrismaClient().$extends({
    query: {
      async $allOperations({ model, operation, args, query }) {
        const result = await query(args);
        if (changesPublicData(model, operation, args, result)) invalidatePublic();
        return result;
      },
    },
  });
  // The extension only watches calls and changes nothing they return, so the plain type still fits.
  return client as unknown as PrismaClient;
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
