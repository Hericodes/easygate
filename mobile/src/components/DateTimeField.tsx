import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, View } from "react-native";
import { dateParts, lagosTime } from "../lib/format";
import { colors, space } from "../theme";
import { InlineDatePicker, openDateDialogs } from "./DatePicker";
import { Sheet } from "./Sheet";
import { Button, Muted, Text, styles as ui } from "./ui";

/** "Sat 12 Dec 2026, 8:00 pm" */
const inFull = (d: Date) => {
  const p = dateParts(d);
  return `${p.weekday} ${p.day} ${p.month} ${p.year}, ${p.time}`;
};

/** A date and time in Lagos time, picked with the phone's own calendar. `suggest` is where the calendar opens when it's empty. */
export function DateTimeField({
  label,
  value,
  onChange,
  suggest,
  minimum,
  maximum,
  optional,
  hint,
  error,
  disabled,
}: {
  label: string;
  value: Date | null;
  onChange: (value: Date | null) => void;
  suggest?: Date | null;
  minimum?: Date;
  maximum?: Date;
  /** Shows a cross to empty it again. */
  optional?: boolean;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<Date | null>(null); // iPhone: what the open sheet shows
  const start = value ?? suggest ?? lagosTime(1, 18);

  const open = () => {
    Keyboard.dismiss();
    if (Platform.OS === "android") openDateDialogs({ value: start, minimum, maximum, onPick: onChange });
    else setDraft(start);
  };

  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.label}>{label}</Text>
      <View>
        <Pressable
          onPress={open}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${value ? inFull(value) : "not set"}`}
          style={[ui.input, styles.box, error ? { borderColor: colors.danger } : null, disabled && { opacity: 0.5 }]}
        >
          <Ionicons name="calendar-outline" size={19} color={colors.muted} />
          <Text style={{ flex: 1, fontSize: 16, color: value ? colors.ink : "#a39a8c" }} numberOfLines={1}>
            {value ? inFull(value) : "Choose the date and time"}
          </Text>
        </Pressable>
        {optional && value && !disabled ? (
          <Pressable onPress={() => onChange(null)} style={styles.clear} accessibilityRole="button" accessibilityLabel={`Clear ${label}`}>
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={ui.fieldError}>{error}</Text> : hint ? <Muted style={{ fontSize: 13 }}>{hint}</Muted> : null}
      <Sheet open={draft !== null} title={label} onClose={() => setDraft(null)}>
        {draft ? (
          <>
            <InlineDatePicker value={draft} minimum={minimum} maximum={maximum} onPick={setDraft} />
            <Button
              title="Done"
              onPress={() => {
                onChange(draft);
                setDraft(null);
              }}
            />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingRight: 44 },
  clear: { position: "absolute", right: 0, top: 0, bottom: 0, width: 44, alignItems: "center", justifyContent: "center" },
});
