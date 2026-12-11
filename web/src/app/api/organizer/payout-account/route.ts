import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentUser, isOrganizer } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/api";
import { listBanks, paystackEnabled, resolveAccount, upsertSubaccount } from "@/lib/paystack";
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
 * Looks up or saves the payout account. Saving checks the account name with the bank, and with Paystack
 * set up creates a subaccount so each ticket sale is split automatically (the organizer is paid by Paystack).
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
    let subaccountCode = existing?.subaccountCode ?? null;
    if (paystackEnabled()) {
      try {
        subaccountCode = await upsertSubaccount({
          existingCode: subaccountCode,
          businessName: user.name,
          bankCode,
          accountNumber,
          email: user.email,
        });
      } catch (err) {
        console.error("Paystack subaccount failed", err);
        return jsonError("Paystack couldn't set up payouts to this account. Check the details, or try again later.", 502);
      }
    }
    const account = await prisma.payoutAccount.upsert({
      where: { userId: user.id },
      create: { userId: user.id, bankCode, bankName: bank.name, accountNumber, accountName, subaccountCode },
      update: { bankCode, bankName: bank.name, accountNumber, accountName, subaccountCode },
    });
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
