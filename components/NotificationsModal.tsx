import React from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { AppNotification } from "../services/notifications";
import { COLORS, RADII } from "./theme";

interface Props {
  visible: boolean;
  notifications: AppNotification[];
  loading?: boolean;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDeleteAll: () => void;
}

function getNotificationLabel(type: string) {
  switch (type) {
    case "order_placed":
      return "ORDER";
    case "order_preparing":
      return "PREP";
    case "order_ready":
      return "READY";
    case "rider_accepted":
      return "DRIVER";
    case "order_on_the_way":
      return "ROUTE";
    case "order_delivered":
      return "DONE";
    default:
      return "INFO";
  }
}

function formatNotificationDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleString();
}

export function NotificationsModal({
  visible,
  notifications,
  loading = false,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onDeleteAll,
}: Props) {
  const unreadCount = notifications.filter((item) => !item.read_at).length;

  function confirmDeleteAll() {
    if (notifications.length === 0) return;

    Alert.alert(
      "Delete all notifications?",
      "This permanently deletes all notifications belonging to your account. This action cannot be undone.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete All",
          style: "destructive",
          onPress: onDeleteAll,
        },
      ],
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          {/* HEADER */}
          <View style={styles.header}>
            <View style={styles.flex}>
              <Text style={styles.eyebrow}>YOUR UPDATES</Text>
              <Text style={styles.title}>Notifications</Text>
              <Text style={styles.subtitle}>
                Stay updated with your orders and account activity.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close notifications"
            >
              <Text style={styles.closeText}>×</Text>
            </TouchableOpacity>
          </View>

          {/* SUMMARY */}
          <View style={styles.summaryRow}>
            <View style={styles.summaryBadge}>
              <Text style={styles.summaryNumber}>{unreadCount}</Text>
              <Text style={styles.summaryLabel}>Unread</Text>
            </View>

            <View style={styles.summaryBadge}>
              <Text style={styles.summaryNumber}>{notifications.length}</Text>
              <Text style={styles.summaryLabel}>Total updates</Text>
            </View>

            <View style={styles.summaryActions}>
              {unreadCount > 0 && (
                <TouchableOpacity
                  style={styles.markAllButton}
                  onPress={onMarkAllRead}
                  activeOpacity={0.8}
                >
                  <Text style={styles.markAllText}>Mark all read</Text>
                </TouchableOpacity>
              )}

              {notifications.length > 0 && (
                <TouchableOpacity
                  style={styles.deleteAllButton}
                  onPress={confirmDeleteAll}
                  activeOpacity={0.8}
                >
                  <Text style={styles.deleteAllText}>Delete all</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* NOTIFICATION LIST */}
          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={COLORS.green} size="large" />
              <Text style={styles.loadingText}>Loading notifications...</Text>
            </View>
          ) : (
            <FlatList
              data={notifications}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <View style={styles.empty}>
                  <View style={styles.emptyIcon}>
                    <Text style={styles.emptyIconText}>ALL SET</Text>
                  </View>

                  <Text style={styles.emptyTitle}>You're all caught up</Text>

                  <Text style={styles.emptyText}>
                    Your order updates and delivery notifications will appear
                    here.
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const unread = !item.read_at;

                return (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    style={[
                      styles.notification,
                      unread && styles.unreadNotification,
                    ]}
                    onPress={() => {
                      if (unread) {
                        onMarkRead(item.id);
                      }
                    }}
                  >
                    <View style={styles.notificationIcon}>
                      <Text style={styles.notificationIconText}>
                        {getNotificationLabel(item.notification_type)}
                      </Text>
                    </View>

                    <View style={styles.notificationBody}>
                      <View style={styles.notificationTop}>
                        <Text style={styles.notificationTitle}>
                          {item.title}
                        </Text>

                        {unread && <View style={styles.unreadDot} />}
                      </View>

                      <Text style={styles.message}>{item.message}</Text>

                      <Text style={styles.date}>
                        {formatNotificationDate(item.created_at)}
                      </Text>

                      {unread && (
                        <Text style={styles.tapText}>Tap to mark as read</Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10,25,16,0.55)",
    justifyContent: "flex-end",
  },

  sheet: {
    height: "86%",
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    paddingHorizontal: 17,
    paddingTop: 10,
    paddingBottom: 15,
  },

  handle: {
    width: 43,
    height: 5,
    borderRadius: 4,
    alignSelf: "center",
    backgroundColor: "#CDD5CE",
    marginBottom: 17,
  },

  flex: {
    flex: 1,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 16,
  },

  eyebrow: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
  },

  title: {
    fontSize: 23,
    color: COLORS.primary,
    fontWeight: "900",
    marginTop: 3,
  },

  subtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 4,
  },

  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },

  closeText: {
    color: COLORS.text,
    fontSize: 25,
    lineHeight: 27,
    fontWeight: "700",
  },

  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    padding: 10,
    marginBottom: 13,
  },

  summaryBadge: {
    flex: 1,
  },

  summaryNumber: {
    color: COLORS.primary,
    fontSize: 18,
    fontWeight: "900",
  },

  summaryLabel: {
    color: COLORS.textSecondary,
    fontSize: 9,
    marginTop: 2,
  },

  summaryActions: {
    alignItems: "flex-end",
    gap: 6,
  },

  markAllButton: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },

  markAllText: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
  },

  deleteAllButton: {
    backgroundColor: "#FCE9E7",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },

  deleteAllText: {
    color: COLORS.danger,
    fontSize: 9,
    fontWeight: "900",
  },

  list: {
    paddingBottom: 25,
    gap: 9,
  },

  notification: {
    flexDirection: "row",
    padding: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },

  unreadNotification: {
    backgroundColor: "#F0F7F0",
    borderColor: "#C9E2CE",
  },

  notificationIcon: {
    width: 43,
    height: 39,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  notificationIconText: {
    color: COLORS.primary,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.3,
  },

  notificationBody: {
    flex: 1,
    minWidth: 0,
  },

  notificationTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },

  notificationTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "900",
    flex: 1,
  },

  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.green,
  },

  message: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 5,
  },

  date: {
    color: COLORS.textMuted,
    fontSize: 9,
    marginTop: 8,
  },

  tapText: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "800",
    marginTop: 5,
  },

  loadingBox: {
    paddingTop: 45,
    alignItems: "center",
  },

  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 10,
  },

  empty: {
    alignItems: "center",
    paddingTop: 55,
    paddingHorizontal: 25,
  },

  emptyIcon: {
    minWidth: 70,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyIconText: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },

  emptyTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
    marginTop: 10,
  },

  emptyText: {
    color: COLORS.textSecondary,
    textAlign: "center",
    fontSize: 11,
    lineHeight: 17,
    marginTop: 5,
  },
});
