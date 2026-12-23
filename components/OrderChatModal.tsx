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
import { SafeAreaView } from "react-native-safe-area-context";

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
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible || !orderId) {
      setMessages([]);
      setText("");
      return;
    }

    let active = true;

    async function loadMessages() {
      setLoading(true);

      try {
        const list = await fetchOrderMessages(orderId!);

        if (active) setMessages(list);
      } catch (error: any) {
        if (active) {
          Alert.alert(
            "Chat error",
            error?.message || "Could not load messages.",
          );
        }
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

      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }

      supabase.removeChannel(channel);
    };
  }, [visible, orderId]);

  useEffect(() => {
    if (messages.length === 0) return;

    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
    }

    scrollTimerRef.current = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
      scrollTimerRef.current = null;
    }, 120);

    return () => {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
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
    } catch (error: any) {
      setText(body);

      Alert.alert(
        "Message not sent",
        error?.message || "Please try sending your message again.",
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
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <KeyboardAvoidingView
          style={styles.screen}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={Platform.OS === "ios" ? 5 : 0}
        >
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close order chat"
            >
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
            <View style={styles.noticeIconWrap}>
              <Text style={styles.noticeIcon}>📦</Text>
            </View>

            <View style={styles.noticeBody}>
              <Text style={styles.noticeTitle}>Order support</Text>
              <Text style={styles.noticeText}>
                Keep your delivery and order-related messages here.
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
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <View style={styles.empty}>
                  <View style={styles.emptyIconWrap}>
                    <Text style={styles.emptyIcon}>💬</Text>
                  </View>

                  <Text style={styles.emptyTitle}>Start the conversation</Text>

                  <Text style={styles.emptyText}>
                    Send a message about this order. Messages will appear here
                    as soon as they are sent.
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const mine = item.sender_id === currentUserId;

                const time = new Date(item.created_at);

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
                        {Number.isNaN(time.getTime())
                          ? ""
                          : time.toLocaleTimeString("en-PH", {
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
              editable={!sending}
              textAlignVertical="center"
              returnKeyType="default"
              accessibilityLabel="Write an order message"
            />

            <TouchableOpacity
              style={[
                styles.sendButton,
                (!text.trim() || sending) && styles.sendDisabled,
              ]}
              onPress={handleSend}
              disabled={!text.trim() || sending}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="Send message"
            >
              {sending ? (
                <ActivityIndicator color={COLORS.white} size="small" />
              ) : (
                <Text style={styles.sendIcon}>↑</Text>
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.composerHint}>
            Please keep messages related to this order.
          </Text>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  header: {
    minHeight: 67,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 10,
  },

  backButton: {
    width: 42,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },

  backText: {
    color: COLORS.primary,
    fontSize: 31,
    lineHeight: 33,
  },

  avatar: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },

  avatarText: {
    color: COLORS.white,
    fontSize: 25,
    fontWeight: "900",
    fontStyle: "italic",
  },

  headerInfo: {
    flex: 1,
    minWidth: 0,
  },

  title: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "900",
  },

  onlineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 5,
  },

  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.green,
  },

  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },

  orderNotice: {
    backgroundColor: COLORS.primaryLight,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 15,
    paddingVertical: 12,
    gap: 11,
  },

  noticeIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#D8EBDD",
  },

  noticeIcon: {
    fontSize: 21,
  },

  noticeBody: {
    flex: 1,
  },

  noticeTitle: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "900",
  },

  noticeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },

  list: {
    paddingHorizontal: 15,
    paddingTop: 16,
    paddingBottom: 24,
    gap: 12,
  },

  messageRow: {
    flexDirection: "row",
    justifyContent: "flex-start",
  },

  messageRowMine: {
    justifyContent: "flex-end",
  },

  bubble: {
    maxWidth: "86%",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 17,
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
    fontSize: 10,
    fontWeight: "900",
    marginBottom: 5,
  },

  messageText: {
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.text,
  },

  mineMessageText: {
    color: COLORS.white,
  },

  timestamp: {
    textAlign: "right",
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 7,
  },

  mineTimestamp: {
    color: "#C5DCCB",
  },

  empty: {
    alignItems: "center",
    paddingTop: 70,
    paddingHorizontal: 25,
  },

  emptyIconWrap: {
    width: 65,
    height: 65,
    borderRadius: 21,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyIcon: {
    fontSize: 30,
  },

  emptyTitle: {
    fontSize: 18,
    color: COLORS.text,
    fontWeight: "900",
    marginTop: 13,
  },

  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
    textAlign: "center",
  },

  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 11,
  },

  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 9,
    paddingHorizontal: 13,
    paddingTop: 11,
    paddingBottom: 8,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },

  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 115,
    paddingHorizontal: 15,
    paddingVertical: 12,
    backgroundColor: COLORS.background,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 19,
  },

  sendButton: {
    width: 47,
    height: 47,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },

  sendDisabled: {
    backgroundColor: "#A9B4AB",
  },

  sendIcon: {
    color: COLORS.white,
    fontSize: 25,
    fontWeight: "900",
  },

  composerHint: {
    backgroundColor: COLORS.surface,
    color: COLORS.textMuted,
    textAlign: "center",
    fontSize: 10,
    paddingBottom: 8,
  },
});
