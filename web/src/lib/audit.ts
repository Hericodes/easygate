import { Prisma } from "@prisma/client";
import { prisma } from "./db";

export type AuditTarget = "EVENT" | "USER" | "ORDER" | "APPLICATION" | "PAYOUT" | "SUPPORT" | "TICKET";

/**
 * Records who did what: admin reviews, role changes, refunds, cancellations, payouts.
 * Never throws, so a logging problem can't undo the action itself.
 */
export async function audit(entry: {
  actorId: string | null;
  action: string;
  targetType: AuditTarget;
  targetId: string;
  summary: string;
  detail?: Prisma.InputJsonValue;
}) {
  try {
    await prisma.auditLog.create({ data: entry });
  } catch (err) {
    console.error("Audit log failed", entry.action, err);
  }
}
