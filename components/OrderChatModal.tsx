import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { COLORS, RADII } from "./theme";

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
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const listRef = useRef<FlatList<OrderMessage>>(null);

  useEffect(() => {
    if (!visible || !orderId) {
      setMessages([]);
      return;
    }

    let active = true;

    async function loadMessages() {
      setLoading(true);

      try {
        const list = await fetchOrderMessages(orderId!);

        if (active) {
          setMessages(list);
        }
      } catch (err: any) {
        Alert.alert("Chat Error", err.message || "Could not load messages.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadMessages();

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
          const incoming = payload.new as OrderMessage;

          setMessages((previous) => {
            if (previous.some((item) => item.id === incoming.id)) {
              return previous;
            }

            return [...previous, incoming];
          });
        },
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [visible, orderId]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages.length]);

  async function handleSend() {
    if (!orderId || !text.trim() || sending) return;

    const body = text.trim();
    setText("");
    setSending(true);

    try {
      await sendOrderMessage({
        orderId,
        senderId: currentUserId,
        senderRole: currentRole,
        body,
      });
    } catch (err: any) {
      setText(body);

      Alert.alert(
        "Message Not Sent",
        err.message || "Please try sending your message again.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 5 : 0}
      >
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={onClose}>
            <Text style={styles.backText}>‹</Text>
          </TouchableOpacity>

          <View style={styles.avatar}>
            <Text style={styles.avatarText}>e</Text>
          </View>

          <View style={styles.headerInfo}>
            <Text style={styles.title}>Order conversation</Text>
            <View style={styles.onlineRow}>
              <View style={styles.onlineDot} />
              <Text style={styles.subtitle}>Live order chat</Text>
            </View>
          </View>
        </View>

        <View style={styles.orderNotice}>
          <Text style={styles.noticeIcon}>📦</Text>
          <View style={styles.noticeBody}>
            <Text style={styles.noticeTitle}>Order support</Text>
            <Text style={styles.noticeText}>
              Keep all delivery and order-related messages here.
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={COLORS.green} size="large" />
            <Text style={styles.loadingText}>Loading conversation...</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={styles.emptyIcon}>💬</Text>
                <Text style={styles.emptyTitle}>Start the conversation</Text>
                <Text style={styles.emptyText}>
                  Send a message about this order.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const mine = item.sender_id === currentUserId;

              return (
                <View
                  style={[styles.messageRow, mine && styles.messageRowMine]}
                >
                  <View
                    style={[
                      styles.bubble,
                      mine ? styles.mineBubble : styles.otherBubble,
                    ]}
                  >
                    {!mine && (
                      <Text style={styles.sender}>
                        {item.sender_role.toUpperCase()}
                      </Text>
                    )}

                    <Text
                      style={[
                        styles.messageText,
                        mine && styles.mineMessageText,
                      ]}
                    >
                      {item.body}
                    </Text>

                    <Text
                      style={[styles.timestamp, mine && styles.mineTimestamp]}
                    >
                      {new Date(item.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        )}

        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            placeholder="Write a message..."
            placeholderTextColor={COLORS.textMuted}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1000}
          />

          <TouchableOpacity
            style={[
              styles.sendButton,
              (!text.trim() || sending) && styles.sendDisabled,
            ]}
            onPress={handleSend}
            disabled={!text.trim() || sending}
          >
            {sending ? (
              <ActivityIndicator color={COLORS.white} size="small" />
            ) : (
              <Text style={styles.sendIcon}>↑</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.composerHint}>eMarket order messaging</Text>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 15,
    paddingTop: 43,
    paddingBottom: 14,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 10,
  },
  backButton: {
    width: 31,
    height: 36,
    justifyContent: "center",
  },
  backText: {
    color: COLORS.primary,
    fontSize: 30,
    lineHeight: 31,
  },
  avatar: {
    width: 39,
    height: 39,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    color: COLORS.white,
    fontSize: 24,
    fontWeight: "900",
    fontStyle: "italic",
  },
  headerInfo: {
    flex: 1,
  },
  title: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
  },
  onlineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.green,
  },
  subtitle: {
    fontSize: 10,
    color: COLORS.textSecondary,
  },
  orderNotice: {
    backgroundColor: COLORS.primaryLight,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  noticeIcon: {
    fontSize: 23,
  },
  noticeBody: {
    flex: 1,
  },
  noticeTitle: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "900",
  },
  noticeText: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 2,
  },
  list: {
    padding: 15,
    gap: 11,
    paddingBottom: 25,
  },
  messageRow: {
    flexDirection: "row",
    justifyContent: "flex-start",
  },
  messageRowMine: {
    justifyContent: "flex-end",
  },
  bubble: {
    maxWidth: "83%",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
  },
  mineBubble: {
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: 5,
  },
  otherBubble: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 5,
  },
  sender: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
    marginBottom: 4,
  },
  messageText: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.text,
  },
  mineMessageText: {
    color: COLORS.white,
  },
  timestamp: {
    textAlign: "right",
    color: COLORS.textMuted,
    fontSize: 8,
    marginTop: 5,
  },
  mineTimestamp: {
    color: "#C5DCCB",
  },
  empty: {
    alignItems: "center",
    paddingTop: 75,
  },
  emptyIcon: {
    fontSize: 37,
  },
  emptyTitle: {
    fontSize: 15,
    color: COLORS.text,
    fontWeight: "900",
    marginTop: 10,
  },
  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 5,
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 10,
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 9,
    padding: 12,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  input: {
    flex: 1,
    minHeight: 43,
    maxHeight: 105,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: COLORS.background,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    fontSize: 12,
  },
  sendButton: {
    width: 43,
    height: 43,
    borderRadius: 15,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  sendDisabled: {
    backgroundColor: "#A9B4AB",
  },
  sendIcon: {
    color: COLORS.white,
    fontSize: 23,
    fontWeight: "900",
  },
  composerHint: {
    backgroundColor: COLORS.surface,
    color: COLORS.textMuted,
    textAlign: "center",
    fontSize: 8,
    paddingBottom: 9,
  },
});
