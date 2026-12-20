import React, { useEffect, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../lib/supabase";
import {
  fetchOrderMessages,
  OrderMessage,
  sendOrderMessage,
} from "../services/orders";

interface OrderChatModalProps {
  visible: boolean;
  orderId: string | null;
  currentUserId: string;
  currentRole: string;
  onClose: () => void;
}

export function OrderChatModal({
  visible,
  orderId,
  currentUserId,
  currentRole,
  onClose,
}: OrderChatModalProps) {
  const [messages, setMessages] = useState<OrderMessage[]>([]);
  const [text, setText] = useState("");

  useEffect(() => {
    if (!visible || !orderId) return;
    fetchOrderMessages(orderId).then(setMessages);

    const channel = supabase
      .channel(`chat-${orderId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "order_messages",
          filter: `order_id=eq.${orderId}`,
        },
        (payload) => {
          setMessages((prev) => [...prev, payload.new as OrderMessage]);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [visible, orderId]);

  async function handleSend() {
    if (!orderId || !text.trim()) return;
    const body = text.trim();
    setText("");
    await sendOrderMessage({
      orderId,
      senderId: currentUserId,
      senderRole: currentRole,
      body,
    });
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Order Chat</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.close}>Close</Text>
          </TouchableOpacity>
        </View>

        <FlatList
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const mine = item.sender_id === currentUserId;
            return (
              <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                <Text style={[styles.roleTag, mine && { color: "#dcfce7" }]}>
                  {mine ? "You" : item.sender_role.toUpperCase()}
                </Text>
                <Text style={[styles.msgText, mine && { color: "#ffffff" }]}>
                  {item.body}
                </Text>
              </View>
            );
          }}
        />

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Message..."
            value={text}
            onChangeText={setText}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={handleSend}>
            <Text style={styles.sendText}>Send</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  title: { fontSize: 17, fontWeight: "800", color: "#0f172a" },
  close: { fontSize: 14, fontWeight: "700", color: "#16a34a" },
  list: { padding: 16, gap: 8 },
  bubble: { maxWidth: "80%", padding: 10, borderRadius: 12 },
  mine: { alignSelf: "flex-end", backgroundColor: "#16a34a" },
  theirs: { alignSelf: "flex-start", backgroundColor: "#e2e8f0" },
  roleTag: {
    fontSize: 10,
    fontWeight: "700",
    color: "#475569",
    marginBottom: 2,
  },
  msgText: { fontSize: 14, color: "#0f172a" },
  inputRow: {
    flexDirection: "row",
    padding: 12,
    gap: 8,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  sendBtn: {
    backgroundColor: "#0f172a",
    paddingHorizontal: 16,
    justifyContent: "center",
    borderRadius: 999,
  },
  sendText: { color: "#ffffff", fontWeight: "700" },
});
