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
      return "UPDATE";
  }
}

function formatNotificationDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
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
          text: "Delete all",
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
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>YOUR UPDATES</Text>
              <Text style={styles.title}>Notifications</Text>
              <Text style={styles.subtitle}>
                Your order updates and account activity.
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

          <View style={styles.summaryCard}>
            <View style={styles.summaryNumbers}>
              <View style={styles.summaryMetric}>
                <Text style={styles.summaryNumber}>{unreadCount}</Text>
                <Text style={styles.summaryLabel}>Unread</Text>
              </View>

              <View style={styles.metricDivider} />

              <View style={styles.summaryMetric}>
                <Text style={styles.summaryNumber}>{notifications.length}</Text>
                <Text style={styles.summaryLabel}>Total updates</Text>
              </View>
            </View>

            <View style={styles.summaryActions}>
              {unreadCount > 0 && (
                <TouchableOpacity
                  style={styles.markAllButton}
                  onPress={onMarkAllRead}
                  activeOpacity={0.8}
                >
                  <Text style={styles.markAllText}>Mark all as read</Text>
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

          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={COLORS.green} size="large" />
              <Text style={styles.loadingText}>
                Loading your notifications...
              </Text>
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
                    <Text style={styles.emptyIconText}>✓</Text>
                  </View>

                  <Text style={styles.emptyTitle}>You're all caught up</Text>

                  <Text style={styles.emptyText}>
                    When a store updates your order or your delivery status
                    changes, you'll see it here.
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const unread = !item.read_at;

                return (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    style={[
                      styles.notification,
                      unread && styles.unreadNotification,
                    ]}
                    onPress={() => {
                      if (unread) onMarkRead(item.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}. ${unread ? "Unread. Tap to mark as read." : "Read."}`}
                  >
                    <View
                      style={[
                        styles.notificationIcon,
                        unread && styles.notificationIconUnread,
                      ]}
                    >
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
    backgroundColor: "rgba(10,25,16,0.58)",
    justifyContent: "flex-end",
  },

  sheet: {
    height: "88%",
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 17,
    paddingTop: 10,
    paddingBottom: 15,
  },

  handle: {
    width: 44,
    height: 5,
    borderRadius: 4,
    alignSelf: "center",
    backgroundColor: "#CDD5CE",
    marginBottom: 16,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 15,
  },

  headerCopy: {
    flex: 1,
    minWidth: 0,
  },

  eyebrow: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.3,
  },

  title: {
    fontSize: 25,
    lineHeight: 31,
    color: COLORS.primary,
    fontWeight: "900",
    marginTop: 3,
  },

  subtitle: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
    marginTop: 4,
  },

  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
  },

  closeText: {
    color: COLORS.text,
    fontSize: 27,
    lineHeight: 30,
    fontWeight: "700",
  },

  summaryCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 13,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  summaryNumbers: {
    flexDirection: "row",
    alignItems: "center",
  },

  summaryMetric: {
    flex: 1,
  },

  summaryNumber: {
    color: COLORS.primary,
    fontSize: 22,
    fontWeight: "900",
  },

  summaryLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },

  metricDivider: {
    width: 1,
    height: 35,
    backgroundColor: COLORS.border,
    marginHorizontal: 13,
  },

  summaryActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },

  markAllButton: {
    minHeight: 40,
    justifyContent: "center",
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
  },

  markAllText: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: "900",
  },

  deleteAllButton: {
    minHeight: 40,
    justifyContent: "center",
    backgroundColor: COLORS.dangerSoft,
    paddingHorizontal: 12,
    borderRadius: RADII.sm,
  },

  deleteAllText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: "900",
  },

  list: {
    paddingBottom: 25,
    gap: 10,
  },

  notification: {
    flexDirection: "row",
    padding: 13,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 11,
  },

  unreadNotification: {
    backgroundColor: "#F0F7F0",
    borderColor: "#C9E2CE",
  },

  notificationIcon: {
    width: 47,
    height: 45,
    borderRadius: 13,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },

  notificationIconUnread: {
    backgroundColor: COLORS.primaryLight,
  },

  notificationIconText: {
    color: COLORS.primary,
    fontSize: 9,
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
    gap: 7,
  },

  notificationTitle: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
    flex: 1,
  },

  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.green,
  },

  message: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },

  date: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 9,
  },

  tapText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 5,
  },

  loadingBox: {
    flex: 1,
    paddingTop: 45,
    alignItems: "center",
  },

  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 11,
  },

  empty: {
    alignItems: "center",
    paddingTop: 55,
    paddingHorizontal: 25,
  },

  emptyIcon: {
    width: 66,
    height: 66,
    borderRadius: 22,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyIconText: {
    color: COLORS.primary,
    fontSize: 30,
    fontWeight: "900",
  },

  emptyTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "900",
    marginTop: 13,
  },

  emptyText: {
    color: COLORS.textSecondary,
    textAlign: "center",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
  },
});
