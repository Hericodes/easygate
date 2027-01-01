import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";
import type { FoundItems, FoundTicket } from "../lib/types";
import { colors, fonts, radius, space } from "../theme";
import { useGuestPage } from "./GuestRegister";
import { Badge, Button, Card, Field, Muted, Notice, Text, Title } from "./ui";

const STATUS: Record<FoundTicket["status"], { label: string; tone: "success" | "info" | "danger" }> = {
  valid: { label: "Valid", tone: "success" },
  used: { label: "Used", tone: "info" },
  refunded: { label: "Refunded", tone: "danger" },
};

const hasSomething = (f: FoundItems | null) => Boolean(f && (f.tickets.length || f.guestPath));

/**
 * "Find my ticket" on an event page. Logged in with something for this event (`mine`): shows it. Otherwise: an email,
 * then the 6-digit code sent to it, then the tickets with their QR codes.
 */
export function FindMyTicket({ slug, online, mine }: { slug: string; online: boolean; mine: FoundItems | null }) {
  const router = useRouter();
  const openGuestPage = useGuestPage();
  const { user } = useAuth();
  const [step, setStep] = useState<"closed" | "email" | "code" | "found">("closed");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [found, setFound] = useState<FoundItems | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const thing = online ? "registration" : "ticket";
  const own = step === "closed" && hasSomething(mine);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const send = (again = false) =>
    run(async () => {
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error("Enter a valid email address");
      await api.sendFindCode(slug, email.trim());
      setCode("");
      setStep("code");
      if (again) setNote("New code sent.");
    });

  const check = () =>
    run(async () => {
      setFound(await api.findTickets(slug, email.trim(), code));
      setStep("found");
    });

  const shown = own ? mine : step === "found" ? found : null;

  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Title size={20}>{own ? (online ? "Your registration" : "Your tickets") : `Find my ${thing}`}</Title>
          {step === "closed" ? (
            <Muted style={{ marginTop: 2 }}>
              {own
                ? "Here's what you have for this event."
                : user
                  ? `Got a ${thing} with another email? Find it here.`
                  : `Already have a ${thing}? See it here without logging in.`}
            </Muted>
          ) : null}
        </View>
        {step === "closed" && !own ? (
          <Button title="Find it" variant="secondary" onPress={() => setStep("email")} style={{ minHeight: 42 }} />
        ) : null}
      </View>

      {step === "email" ? (
        <>
          <Field
            label="The email you used"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            autoComplete="email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            maxLength={200}
            returnKeyType="send"
            onSubmitEditing={() => send()}
            hint="We'll email you a 6-digit code to prove it's your email. This keeps your ticket safe."
          />
          <Button title="Send me a code" onPress={() => send()} loading={busy} />
        </>
      ) : null}

      {step === "code" ? (
        <>
          <Notice>{`We've emailed ${email.trim()}. If it has a ${thing} for this event, the email has a 6-digit code; if not, it tells you so. It can take a minute; check spam too.`}</Notice>
          <Field
            label="Code"
            value={code}
            onChangeText={(t) => setCode(t.replace(/\D/g, ""))}
            placeholder="000000"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={6}
            style={styles.code}
          />
          <Button title={`Show my ${thing}`} onPress={check} loading={busy} disabled={code.length !== 6} />
          <View style={{ flexDirection: "row", gap: space.lg }}>
            <LinkText text="Send a new code" onPress={() => send(true)} />
            <LinkText
              text="Use another email"
              onPress={() => {
                setStep("email");
                setError(null);
                setNote(null);
              }}
            />
          </View>
        </>
      ) : null}

      {shown?.guestPath ? <Button title="Open my guest page" onPress={() => openGuestPage(shown.guestPath!)} /> : null}
      {shown?.tickets.map((t) =>
        own ? (
          <Pressable
            key={t.code}
            style={styles.ticket}
            onPress={() => router.push({ pathname: "/ticket/[code]", params: { code: t.code } })}
            accessibilityRole="link"
            accessibilityLabel={`${t.typeName} ticket. View it`}
          >
            <Badge {...STATUS[t.status]} />
            <Text style={{ flex: 1, fontFamily: fonts.semibold }} numberOfLines={1}>
              {t.typeName}
            </Text>
            <Text style={styles.link}>View</Text>
          </Pressable>
        ) : (
          <View key={t.code} style={styles.ticket}>
            {t.qr ? (
              <Image source={{ uri: t.qr }} style={styles.qr} accessibilityLabel={`QR code for ticket ${t.code}`} />
            ) : (
              <View style={[styles.qr, { alignItems: "center", justifyContent: "center" }]}>
                <Muted style={{ fontSize: 12 }}>No QR</Muted>
              </View>
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Badge {...STATUS[t.status]} />
              <Text style={{ fontFamily: fonts.semibold }}>{t.typeName}</Text>
              <Muted style={{ fontSize: 12 }}>{t.code}</Muted>
              {t.status === "valid" ? <Muted style={{ fontSize: 12 }}>Show this QR code at the gate.</Muted> : null}
            </View>
          </View>
        ),
      )}
      {step === "found" && !hasSomething(found) ? <Muted>There's nothing for this event on {email.trim()} any more.</Muted> : null}
      {step === "found" && hasSomething(found) && !user ? (
        <Muted style={{ fontSize: 13 }}>
          Take a screenshot of it, or <Text style={styles.link} onPress={() => router.push("/signup")}>create an account</Text> with {email.trim()} to keep it in My
          tickets.
        </Muted>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {note ? <Notice tone="success">{note}</Notice> : null}
    </Card>
  );
}

function LinkText({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button">
      <Text style={styles.link}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  code: { textAlign: "center", fontFamily: fonts.bold, fontSize: 22, letterSpacing: 8 },
  ticket: { flexDirection: "row", alignItems: "center", gap: space.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: space.md },
  qr: { width: 112, height: 112, borderRadius: radius.sm, backgroundColor: colors.white },
  link: { color: colors.brandDark, fontFamily: fonts.semibold, textDecorationLine: "underline", fontSize: 14 },
});
