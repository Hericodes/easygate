import { ShieldCheckIcon } from "./icons";
import GetVerifiedButton from "./GetVerifiedButton";

/**
 * Shown to organizers an admin hasn't verified yet: what that means for their events and payouts, with a
 * "Get verified" button so they can be checked early instead of at their first payout.
 */
export default function UnverifiedOrganizerNotice({
  payouts = false,
  requested,
  hasBankAccount,
}: {
  payouts?: boolean;
  requested: boolean;
  hasBankAccount: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[#e7c98f] bg-[#f8ecd3] px-4 py-3 text-sm text-[#6b4a12] sm:flex-row sm:items-center">
      <ShieldCheckIcon className="h-5 w-5 shrink-0" />
      <p className="flex-1">
        <span className="font-semibold">You&apos;re not verified yet. </span>
        {payouts
          ? "We confirm who you are before your first payout: we may call or WhatsApp you, and your bank account should be in your name or your club's. Get verified now so your money isn't held up."
          : "Our team checks each of your events before it goes live. Once you're verified (we check your phone and bank account name), your events go live as soon as you publish them, and you get the Verified badge."}
      </p>
      <GetVerifiedButton requested={requested} hasBankAccount={hasBankAccount} />
    </div>
  );
}
