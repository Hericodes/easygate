import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** True if the phone is set to reduce motion: no falling snow, moving strips or self-turning flyers. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let gone = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => !gone && setReduced(on))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      gone = true;
      sub.remove();
    };
  }, []);
  return reduced;
}
