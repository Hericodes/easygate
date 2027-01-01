import { useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef } from "react";

/** Loads a screen's data again each time it comes back into view. */
export function useReloadOnFocus(reload: () => Promise<void>) {
  const navigation = useNavigation();
  // A screen that opens in view has just been loaded by useApi. One that opens underneath another is seen later.
  const justLoaded = useRef(false);

  useEffect(() => {
    justLoaded.current = navigation.isFocused();
    return navigation.addListener("blur", () => {
      justLoaded.current = false;
    });
  }, [navigation]);

  useFocusEffect(
    useCallback(() => {
      if (justLoaded.current) justLoaded.current = false;
      else void reload();
    }, [reload]),
  );
}
