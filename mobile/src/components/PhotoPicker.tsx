import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Alert, View } from "react-native";
import { useAuth } from "../context/auth";
import { api, errorMessage } from "../lib/api";
import { space } from "../theme";
import { Avatar } from "./Avatar";
import { Button } from "./ui";

/** Your profile photo, with buttons to change or remove it. It saves straight away. */
export function PhotoPicker() {
  const { user, setUser } = useAuth();
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const change = async () => {
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1 });
      if (picked.canceled) return;
      setBusy(true);
      // Small and always a JPEG: the server takes up to 3 MB and not the iPhone's own format.
      const image = await ImageManipulator.manipulate(picked.assets[0].uri).resize({ width: 512, height: null }).renderAsync();
      const { uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
      const { avatarUrl } = await api.uploadAvatar(uri);
      setUser({ ...user, avatarUrl });
    } catch (err) {
      Alert.alert("Couldn't change your photo", errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert("Remove your photo?", "We'll show your initial instead.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          try {
            await api.removeAvatar();
            setUser({ ...user, avatarUrl: null });
          } catch (err) {
            Alert.alert("Couldn't remove your photo", errorMessage(err));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
      <Avatar name={user.name} url={user.avatarUrl} size={80} />
      <View style={{ flex: 1, gap: space.xs }}>
        <Button title={user.avatarUrl ? "Change photo" : "Add a photo"} variant="secondary" onPress={change} loading={busy} style={{ minHeight: 42 }} />
        {user.avatarUrl ? <Button title="Remove photo" variant="ghost" onPress={remove} disabled={busy} style={{ minHeight: 36 }} /> : null}
      </View>
    </View>
  );
}
