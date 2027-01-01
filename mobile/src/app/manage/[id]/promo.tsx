import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { DateTimeField } from "../../../components/DateTimeField";
import { Pick } from "../../../components/Pick";
import { SmallButton } from "../../../components/SmallButton";
import { Toast } from "../../../components/Toast";
import { ToolPage } from "../../../components/ToolPage";
import { Badge, Button, Card, Chip, Field, Muted, Notice, Text, Title } from "../../../components/ui";
import { useAction } from "../../../hooks/useAction";
import { useEventTool } from "../../../hooks/useEventTool";
import { ask } from "../../../lib/ask";
import { eventDate, money, plural } from "../../../lib/format";
import { organizerApi } from "../../../lib/organizer-api";
import type { PromoCode } from "../../../lib/organizer-types";
import { SERVICE_FEE_PERCENT } from "../../../lib/pricing";
import { copyText } from "../../../lib/share";
import { colors, fonts, space } from "../../../theme";

type PaidType = { id: string; name: string };
type NewCode = Parameters<typeof organizerApi.addPromoCode>[1];

/** Discount codes for the event's paid tickets. Buyers type the code at checkout. */
export default function PromoCodesScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const tool = useEventTool(id, organizerApi.promoCodes);
  const action = useAction();
  const [adding, setAdding] = useState(false);

  /** Every change answers with the codes as they are now. */
  const change = (key: string, send: () => Promise<{ codes: PromoCode[] }>) =>
    action.run(key, async () => {
      const data = await send();
      tool.setData((now) => now && { ...now, data });
    });

  return (
    <ToolPage tool={tool} intro="Give buyers a discount, e.g. EARLYBIRD for 20% off. Buyers type the code at checkout. The discount comes off your ticket price.">
      {({ codes }, { event, ended }) => {
        const paid = event.ticketTypes.filter((t) => t.priceKobo > 0);
        if (!paid.length) return <Notice>Promo codes are for paid tickets, and this event's tickets are all free.</Notice>;
        if (event.cancelledAt || ended) return <Notice>{`This event is ${event.cancelledAt ? "cancelled" : "over"}, so its promo codes can't be used any more.`}</Notice>;
        return (
          <>
            {adding ? (
              <NewCodeForm
                paidTypes={paid}
                busy={action.busy !== null}
                onSave={async (code) => {
                  if (await change("add", () => organizerApi.addPromoCode(id, code))) setAdding(false);
                }}
                onCancel={() => setAdding(false)}
              />
            ) : (
              <Button title="New code" onPress={() => setAdding(true)} icon={<Ionicons name="add" size={20} color={colors.white} />} />
            )}
            <Toast action={action} />
            {codes.length === 0 && !adding ? <Muted style={{ textAlign: "center" }}>No codes yet.</Muted> : null}
            {codes.map((c) => (
              <CodeCard
                key={c.id}
                code={c}
                types={paid}
                busy={action.busy !== null}
                onSwitch={() => change(c.id, () => organizerApi.switchPromoCode(id, c.id, !c.active))}
                onDelete={async () => {
                  if (await ask(`Delete ${c.code}?`, "Nobody has used it yet.", "Delete")) await change(c.id, () => organizerApi.deletePromoCode(id, c.id));
                }}
              />
            ))}
          </>
        );
      }}
    </ToolPage>
  );
}

function CodeCard({ code: c, types, busy, onSwitch, onDelete }: { code: PromoCode; types: PaidType[]; busy: boolean; onSwitch: () => void; onDelete: () => void }) {
  const over = c.endsAt !== null && new Date(c.endsAt).getTime() <= Date.now();
  const usedUp = c.maxUses !== null && c.used >= c.maxUses;
  const status = !c.active ? "Paused" : over ? "Ended" : usedUp ? "Used up" : "Active";
  const works = c.ticketTypeIds.length ? c.ticketTypeIds.map((t) => types.find((p) => p.id === t)?.name ?? "Removed ticket").join(", ") : "All paid tickets";
  return (
    <Card style={{ gap: space.md }}>
      <View style={styles.between}>
        <Title size={19} style={{ flex: 1, letterSpacing: 0.5 }} selectable>
          {c.code}
        </Title>
        <Badge label={status} tone={status === "Active" ? "success" : "info"} />
      </View>
      <View style={{ gap: 3 }}>
        <Text style={{ fontFamily: fonts.medium }}>{`${c.percentOff ? `${c.percentOff}%` : money(c.amountOffKobo ?? 0)} off · ${works}`}</Text>
        <Muted style={{ fontSize: 13 }}>
          {[
            `${c.used.toLocaleString("en")}${c.maxUses === null ? "" : ` / ${c.maxUses.toLocaleString("en")}`} used`,
            c.discountGivenKobo > 0 ? `${money(c.discountGivenKobo)} off given` : "",
            c.endsAt ? `${over ? "ended" : "until"} ${eventDate(c.endsAt)}` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </Muted>
      </View>
      <View style={styles.buttons}>
        <SmallButton icon="copy-outline" title="Copy" doneTitle="Copied" onPress={() => copyText(c.code)} label={`Copy ${c.code}`} />
        <SmallButton icon={c.active ? "pause-outline" : "play-outline"} title={c.active ? "Pause" : "Turn on"} onPress={onSwitch} disabled={busy} label={`${c.active ? "Pause" : "Turn on"} ${c.code}`} />
        {c.used === 0 ? <SmallButton icon="trash-outline" title="Delete" danger onPress={onDelete} disabled={busy} label={`Delete ${c.code}`} /> : null}
      </View>
    </Card>
  );
}

function NewCodeForm({ paidTypes, busy, onSave, onCancel }: { paidTypes: PaidType[]; busy: boolean; onSave: (code: NewCode) => void; onCancel: () => void }) {
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "naira">("percent");
  const [value, setValue] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [endsAt, setEndsAt] = useState<Date | null>(null);
  const [types, setTypes] = useState(paidTypes.map((t) => t.id));
  const number = (text: string) => text.replace(/\D/g, "").slice(0, 7);
  const tooMuch = kind === "percent" && Number(value) > 90;

  return (
    <Card style={{ gap: space.lg }}>
      <Field
        label="Code"
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
        maxLength={20}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder="EARLYBIRD"
        hint="3 to 20 letters, numbers or dashes."
      />
      <View style={{ gap: space.sm }}>
        <Text style={{ fontFamily: fonts.semibold, fontSize: 14 }}>Discount</Text>
        <View style={{ flexDirection: "row", gap: space.sm }}>
          <Chip label="% off" active={kind === "percent"} onPress={() => setKind("percent")} />
          <Chip label="₦ off" active={kind === "naira"} onPress={() => setKind("naira")} />
        </View>
      </View>
      <Field
        label={kind === "percent" ? "Percent off (up to 90)" : "Naira off each ticket"}
        value={value}
        onChangeText={(t) => setValue(number(t))}
        keyboardType="number-pad"
        placeholder={kind === "percent" ? "20" : "500"}
        error={tooMuch ? "The most is 90%" : null}
      />
      <Field
        label="Uses (optional)"
        value={maxUses}
        onChangeText={(t) => setMaxUses(number(t))}
        keyboardType="number-pad"
        placeholder="No limit"
        hint="Counted per ticket, e.g. 50 = the first 50 tickets."
      />
      <DateTimeField label="Ends (optional)" value={endsAt} onChange={setEndsAt} minimum={new Date()} optional />
      {paidTypes.length > 1 ? (
        <View style={{ gap: space.sm }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14 }}>Works on</Text>
          {paidTypes.map((t) => {
            const on = types.includes(t.id);
            return <Pick key={t.id} many title={t.name} on={on} onPress={() => setTypes(on ? types.filter((x) => x !== t.id) : [...types, t.id])} />;
          })}
        </View>
      ) : null}
      <Muted style={{ fontSize: 13 }}>{`A code never takes more than 90% off a ticket. Buyers pay the ${SERVICE_FEE_PERCENT}% service fee on the discounted price, and you get the discounted price.`}</Muted>
      <Button
        title="Create code"
        onPress={() => onSave({ code, kind, value, maxUses: maxUses || null, endsAt: endsAt?.toISOString() ?? null, ticketTypeIds: types })}
        loading={busy}
        disabled={code.length < 3 || !Number(value) || tooMuch || !types.length}
      />
      <Button title="Cancel" variant="ghost" onPress={onCancel} disabled={busy} style={{ minHeight: 40 }} />
      {types.length ? null : <Muted style={{ fontSize: 13 }}>{`Choose at least one of the ${plural(paidTypes.length, "ticket type")}.`}</Muted>}
    </Card>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
