import { useState } from "react";
import { api, errorMessage } from "../lib/api";
import { Button, Field, Muted, Notice } from "./ui";

/** A 4-digit PIN box with hidden digits. */
export function PinField({ label, value, onChange, editable }: { label: string; value: string; onChange: (v: string) => void; editable?: boolean }) {
  return (
    <Field
      label={label}
      value={value}
      onChangeText={(t) => onChange(t.replace(/\D/g, "").slice(0, 4))}
      keyboardType="number-pad"
      secureTextEntry
      maxLength={4}
      autoComplete="off"
      textContentType="none"
      editable={editable}
    />
  );
}

/** Creates, changes or resets the withdrawal PIN. Resetting uses a code sent to the organizer's email. */
export function WithdrawalPin({ isSet, needsPassword, onChanged }: { isSet: boolean; needsPassword: boolean; onChanged: () => Promise<void> }) {
  const [mode, setMode] = useState<"change" | "reset" | null>(null);
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const open = (next: "change" | "reset" | null) => {
    setMode(next);
    setError(null);
    setDone(null);
    setPassword("");
    setCurrent("");
    setCode("");
    setPin("");
    setAgain("");
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await task();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const forgot = () =>
    run(async () => {
      const { sentTo: to } = await api.sendPinResetCode();
      open("reset");
      setSentTo(to);
    });

  const save = () =>
    run(async () => {
      if (pin !== again) throw new Error("The two PINs don't match");
      await api.savePin(pin, !isSet ? (needsPassword ? { password } : {}) : mode === "reset" ? { code } : { currentPin: current });
      open(null);
      setDone("PIN saved. You'll need it for every withdrawal.");
      await onChanged();
    });

  const messages = (
    <>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {done ? <Notice tone="success">{done}</Notice> : null}
    </>
  );

  if (isSet && !mode) {
    return (
      <>
        <Muted>Your PIN is on. We ask for it on every withdrawal and every bank account change.</Muted>
        {messages}
        <Button title="Change PIN" variant="ghost" onPress={() => open("change")} disabled={busy} />
        <Button title="Forgot PIN" variant="ghost" onPress={() => void forgot()} loading={busy} />
      </>
    );
  }

  const proofMissing = !isSet ? needsPassword && !password : mode === "reset" ? code.length !== 6 : current.length !== 4;
  return (
    <>
      {!isSet ? (
        <Muted>Create a 4-digit PIN. We ask for it on every withdrawal and every bank account change, so your money stays safe if someone gets into your account.</Muted>
      ) : null}
      {!isSet && needsPassword ? (
        <Field
          label="Your Look4Event password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          editable={!busy}
        />
      ) : null}
      {isSet && mode === "change" ? <PinField label="PIN you use now" value={current} onChange={setCurrent} editable={!busy} /> : null}
      {isSet && mode === "reset" ? (
        <Field
          label={`6-digit code sent to ${sentTo}`}
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          editable={!busy}
        />
      ) : null}
      <PinField label="New 4-digit PIN" value={pin} onChange={setPin} editable={!busy} />
      <PinField label="Type it again" value={again} onChange={setAgain} editable={!busy} />
      {messages}
      <Button
        title={isSet ? "Save new PIN" : "Create PIN"}
        onPress={() => void save()}
        loading={busy}
        disabled={pin.length !== 4 || again.length !== 4 || proofMissing}
      />
      {isSet ? <Button title="Cancel" variant="ghost" onPress={() => open(null)} disabled={busy} /> : null}
    </>
  );
}
