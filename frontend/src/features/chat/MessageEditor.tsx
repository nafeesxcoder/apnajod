import Ionicons from "@expo/vector-icons/Ionicons";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, BackHandler, Platform, StyleSheet, Text, TextInput, View,
} from "react-native";

import { useBackToClose } from "../../app/navigation/useBackToClose";
import { Pressable } from "../../components/Pressable";
import { CHAT_TEXT_LIMIT, parseQuotedReply } from "../../domain/chatExperience";
import type { ChatMessage } from "../../storage";
import { receiptIcon } from "./receipt";

type Props = {
  message: ChatMessage;
  onClose: () => void;
  onSave: (text: string) => Promise<boolean>;
};

// Keep this draft separate from the unsent message and the reply in the main composer.
export function MessageEditor({ message, onClose, onSave }: Props) {
  const original = parseQuotedReply(message.text)?.body ?? message.text ?? "";
  const [value, setValue] = useState(original);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef = useRef(false);
  const clean = value.trim();
  const disabled = saving || !clean || clean === original.trim();
  const cancel = () => {
    if (!savingRef.current) onClose();
  };
  useBackToClose(true, cancel);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      cancel();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  async function save() {
    if (disabled || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      if (await onSave(clean)) {
        onClose();
        return;
      }
    } catch {
      // Keep the correction in the input even when the connection fails.
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    setError("Couldn't save. Check your connection and try again.");
  }

  return (
    <>
      <StatusBar style="light" />
      <View style={ui.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel edit"
          disabled={saving}
          onPress={cancel}
          style={ui.close}
        >
          <Ionicons name="close" size={27} color="#fff" />
        </Pressable>
        <Text accessibilityRole="header" style={ui.title}>Edit message</Text>
      </View>
      <Pressable style={ui.space} accessible={false} onPress={cancel} />
      <View style={ui.content}>
        <View style={ui.preview}>
          <Text numberOfLines={3} style={ui.body}>{original}</Text>
          <View style={ui.meta}>
            <Text style={ui.time}>
              {new Date(message.createdAt).toLocaleTimeString(undefined, {
                hour: "numeric", minute: "2-digit",
              })}
            </Text>
            <Ionicons
              name={receiptIcon(message.status)}
              color={message.status === "read" ? "#087ABA" : "#50675B"}
              size={15}
            />
          </View>
        </View>
        {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
        <View style={ui.row}>
          <TextInput
            accessibilityLabel="Edit message text"
            autoFocus
            editable={!saving}
            multiline
            value={value}
            onChangeText={next => {
              setValue(next);
              setError("");
            }}
            onKeyPress={event => {
              if (event.nativeEvent.key === "Escape") cancel();
            }}
            maxLength={CHAT_TEXT_LIMIT}
            placeholder="Message"
            placeholderTextColor="#677781"
            selectionColor="#16A979"
            style={ui.input}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Save edited message"
            accessibilityState={{ disabled, busy: saving }}
            disabled={disabled}
            onPress={save}
            style={({ pressed }) => [ui.check, disabled && ui.disabled, pressed && ui.pressed]}
          >
            {saving ? <ActivityIndicator color="#fff" /> : <Ionicons name="checkmark" size={29} color="#fff" />}
          </Pressable>
        </View>
      </View>
    </>
  );
}

const ui = StyleSheet.create({
  header: { height: 66, flexDirection: "row", alignItems: "center", paddingHorizontal: 4, gap: 10 },
  close: { height: 48, width: 48, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 20, fontWeight: "600", color: "#fff" },
  space: { flex: 1 },
  content: { width: "100%", maxWidth: 680, alignSelf: "center", padding: 8, gap: 10, flexShrink: 1 },
  preview: {
    alignSelf: "flex-end", maxWidth: "86%", flexShrink: 1, overflow: "hidden",
    backgroundColor: "#D9FDD3", borderRadius: 13, borderTopRightRadius: 3,
    marginRight: 5, paddingHorizontal: 11, paddingTop: 7, paddingBottom: 5,
  },
  body: { fontSize: 16, lineHeight: 21, color: "#101C22" },
  meta: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end", gap: 4, marginTop: 2 },
  time: { color: "#50675B", fontSize: 11 },
  error: { color: "#fff", backgroundColor: "#982B3B", padding: 8, borderRadius: 10, fontSize: 14 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 7, flexShrink: 1, minHeight: 48 },
  input: {
    flex: 1, backgroundColor: "#fff", color: "#101C22", fontSize: 17,
    paddingVertical: 11, paddingHorizontal: 17, borderRadius: 24,
    minHeight: 48, maxHeight: 122, textAlignVertical: "center",
  },
  check: {
    width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center",
    backgroundColor: "#008764",
  },
  disabled: { backgroundColor: "#42665D" },
  pressed: { backgroundColor: "#00684F" },
});
