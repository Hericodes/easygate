import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebPage } from "../../components/WebPage";
import { Button, Muted, Notice, Title } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { checkoutUrl } from "../../lib/checkout";
import { money, plural } from "../../lib/format";
import { isOurSite, isPaymentReturn, splitUrl } from "../../lib/links";
import type { OrderStatusResponse } from "../../lib/types";
import { colors, space } from "../../theme";

type Order = OrderStatusResponse["order"];

const POLL_EVERY_MS = 2000;
const POLL_FOR_MS = 60_000;

/**
 * Shows the checkout (Avenz Lab's payment hub, then Paystack) inside the app. When it sends the buyer back to
 * Look4Event, the page closes and we check the order until it's paid or failed. Checking runs only while the app is
 * on screen, and each return to the app starts a fresh minute of it.
 */
export default function PaymentScreen() {
  const { reference = "" } = useLocalSearchParams<{ reference: string }>();
  const url = checkoutUrl(reference); // null if the app was restarted since: then we only check the order
  const router = useRouter();
  const navigation = useNavigation();
  const [order, setOrder] = useState<Order | null>(null);
  const [phase, setPhase] = useState<"paying" | "checking" | "gave-up">(url ? "paying" : "checking");
  const [cancelled, setCancelled] = useState(false);
  const [host, setHost] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deadline = useRef(Date.now() + POLL_FOR_MS);
  const returned = useRef(false);
  const headerHeight = useHeaderHeight();

  const done = order && order.status !== "PENDING";

  const startChecking = useCallback(() => {
    deadline.current = Date.now() + POLL_FOR_MS;
    setPhase("checking");
  }, []);

  const openCheckout = useCallback(() => {
    returned.current = false;
    setError(null);
    setPhase("paying");
  }, []);

  /** The checkout is done. Our website checks the payment with Avenz Lab (or frees the seats), then we read the order. */
  const finish = useCallback(
    async (returnUrl: string) => {
      if (returned.current) return;
      returned.current = true;
      setCancelled(/[?&]status=cancelled(&|$)/.test(returnUrl));
      startChecking();
      if (!isPaymentReturn(returnUrl)) return; // the website already did it and moved on to another page
      // If this fails, the payment still gets confirmed by Avenz Lab's own message to the website.
      await fetch(returnUrl).catch(() => undefined);
    },
    [startChecking],
  );

  const confirmClose = useCallback(() => {
    Alert.alert("Leave the payment?", "If you've already paid, your tickets will still arrive. If not, you can open the payment again.", [
      { text: "Keep paying", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: startChecking },
    ]);
  }, [startChecking]);

  // Android's back button: ask first while paying, instead of dropping the payment.
  const paying = phase === "paying" && !done;
  useEffect(() => {
    if (!paying) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmClose();
      return true;
    });
    return () => sub.remove();
  }, [paying, confirmClose]);

  // While paying, a close button replaces the back arrow; afterwards the arrow comes back.
  useLayoutEffect(() => {
    navigation.setOptions({
      title: paying ? "Pay securely" : "Payment",
      headerBackVisible: !paying,
      headerLeft: paying
        ? () => (
            <Pressable onPress={confirmClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close payment" style={styles.close}>
              <Ionicons name="close" size={26} color={colors.ink} />
            </Pressable>
          )
        : undefined,
    });
  }, [navigation, paying, confirmClose]);

  // Coming back to the app restarts the checks (but leaves an open checkout alone, e.g. after approving in a bank app).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !done && !paying) startChecking();
    });
    return () => sub.remove();
  }, [done, paying, startChecking]);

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

  if (paying && url) {
    return (
      <SafeAreaView style={{ flex: 1 }} edges={["bottom"]}>
        {host ? (
          <View style={styles.host}>
            <Ionicons name="lock-closed" size={12} color={colors.muted} />
            <Muted style={{ fontSize: 12 }} numberOfLines={1}>
              {host}
            </Muted>
          </View>
        ) : null}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
          <WebPage
            url={url}
            onOpen={(next) => {
              if (!isPaymentReturn(next)) return true;
              void finish(next);
              return false;
            }}
            onPage={(page) => {
              // In case the phone opened our return page without asking first.
              if (isOurSite(page) && !splitUrl(page)!.path.startsWith("/checkout/")) void finish(page);
              else setHost(splitUrl(page)?.host ?? null);
            }}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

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
          refund ? "You're being refunded" : cancelled ? "Payment cancelled" : order.status === "EXPIRED" ? "Your seat hold ran out" : "Payment didn't go through"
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
            Checking your payment…
          </Title>
          <Muted style={{ textAlign: "center" }}>
            This usually takes a few seconds. Please keep the app open.
          </Muted>
          {url ? <Button title="Open the payment page again" variant="secondary" onPress={openCheckout} /> : null}
        </>
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Muted style={{ textAlign: "center", fontSize: 12 }}>Reference: {reference}</Muted>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  close: { marginRight: space.md },
  host: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingBottom: space.sm, paddingHorizontal: space.lg },
});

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
