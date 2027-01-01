import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { FormScreen } from "../components/FormScreen";
import { GetVerified } from "../components/GetVerified";
import { Sheet } from "../components/Sheet";
import { Button, Card, ErrorState, Field, Loading, Muted, Notice, Text, Title } from "../components/ui";
import { PinField, WithdrawalPin } from "../components/WithdrawalPin";
import { useAction } from "../hooks/useAction";
import { useApi } from "../hooks/useApi";
import { api, errorMessage } from "../lib/api";
import { organizerApi } from "../lib/organizer-api";
import type { Bank } from "../lib/organizer-types";
import { colors, fonts, radius, space } from "../theme";

/** Where withdrawals are paid: shows the account, and adds or changes it. */
export default function BankAccountScreen() {
  const { data, error, loading, refreshing, refresh, reload } = useApi(api.earnings);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  if (loading) return <Loading />;
  if (!data) return <ErrorState message={error ?? "Please try again."} onRetry={reload} />;
  const { account, pin, verification } = data;

  return (
    <FormScreen pull={{ refreshing, refresh }}>
      {saved ? <Notice tone="success">Bank account saved.</Notice> : null}
      {account && !editing ? (
        <>
          <Card style={{ gap: space.md }}>
            <View style={{ gap: 3 }}>
              <Title size={21}>{account.accountName}</Title>
              <Muted>{`${account.bankName} · ••••${account.last4}`}</Muted>
            </View>
            <View style={styles.line}>
              <Ionicons name="checkmark-circle" size={17} color={colors.accent} />
              <Text style={{ color: colors.accent, fontSize: 14 }}>Withdrawals are sent to this account</Text>
            </View>
            <Button
              title="Change"
              variant="secondary"
              onPress={() => {
                setSaved(false);
                setEditing(true);
              }}
              style={{ minHeight: 44 }}
            />
          </Card>
          {verification ? <GetVerified verification={verification} payouts onAsked={reload} /> : null}
        </>
      ) : !pin.set ? (
        <Card style={{ gap: space.md }}>
          <Title size={20}>Create your withdrawal PIN first</Title>
          <Muted>{`You'll need it to ${account ? "change" : "add"} your bank account.`}</Muted>
          <WithdrawalPin isSet={false} needsPassword={pin.needsPassword} onChanged={reload} />
        </Card>
      ) : (
        <BankForm
          onCancel={account ? () => setEditing(false) : undefined}
          onSaved={async () => {
            await reload();
            setSaved(true);
            setEditing(false);
          }}
        />
      )}
    </FormScreen>
  );
}

/** Choose the bank and type the number; the bank tells us whose account it is before anything is saved. */
function BankForm({ onSaved, onCancel }: { onSaved: () => Promise<void>; onCancel?: () => void }) {
  const banks = useApi(organizerApi.banks);
  const action = useAction();
  const [choosing, setChoosing] = useState(false);
  const [bank, setBank] = useState<Bank | null>(null);
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [lookup, setLookup] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const [pin, setPin] = useState("");
  const [attempt, setAttempt] = useState(0);

  // Look the name up as soon as there's a bank and 10 digits.
  useEffect(() => {
    setName("");
    setLookup({ busy: false, error: null });
    if (!bank || number.length !== 10) return;
    let stale = false;
    setLookup({ busy: true, error: null });
    organizerApi.accountName(bank.code, number).then(
      ({ accountName }) => {
        if (stale) return;
        setName(accountName);
        setLookup({ busy: false, error: null });
      },
      (err) => {
        if (!stale) setLookup({ busy: false, error: errorMessage(err) });
      },
    );
    return () => {
      stale = true;
    };
  }, [bank, number, attempt]);

  const save = async () => {
    const ok = await action.run("save", async () => {
      await organizerApi.savePayoutAccount(bank!.code, number, pin);
    });
    setPin("");
    if (ok) await onSaved();
  };
  const busy = action.busy !== null;

  return (
    <>
      <Card style={{ gap: space.lg }}>
        <View style={{ gap: 6 }}>
          <Text style={{ fontFamily: fonts.semibold, fontSize: 14 }}>Bank</Text>
          <Pressable
            onPress={() => setChoosing(true)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={bank ? `Bank: ${bank.name}. Change` : "Choose your bank"}
            style={({ pressed }) => [styles.select, pressed && { opacity: 0.7 }]}
          >
            <Text style={{ flex: 1, fontSize: 16, color: bank ? colors.ink : colors.muted }} numberOfLines={1}>
              {bank?.name ?? "Choose your bank"}
            </Text>
            <Ionicons name="chevron-down" size={18} color={colors.muted} />
          </Pressable>
        </View>
        <Field
          label="Account number"
          value={number}
          onChangeText={(t) => setNumber(t.replace(/\D/g, "").slice(0, 10))}
          keyboardType="number-pad"
          maxLength={10}
          placeholder="10 digits"
          autoComplete="off"
          editable={!busy}
        />
        {lookup.busy ? <Muted>Checking the account with the bank…</Muted> : null}
        {lookup.error ? (
          <View style={{ gap: space.sm }}>
            <Notice tone="danger">{lookup.error}</Notice>
            <Button title="Check again" variant="ghost" onPress={() => setAttempt(attempt + 1)} style={{ minHeight: 40 }} />
          </View>
        ) : null}
        {name ? (
          <>
            <View style={[styles.line, styles.found]}>
              <Ionicons name="checkmark-circle" size={19} color={colors.accent} />
              <Text style={{ flex: 1, fontFamily: fonts.semibold, color: colors.accent }}>{name}</Text>
            </View>
            <PinField label="Your withdrawal PIN" value={pin} onChange={setPin} editable={!busy} />
          </>
        ) : null}
        {action.error ? <Notice tone="danger">{action.error}</Notice> : null}
        <Button title="Save account" onPress={() => void save()} loading={busy} disabled={!name || pin.length !== 4} />
        {onCancel ? <Button title="Cancel" variant="ghost" onPress={onCancel} disabled={busy} style={{ minHeight: 40 }} /> : null}
      </Card>
      <Muted>
        Withdrawals are sent here. It must be in your name or your organization's. For your security, we email you when it changes and may call you before paying a new account.
      </Muted>
      <BankSheet
        open={choosing}
        banks={banks.data?.banks ?? []}
        loading={banks.loading}
        error={banks.error}
        onRetry={banks.reload}
        onClose={() => setChoosing(false)}
        onPick={(b) => {
          setBank(b);
          setChoosing(false);
        }}
      />
    </>
  );
}

/** As many banks as fit on a screen or two; typing finds the rest. */
const SHOWN = 40;

function BankSheet({
  open,
  banks,
  loading,
  error,
  onRetry,
  onClose,
  onPick,
}: {
  open: boolean;
  banks: Bank[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
  onPick: (bank: Bank) => void;
}) {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const found = wanted ? banks.filter((b) => b.name.toLowerCase().includes(wanted)) : banks;
  return (
    <Sheet open={open} title="Choose your bank" onClose={onClose}>
      {banks.length ? (
        <>
          <Field label="Find your bank" value={query} onChangeText={setQuery} placeholder="e.g. GTBank, Opay, Access" autoCorrect={false} />
          <View>
            {found.slice(0, SHOWN).map((b) => (
              <Pressable key={b.code} onPress={() => onPick(b)} accessibilityRole="button" style={({ pressed }) => [styles.bank, pressed && { opacity: 0.6 }]}>
                <Text style={{ fontSize: 16 }}>{b.name}</Text>
              </Pressable>
            ))}
          </View>
          {found.length > SHOWN ? <Muted>Type your bank's name to see more.</Muted> : null}
          {found.length === 0 ? <Muted>{`No bank matches “${query.trim()}”. Try part of its name.`}</Muted> : null}
        </>
      ) : loading ? (
        <Muted>Loading banks…</Muted>
      ) : (
        <>
          <Notice tone="danger">{error ?? "Couldn't load the list of banks."}</Notice>
          <Button title="Try again" variant="secondary" onPress={onRetry} />
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  found: { backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: space.md },
  select: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.paper,
    paddingHorizontal: space.md,
  },
  bank: { minHeight: 48, justifyContent: "center", borderBottomWidth: 1, borderBottomColor: colors.line },
});
