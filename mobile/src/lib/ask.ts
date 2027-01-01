import { Alert } from "react-native";

/** Asks "are you sure?" and waits for the answer. Closing the question is a no. */
export const ask = (title: string, message: string, yes: string, { danger = true, no = "Cancel" }: { danger?: boolean; no?: string } = {}) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: no, style: "cancel", onPress: () => resolve(false) },
        { text: yes, style: danger ? "destructive" : "default", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
