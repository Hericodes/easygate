import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, ScrollView, View } from "react-native";
import { Button, Muted, Notice, Title } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { money, plural } from "../../lib/format";
import type { OrderStatusResponse } from "../../lib/types";
import { colors, space } from "../../theme";

type Order = OrderStatusResponse["order"];

const POLL_EVERY_MS = 2000;
const POLL_FOR_MS = 60_000;

/**
 * Opens the checkout (Avenz Lab's payment hub) in the in-app browser, then checks the order until it's paid or failed.
 * Polling runs only while the app is on screen: on Android the browser opens on top without
 * telling us when it closes, so each return to the app starts a fresh minute of checking.
 */
export default function PaymentScreen() {
  const { reference = "", url } = useLocalSearchParams<{ reference: string; url?: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [phase, setPhase] = useState<"paying" | "checking" | "gave-up">("paying");
  const [error, setError] = useState<string | null>(null);
  const deadline = useRef(0);
  const opened = useRef(false);

  const done = order && order.status !== "PENDING";

  const startChecking = useCallback(() => {
    deadline.current = Date.now() + POLL_FOR_MS;
    setPhase("checking");
  }, []);

  const openCheckout = useCallback(async () => {
    if (!url) return startChecking();
    setPhase("paying");
    try {
      await WebBrowser.openBrowserAsync(url, { dismissButtonStyle: "close" });
    } catch {
      setError("Couldn't open the payment page. Try again.");
    }
    // iOS: the browser was closed. Android: it just opened; checking pauses while it's in front.
    startChecking();
  }, [url, startChecking]);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void openCheckout();
  }, [openCheckout]);

  // Coming back to the app (e.g. closing the browser on Android) restarts the checks.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !done) startChecking();
    });
    return () => sub.remove();
  }, [done, startChecking]);

  useEffect(() => {
    if (phase !== "checking" || done) return;
    let stopped = false;
    const tick = async () => {
      if (AppState.currentState !== "active") return;
      try {
        const { order: fresh } = await api.order(reference);
        if (stopped) return;
        setOrder(fresh);
        setError(null);
        if (fresh.status !== "PENDING") return;
      } catch (err) {
        if (!stopped) setError(errorMessage(err));
      }
      if (Date.now() > deadline.current) setPhase("gave-up");
    };
    void tick();
    const timer = setInterval(tick, POLL_EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [phase, done, reference]);

  const goToTickets = () => {
    if (router.canDismiss()) router.dismissAll();
    router.navigate("/tickets");
  };

  if (order?.status === "PAID") {
    return (
      <Result icon="checkmark-circle" color={colors.accent} title="Payment confirmed">
        <Muted style={{ textAlign: "center" }}>
          {plural(order.quantity, "ticket")} for {order.event.title} ({money(order.amountKobo)}). They're in My tickets now.
        </Muted>
        <Button title="See my tickets" onPress={goToTickets} />
      </Result>
    );
  }

  if (order && order.status !== "PENDING") {
    const refund = order.status === "REFUND_PENDING" || order.status === "REFUNDED";
    return (
      <Result
        icon={refund ? "return-down-back" : "close-circle"}
        color={refund ? colors.warning : colors.danger}
        title={
          refund ? "You're being refunded" : order.status === "EXPIRED" ? "Your seat hold ran out" : "Payment didn't go through"
        }
      >
        <Muted style={{ textAlign: "center" }}>
          {refund
            ? (order.refundReason ?? "We couldn't issue your tickets, so your payment is being refunded.") +
              (order.status === "REFUNDED" ? " The refund has been sent." : " Refunds usually take a few working days.")
            : order.status === "EXPIRED"
              ? "We hold seats for 15 minutes while you pay. You haven't been charged. Pick your tickets again to start over."
              : "You haven't been charged for any tickets. You can try again from the event page."}
        </Muted>
        <Button title="Back to the event" variant="secondary" onPress={() => router.back()} />
      </Result>
    );
  }

  const holdOpen = !order?.expiresAt || new Date(order.expiresAt).getTime() > Date.now();

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, flexGrow: 1, justifyContent: "center" }}>
      {phase === "gave-up" ? (
        <>
          <Title size={26} style={{ textAlign: "center" }}>
            Still processing
          </Title>
          <Muted style={{ textAlign: "center" }}>
            We haven't heard back about your payment yet. If you paid, your tickets will appear in My tickets as soon as the
            payment is confirmed. If you didn't finish paying, your seats are held until the 15 minutes run out.
          </Muted>
          <Button title="Check again" onPress={startChecking} />
          {holdOpen && url ? <Button title="Open the payment page again" variant="secondary" onPress={openCheckout} /> : null}
          <Button title="Go to My tickets" variant="ghost" onPress={goToTickets} />
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={colors.brand} />
          <Title size={24} style={{ textAlign: "center" }}>
            {phase === "paying" ? "Finish paying in the browser" : "Checking your payment…"}
          </Title>
          <Muted style={{ textAlign: "center" }}>
            {phase === "paying"
              ? "When you've paid, close the browser to come back here."
              : "This usually takes a few seconds. Please keep the app open."}
          </Muted>
          {url ? <Button title="Open the payment page again" variant="secondary" onPress={openCheckout} /> : null}
        </>
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Muted style={{ textAlign: "center", fontSize: 12 }}>Reference: {reference}</Muted>
    </ScrollView>
  );
}

function Result({
  icon,
  color,
  title,
  children,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  color: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, flexGrow: 1, justifyContent: "center" }}>
      <View style={{ alignItems: "center" }}>
        <Ionicons name={icon} size={72} color={color} />
      </View>
      <Title size={26} style={{ textAlign: "center" }}>
        {title}
      </Title>
      {children}
    </ScrollView>
  );
}
