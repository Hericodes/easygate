import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { createTransferRecipient, listBanks, paystackEnabled, resolveAccount } from "@/lib/paystack";
import { later } from "@/lib/later";
import { sendPayoutAccountChanged } from "@/lib/notify";
import { ACCOUNT_HOLD_HOURS } from "@/lib/withdrawals";
import { audit } from "@/lib/audit";
import { enforce } from "@/lib/rate-limit";

/** The organizer's payout bank account. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
  const account = await prisma.payoutAccount.findUnique({ where: { userId: user.id } });
  return NextResponse.json({ account });
}

const schema = z.object({
  bankCode: z.string().trim().min(2).max(10),
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Account numbers have 10 digits"),
  /** true = just look up the account name; false/absent = save. */
  lookupOnly: z.boolean().optional(),
});

/**
 * Looks up or saves the payout account. Saving checks the account name with the bank and, with Paystack
 * set up, registers it as a transfer recipient so withdrawals can be sent there. A changed account
 * can't receive withdrawals for 24 hours, and the organizer is emailed about the change.
 */
export async function PUT(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user || !isOrganizer(user)) return jsonError("Organizers only", 403);
    await enforce(`payout-account:${user.id}`, 20, 3600, "Too many tries. Wait an hour and try again.");
    const { bankCode, accountNumber, lookupOnly } = schema.parse(await req.json());

    const bank = (await listBanks()).find((b) => b.code === bankCode);
    if (!bank) return jsonError("Choose your bank from the list");
    let accountName: string;
    try {
      accountName = await resolveAccount(accountNumber, bankCode);
    } catch {
      return jsonError("We couldn't find that account. Check the number and the bank.");
    }
    if (lookupOnly) return NextResponse.json({ accountName });

    const existing = await prisma.payoutAccount.findUnique({ where: { userId: user.id } });
    const same = existing && existing.bankCode === bankCode && existing.accountNumber === accountNumber && (existing.recipientCode || !paystackEnabled());
    if (same) return NextResponse.json({ account: existing });

    let recipientCode: string | null = null;
    if (paystackEnabled()) {
      try {
        recipientCode = await createTransferRecipient({ name: accountName, accountNumber, bankCode });
      } catch (err) {
        console.error("Paystack transfer recipient failed", err);
        return jsonError("Paystack couldn't set up withdrawals to this account. Check the details, or try again later.", 502);
      }
    }
    // A new or changed account restarts the 24-hour hold (via updatedAt). Re-saving the same account only to
    // set up withdrawals keeps its old updatedAt, so it isn't held. subaccountCode is cleared: no more splits.
    const unchanged = existing && existing.bankCode === bankCode && existing.accountNumber === accountNumber;
    const account = await prisma.payoutAccount.upsert({
      where: { userId: user.id },
      create: { userId: user.id, bankCode, bankName: bank.name, accountNumber, accountName, recipientCode },
      update: {
        bankCode,
        bankName: bank.name,
        accountNumber,
        accountName,
        recipientCode,
        subaccountCode: null,
        ...(unchanged ? { updatedAt: existing.updatedAt } : {}),
      },
    });
    if (!unchanged) later(() => sendPayoutAccountChanged(user.id, ACCOUNT_HOLD_HOURS));
    await audit({
      actorId: user.id,
      action: "PAYOUT_ACCOUNT_SAVED",
      targetType: "USER",
      targetId: user.id,
      summary: `Set payout account to ${bank.name} ••••${accountNumber.slice(-4)} (${accountName})`,
    });
    return NextResponse.json({ account });
  } catch (err) {
    return handleError(err);
  }
}
