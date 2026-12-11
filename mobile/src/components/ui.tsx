import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { colors, fonts, radius, space } from "../theme";

/** Body text in Geist. */
export function Text({ style, ...props }: TextProps) {
  return <RNText {...props} style={[styles.text, style]} />;
}

/** Headlines in Fraunces. */
export function Title({ style, size = 26, ...props }: TextProps & { size?: number }) {
  return <RNText {...props} style={[styles.title, { fontSize: size, lineHeight: Math.round(size * 1.15) }, style]} />;
}

export function Muted({ style, ...props }: TextProps) {
  return <Text {...props} style={[styles.muted, style]} />;
}

type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Button({ title, onPress, variant = "primary", loading, disabled, icon, style, accessibilityLabel }: ButtonProps) {
  const off = disabled || loading;
  const v = buttonVariants[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.button, v.box, pressed && !off && { opacity: 0.85 }, off && { opacity: 0.5 }, style]}
    >
      {loading ? (
        <ActivityIndicator color={v.text.color} />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text style={[styles.buttonText, v.text]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const buttonVariants: Record<NonNullable<ButtonProps["variant"]>, { box: ViewStyle; text: TextStyle }> = {
  primary: { box: { backgroundColor: colors.brand }, text: { color: colors.white } },
  secondary: { box: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line }, text: { color: colors.ink } },
  ghost: { box: { backgroundColor: "transparent" }, text: { color: colors.brand } },
  danger: { box: { backgroundColor: colors.dangerSoft }, text: { color: colors.danger } },
};

type FieldProps = TextInputProps & { label: string; hint?: string; error?: string | null };

export function Field({ label, hint, error, style, ...props }: FieldProps) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor="#a39a8c"
        {...props}
        accessibilityLabel={label}
        style={[styles.input, error ? { borderColor: colors.danger } : null, style]}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : hint ? <Muted style={{ fontSize: 13 }}>{hint}</Muted> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Coloured message box. */
export function Notice({
  children,
  tone = "info",
  style,
}: {
  children: ReactNode;
  tone?: "info" | "success" | "warning" | "danger";
  style?: StyleProp<ViewStyle>;
}) {
  const t = noticeTones[tone];
  return (
    <View style={[styles.notice, { backgroundColor: t.bg }, style]}>
      {typeof children === "string" ? <Text style={{ color: t.fg, fontSize: 14, lineHeight: 20 }}>{children}</Text> : children}
    </View>
  );
}

export const noticeTones = {
  info: { bg: colors.sand, fg: colors.ink },
  success: { bg: colors.accentSoft, fg: colors.accent },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
} as const;

export function Badge({ label, tone = "info" }: { label: string; tone?: keyof typeof noticeTones | "brand" | "hot" }) {
  const t =
    tone === "brand"
      ? { bg: colors.brandSoft, fg: colors.brandDark }
      : tone === "hot"
        ? { bg: colors.hotSoft, fg: colors.hot }
        : noticeTones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Text style={[styles.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[styles.chip, active && { backgroundColor: colors.ink, borderColor: colors.ink }]}
    >
      <Text style={[styles.chipText, active && { color: colors.paper }]}>{label}</Text>
    </Pressable>
  );
}

/** Full-screen states. */
export function Loading({ label }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.brand} size="large" />
      {label ? <Muted style={{ marginTop: space.md }}>{label}</Muted> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.center}>
      <Title size={22} style={{ textAlign: "center" }}>
        Something went wrong
      </Title>
      <Muted style={{ textAlign: "center", marginTop: space.sm }}>{message}</Muted>
      {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} style={{ marginTop: space.lg }} /> : null}
    </View>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={[styles.center, { paddingVertical: 48 }]}>
      <Title size={22} style={{ textAlign: "center" }}>
        {title}
      </Title>
      {body ? <Muted style={{ textAlign: "center", marginTop: space.sm, maxWidth: 300 }}>{body}</Muted> : null}
      {action ? <View style={{ marginTop: space.lg }}>{action}</View> : null}
    </View>
  );
}

export function SectionTitle({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.section, style]}>{children}</Text>;
}

export const styles = StyleSheet.create({
  text: { fontFamily: fonts.body, color: colors.ink, fontSize: 15 },
  title: { fontFamily: fonts.display, color: colors.ink, letterSpacing: -0.3 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  button: {
    minHeight: 50,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { fontFamily: fonts.semibold, fontSize: 16 },
  label: { fontFamily: fonts.semibold, fontSize: 14 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.paper,
    paddingHorizontal: space.md,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  fieldError: { color: colors.danger, fontSize: 13 },
  card: {
    backgroundColor: colors.paper,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.lg,
  },
  notice: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.md },
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start" },
  badgeText: { fontFamily: fonts.semibold, fontSize: 12 },
  chip: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipText: { fontFamily: fonts.medium, fontSize: 14 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl, backgroundColor: colors.page },
  section: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: "uppercase",
    color: colors.muted,
    marginBottom: space.sm,
  },
});
