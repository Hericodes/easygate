import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAction } from "../hooks/useAction";
import { ApiError } from "../lib/api";
import { ask } from "../lib/ask";
import { duration, eventTimesProblem, money, naira } from "../lib/format";
import { feeDueKobo, ONLINE_FEE_TIERS, onlineFeeTier, startFeePayment } from "../lib/hosting-fee";
import { organizerApi } from "../lib/organizer-api";
import type { Access, EventInput, EventToEdit, FeeTopUp, LinkMode } from "../lib/organizer-types";
import { buyerPrice, SERVICE_FEE_PERCENT } from "../lib/pricing";
import { CATEGORIES, colors, fonts, radius, space } from "../theme";
import { DateTimeField } from "./DateTimeField";
import { FlyerPicker } from "./FlyerPicker";
import { Pick } from "./Pick";
import { Button, Card, Chip, Field, Muted, Notice, Text, Title } from "./ui";

type TicketRow = { key: string; id?: string; name: string; price: string; quantity: string; taken: number };

type Values = {
  imageUrl: string;
  access: Access;
  linkMode: LinkMode;
  meetingUrl: string;
  registrationClosesAt: Date | null;
  guestsNeedAccount: boolean;
  title: string;
  description: string;
  category: string;
  campus: string;
  venue: string;
  startsAt: Date | null;
  endsAt: Date | null;
  tickets: TicketRow[];
  maxPerUser: string;
  /** Private and code-only events have one kind of place: how many, and what each guest pays. */
  guestLimit: string;
  guestPrice: string;
};

const ACCESS: { value: Access; title: string; body: string }[] = [
  { value: "PUBLIC", title: "Public", body: "Listed on Look4Event. Anyone can get tickets." },
  { value: "CODE", title: "Public + code", body: "Anyone can see it; only people with your code can register. Online." },
  { value: "PRIVATE", title: "Private", body: "Hidden. Only people with your invite link can see it and register. Online." },
];

const digits = (text: string) => text.replace(/\D/g, "").slice(0, 8);
const inKobo = (price: string) => (Number(price) || 0) * 100;
const date = (iso: string | null) => (iso ? new Date(iso) : null);

const NEW: Values = {
  imageUrl: "",
  access: "PUBLIC",
  linkMode: "PERSONAL",
  meetingUrl: "",
  registrationClosesAt: null,
  guestsNeedAccount: false,
  title: "",
  description: "",
  category: CATEGORIES[0].value,
  campus: "",
  venue: "",
  startsAt: null,
  endsAt: null,
  tickets: [{ key: "first", name: "Regular", price: "2000", quantity: "100", taken: 0 }],
  maxPerUser: "10",
  guestLimit: "50",
  guestPrice: "0",
};

function valuesOf({ event, edit }: EventToEdit): Values {
  const online = event.access !== "PUBLIC";
  const [place] = event.ticketTypes;
  return {
    imageUrl: event.imageUrl ?? "",
    access: event.access,
    linkMode: event.linkMode ?? "PERSONAL",
    meetingUrl: edit.meetingUrl,
    registrationClosesAt: date(event.registrationClosesAt),
    guestsNeedAccount: event.guestsNeedAccount,
    title: event.title,
    description: event.description,
    category: event.category,
    campus: event.campus,
    venue: online ? "" : event.venue,
    startsAt: date(event.startsAt),
    endsAt: date(event.endsAt),
    tickets: event.ticketTypes.map((t) => ({ key: t.id, id: t.id, name: t.name, price: String(t.priceKobo / 100), quantity: String(t.quantity), taken: t.sold + t.held })),
    maxPerUser: String(event.maxPerUser),
    guestLimit: online && place ? String(place.quantity) : NEW.guestLimit,
    guestPrice: online && place ? String(place.priceKobo / 100) : NEW.guestPrice,
  };
}

/**
 * Creates an event, or edits one (`editing`), with the same questions and rules as the website's form. `autoApprove`:
 * the organizer's events go live without a review. `noFee`: admins don't pay hosting fees.
 */
export function EventForm({
  editing,
  autoApprove,
  noFee,
  campuses,
  defaultCampus,
}: {
  editing?: EventToEdit;
  autoApprove: boolean;
  noFee: boolean;
  campuses: { code: string; name: string }[];
  defaultCampus: string;
}) {
  const router = useRouter();
  const [first] = useState<Values>(() => (editing ? valuesOf(editing) : { ...NEW, campus: defaultCampus }));
  const [v, setV] = useState(first);
  const [uploading, setUploading] = useState(false);
  const [topUp, setTopUp] = useState<FeeTopUp | null>(null);
  const [finished, setFinished] = useState(false);
  const nextKey = useRef(0);
  const action = useAction();
  const busy = action.busy !== null;
  const set = (change: Partial<Values>) => setV((now) => ({ ...now, ...change }));

  const online = v.access !== "PUBLIC";
  const wasOnline = editing !== undefined && editing.event.access !== "PUBLIC";
  const guests = Number(v.guestLimit) || 0;
  const guestPrice = inKobo(v.guestPrice);
  const placesTaken = wasOnline ? first.tickets[0].taken : 0;
  const fees = { noFee, feeExempt: editing?.edit.feeExempt ?? false, feePaidKobo: editing?.edit.feePaidKobo ?? 0 };
  const free = online ? guestPrice === 0 : v.tickets.every((t) => inKobo(t.price) === 0);
  const feeDue = feeDueKobo({ access: v.access, free, guests, ...fees });
  // A bigger fee on an event that already paid one is paid separately, before saving (the server asks).
  const payAfter = feeDue > 0 && !(online && fees.feePaidKobo > 0);
  const timesProblem = v.startsAt && v.endsAt ? eventTimesProblem(v.startsAt, v.endsAt) : null;

  const changed = JSON.stringify(v) !== JSON.stringify(first);
  const letGo = usePreventRemove(changed && !finished, ({ repeat }) => {
    void ask("Leave without saving?", "What you've changed here will be lost.", "Leave", { no: "Keep editing" }).then((leave) => {
      if (!leave) return;
      setFinished(true);
      repeat();
    });
  });

  /** What's missing, before asking the website (which checks everything again). */
  const problem = () => {
    if (v.title.trim().length < 3) return "Give your event a name (at least 3 letters).";
    if (v.description.trim().length < 10) return "Add a short description (at least 10 letters).";
    if (!online && v.venue.trim().length < 2) return "Enter the venue.";
    if (!v.startsAt) return "Choose when the event starts.";
    if (!v.endsAt) return "Choose when the event ends.";
    if (timesProblem) return timesProblem;
    if (!online && v.tickets.some((t) => !t.name.trim())) return "Give each ticket type a name.";
    if (!online && v.tickets.some((t) => t.price === "")) return "Give each ticket type a price. Use 0 for free tickets.";
    return null;
  };

  const body = (): EventInput => ({
    title: v.title.trim(),
    description: v.description.trim(),
    category: v.category,
    campus: v.campus || undefined,
    venue: online ? "" : v.venue.trim(),
    startsAt: v.startsAt!.toISOString(),
    endsAt: v.endsAt!.toISOString(),
    imageUrl: v.imageUrl,
    maxPerUser: Number(v.maxPerUser) || undefined,
    ticketTypes: online
      ? [{ ...(wasOnline ? { id: first.tickets[0].id, name: first.tickets[0].name } : { name: "Guest" }), priceNaira: v.guestPrice || "0", quantity: v.guestLimit }]
      : v.tickets.map(({ id, name, price, quantity }) => ({ ...(id ? { id } : {}), name: name.trim(), priceNaira: price, quantity })),
    access: v.access,
    linkMode: v.access === "PRIVATE" ? v.linkMode : null,
    meetingUrl: online ? v.meetingUrl.trim() : null,
    registrationClosesAt: online ? (v.registrationClosesAt?.toISOString() ?? null) : null,
    guestsNeedAccount: online && v.guestsNeedAccount,
  });

  /** Changing who can come, or how they're invited, affects people who already have a place or a link. */
  const agreesToAccessChange = async () => {
    if (!editing) return true;
    const registered = editing.edit.guests;
    if (registered > 0 && first.access !== v.access) {
      const after = v.access === "PRIVATE" ? "From now on, people need an invite link to see the event." : "From now on, anyone can see the event and people need a code to register.";
      const who = `${registered} ${registered === 1 ? "guest has" : "guests have"} registered. They keep their places and guest pages.`;
      if (!(await ask("Change who can come?", `${who} ${after}`, "Change it", { danger: false }))) return false;
    }
    if (first.access === "PRIVATE" && v.access === "PRIVATE" && first.linkMode !== v.linkMode) {
      const what = v.linkMode === "SHARED" ? "Personal invite links that haven't been used will stop working." : "The shared link will stop working.";
      if (!(await ask("Change the invite links?", `${what} Guests who registered keep their places.`, "Change them"))) return false;
    }
    return true;
  };

  const save = async () => {
    const missing = problem();
    if (missing) return action.setError(missing);
    if (!(await agreesToAccessChange())) return;
    setTopUp(null);
    await action.run("save", async () => {
      let saved: { id: string; status: string };
      try {
        saved = (editing ? await organizerApi.update(editing.event.id, body()) : await organizerApi.create(body())).event;
      } catch (err) {
        if (err instanceof ApiError && err.data && typeof err.data === "object" && "topUp" in err.data) setTopUp(err.data.topUp as FeeTopUp);
        throw err;
      }
      // The event is saved from here on: a payment that can't start yet can be started from its page.
      const reference = saved.status === "UNPAID" ? await startFeePayment(saved.id).catch(() => null) : null;
      setFinished(true);
      letGo();
      // Back to the event's page if it's open underneath; otherwise it takes this screen's place.
      router.dismissTo({ pathname: "/manage/[id]", params: { id: saved.id, ...(editing ? { saved: "1" } : {}) } });
      if (reference) router.push({ pathname: "/payment/[reference]", params: { reference } });
    });
  };

  /** Pays the difference an edit needs. This form stays open underneath, to save again after. */
  const payTopUp = () =>
    action.run("topUp", async () => {
      const reference = await startFeePayment(editing!.event.id, topUp!);
      setTopUp(null);
      router.push({ pathname: "/payment/[reference]", params: { reference, topUp: "1" } });
    });

  const setTicket = (key: string, change: Partial<TicketRow>) => set({ tickets: v.tickets.map((t) => (t.key === key ? { ...t, ...change } : t)) });

  return (
    <>
      <Section title="Event flyer" note="Optional. Without one, your event gets a cover in its type's colours.">
        <FlyerPicker url={v.imageUrl} onChange={(imageUrl) => set({ imageUrl })} onBusy={setUploading} />
      </Section>

      <Section title="Who can come?" note="Public + code and Private events happen online; guests register with their name and email.">
        <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
          {ACCESS.map((a) => (
            <Pick key={a.value} title={a.title} body={a.body} on={v.access === a.value} onPress={() => set({ access: a.value })} />
          ))}
        </View>
        {v.access === "PRIVATE" ? (
          <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
            <Text style={styles.label}>Invite links</Text>
            <Pick
              title="A personal link for each guest (recommended)"
              body="You add guests' emails. Each link registers one person and can be cancelled or replaced."
              on={v.linkMode === "PERSONAL"}
              onPress={() => set({ linkMode: "PERSONAL" })}
            />
            <Pick
              title="One shared link for everyone"
              body="Easy to post in a group chat, but anyone it's forwarded to can register too. You can switch it off or replace it."
              on={v.linkMode === "SHARED"}
              onPress={() => set({ linkMode: "SHARED" })}
            />
          </View>
        ) : null}
      </Section>

      <Section title="About the event">
        <Field label="Event name" value={v.title} onChangeText={(title) => set({ title })} maxLength={120} placeholder="e.g. Freshers' Night" />
        <Field
          label="Description"
          value={v.description}
          onChangeText={(description) => set({ description })}
          maxLength={5000}
          multiline
          style={{ minHeight: 120, paddingTop: 12, textAlignVertical: "top" }}
          placeholder="What should guests expect? Dress code, lineup, rules…"
        />
        <View style={{ gap: space.sm }}>
          <Text style={styles.label}>Type</Text>
          <View style={styles.chips}>
            {CATEGORIES.map((c) => (
              <Chip key={c.value} label={c.label} active={v.category === c.value} onPress={() => set({ category: c.value })} />
            ))}
          </View>
        </View>
        {campuses.length > 1 ? (
          <View style={{ gap: space.sm }}>
            <Text style={styles.label}>Campus</Text>
            <View style={styles.chips}>
              {campuses.map((c) => (
                <Chip key={c.code} label={c.name} active={v.campus === c.code} onPress={() => set({ campus: c.code })} />
              ))}
            </View>
          </View>
        ) : null}
        {online ? null : <Field label="Venue" value={v.venue} onChangeText={(venue) => set({ venue })} maxLength={200} placeholder="e.g. Main Auditorium, Ago-Iwoye" />}
      </Section>

      <Section title="When" note="Nigerian time.">
        <DateTimeField label="Starts" value={v.startsAt} onChange={(startsAt) => set({ startsAt })} minimum={editing ? undefined : new Date()} />
        <DateTimeField
          label="Ends"
          value={v.endsAt}
          onChange={(endsAt) => set({ endsAt })}
          suggest={v.startsAt ? new Date(v.startsAt.getTime() + 4 * 3600e3) : null}
          minimum={v.startsAt ?? undefined}
          error={timesProblem}
          hint={v.startsAt && v.endsAt ? `Runs for ${duration(v.startsAt, v.endsAt)}. It leaves Look4Event's lists when it ends.` : undefined}
        />
        {editing && !online ? <Muted style={{ fontSize: 13 }}>Changing the date, time or venue emails everyone who has a ticket.</Muted> : null}
      </Section>

      {online ? (
        <>
          <Section title="Joining online">
            <Field
              label="Meeting link (you can add it later)"
              value={v.meetingUrl}
              onChangeText={(meetingUrl) => set({ meetingUrl })}
              maxLength={500}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="https://meet.google.com/…"
              hint="Google Meet, Zoom or Teams. Only registered guests see it, on their guest page."
            />
            <DateTimeField
              label="Registration closes (optional)"
              value={v.registrationClosesAt}
              onChange={(registrationClosesAt) => set({ registrationClosesAt })}
              suggest={v.startsAt}
              maximum={v.endsAt ?? undefined}
              optional
              hint="Leave empty to take guests until the event ends."
            />
            <Pick
              many
              title="Guests must log in to register"
              body="You'll know each email is really theirs. Leave it off to let people register with just their name and email: it's easier, and more people sign up."
              on={v.guestsNeedAccount}
              onPress={() => set({ guestsNeedAccount: !v.guestsNeedAccount })}
            />
          </Section>
          <Section title="Guests">
            <Field
              label="Most guests who can register"
              value={v.guestLimit}
              onChangeText={(t) => set({ guestLimit: digits(t) })}
              keyboardType="number-pad"
              hint={placesTaken > 0 ? `${placesTaken} registered so far, so it can't go below that.` : undefined}
            />
            <Field
              label="Price per guest (₦)"
              value={v.guestPrice}
              onChangeText={(t) => set({ guestPrice: digits(t) })}
              keyboardType="number-pad"
              editable={placesTaken === 0}
              style={placesTaken ? { opacity: 0.55 } : null}
              hint={
                placesTaken > 0
                  ? "Someone already has a place, so the price can't change."
                  : guestPrice > 0
                    ? `Guests pay ${naira(buyerPrice(guestPrice))}; you get ${naira(guestPrice)}. No hosting fee for paid events.`
                    : "Use 0 for a free event."
              }
            />
            {!noFee && guestPrice === 0 ? <OnlineFee guests={guests} feeDue={feeDue} paidKobo={fees.feePaidKobo} /> : null}
          </Section>
        </>
      ) : (
        <Section
          title="Ticket types"
          note={`Set the price to 0 for free tickets. You get the full price; buyers pay a ${SERVICE_FEE_PERCENT}% service fee on top.${editing ? " Once a ticket type has buyers, its price is locked and its quantity can't go below what's sold." : ""}`}
        >
          {v.tickets.map((t) => (
            <View key={t.key} style={styles.ticket}>
              <Field label="Name" value={t.name} onChangeText={(name) => setTicket(t.key, { name })} maxLength={60} />
              <View style={{ flexDirection: "row", gap: space.md }}>
                <View style={{ flex: 1 }}>
                  <Field label="Price (₦)" value={t.price} onChangeText={(text) => setTicket(t.key, { price: digits(text) })} keyboardType="number-pad" editable={t.taken === 0} style={t.taken ? { opacity: 0.55 } : null} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="How many" value={t.quantity} onChangeText={(text) => setTicket(t.key, { quantity: digits(text) })} keyboardType="number-pad" />
                </View>
              </View>
              <View style={styles.between}>
                <Muted style={{ flex: 1, fontSize: 13 }}>
                  {[inKobo(t.price) > 0 ? `Buyers pay ${naira(buyerPrice(inKobo(t.price)))}; you get ${naira(inKobo(t.price))}.` : "Free.", t.taken ? `${t.taken} sold or being paid for.` : ""].filter(Boolean).join(" ")}
                </Muted>
                {v.tickets.length > 1 && !t.taken ? (
                  <Pressable onPress={() => set({ tickets: v.tickets.filter((x) => x.key !== t.key) })} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${t.name || "this ticket type"}`}>
                    <Ionicons name="trash-outline" size={20} color={colors.danger} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
          {v.tickets.length < 10 ? (
            <Button
              title="Add a ticket type"
              variant="secondary"
              onPress={() => set({ tickets: [...v.tickets, { key: `new${nextKey.current++}`, name: "VIP", price: "5000", quantity: "20", taken: 0 }] })}
              icon={<Ionicons name="add" size={19} color={colors.ink} />}
              style={{ minHeight: 46 }}
            />
          ) : null}
          {payAfter ? (
            <Notice tone="warning">
              {`Free events cost ${money(feeDue)} to submit. You pay it next; ${autoApprove ? "then your event goes live." : "then an admin reviews your event. If it isn't approved, you can fix it and resubmit without paying again."}`}
            </Notice>
          ) : null}
          <Field
            label="Most tickets one person can get"
            value={v.maxPerUser}
            onChangeText={(t) => set({ maxPerUser: digits(t) })}
            keyboardType="number-pad"
            hint="Up to 50. For free events, a low number (like 2) stops one person claiming everything."
          />
        </Section>
      )}

      {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
      {topUp ? <Button title={`Pay ${money(topUp.amountKobo)}`} onPress={() => void payTopUp()} loading={action.busy === "topUp"} disabled={busy} /> : null}
      <Button
        title={
          uploading
            ? "Waiting for the flyer…"
            : editing
              ? `Save changes${payAfter ? ` and pay ${money(feeDue)}` : ""}`
              : payAfter
                ? `Continue to pay ${money(feeDue)}`
                : autoApprove
                  ? "Publish event"
                  : "Submit event for review"
        }
        variant={topUp ? "secondary" : "primary"}
        onPress={() => void save()}
        loading={action.busy === "save"}
        disabled={busy || uploading}
      />
    </>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card style={{ gap: space.lg }}>
      <View style={{ gap: 3 }}>
        <Title size={20}>{title}</Title>
        {note ? <Muted style={{ fontSize: 13, lineHeight: 18 }}>{note}</Muted> : null}
      </View>
      {children}
    </Card>
  );
}

/** What hosting a free online event costs, by its guest limit. */
function OnlineFee({ guests, feeDue, paidKobo }: { guests: number; feeDue: number; paidKobo: number }) {
  const range = (i: number) => (ONLINE_FEE_TIERS[i].upTo === Infinity ? `over ${ONLINE_FEE_TIERS[i - 1].upTo} guests` : `up to ${ONLINE_FEE_TIERS[i].upTo} guests`);
  const tier = ONLINE_FEE_TIERS.indexOf(onlineFeeTier(Math.max(1, guests)));
  const already = paidKobo === 0 ? "" : feeDue > 0 ? ` You've paid ${money(paidKobo)}; raising the limit this far costs ${money(feeDue)} more.` : " Already paid.";
  return (
    <Notice tone="info">
      <Text style={{ fontSize: 14, lineHeight: 20 }}>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 14 }}>{`Hosting fee: ${money(ONLINE_FEE_TIERS[tier].feeKobo)}`}</Text>
        {` for ${range(tier)}.${already}`}
      </Text>
      <Muted style={{ fontSize: 13, marginTop: 4 }}>{ONLINE_FEE_TIERS.map((t, i) => `${money(t.feeKobo)} ${range(i)}`).join(" · ")}</Muted>
    </Notice>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.semibold, fontSize: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  ticket: { gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.page },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
});
