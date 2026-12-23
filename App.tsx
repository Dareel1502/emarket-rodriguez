import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { AddProductModal } from "./components/AddProductModal";
import { AuthModal } from "./components/AuthModal";
import { CartModal } from "./components/CartModal";
import { CustomerMarket } from "./components/CustomerMarket";
import { Header } from "./components/Header";
import { ReceiptIcon } from "./components/Icons";
import { NotificationsModal } from "./components/NotificationsModal";
import { OrderChatModal } from "./components/OrderChatModal";
import { RiderMapScreen } from "./components/RiderMapScreen";
import { SellerDashboard } from "./components/SellerDashboard";

import { supabase } from "./lib/supabase";

import { fetchCurrentProfile, signOutUser, UserProfile } from "./services/auth";

import { fetchSellerStore } from "./services/marketplace";

import {
  dedupeOrders,
  fetchCustomerOrders,
  OrderRecord,
  placeOrder,
} from "./services/orders";

import {
  AppNotification,
  createNotification,
  deleteAllNotifications as deleteAllNotificationsForUser,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./services/notifications";

import { Store } from "./types";

const COLORS = {
  primary: "#123D2B",
  primaryDark: "#0B2D20",
  primaryLight: "#E8F4EC",
  green: "#267447",
  background: "#F6F7F3",
  surface: "#FFFFFF",
  text: "#19251D",
  secondary: "#64736A",
  muted: "#94A198",
  border: "#E5EAE4",
  borderDark: "#D4DDD4",
  danger: "#D94848",
  accent: "#E9A34A",
};

const TRACKER_STEPS = [
  { key: "pending", label: "Ordered" },
  { key: "preparing", label: "Preparing" },
  { key: "ready_for_pickup", label: "Ready" },
  { key: "accepted", label: "Picking Up" },
  { key: "on_the_way", label: "Delivering" },
  { key: "delivered", label: "Delivered" },
];

function getRoleLabel(role: UserProfile["role"]) {
  switch (role) {
    case "customer":
      return "Customer";
    case "seller":
      return "Seller";
    case "rider":
      return "Delivery Driver";
    default:
      return "Account";
  }
}

function getOrderNotification(status: string, storeName: string) {
  switch (status) {
    case "preparing":
      return {
        type: "order_preparing",
        title: "Order Being Prepared",
        message: `${storeName} has started preparing your order.`,
      };

    case "ready_for_pickup":
      return {
        type: "order_ready",
        title: "Order Ready!",
        message: `${storeName} has finished preparing your order. Your order is ready for pickup.`,
      };

    case "accepted":
      return {
        type: "rider_accepted",
        title: "Driver Assigned",
        message:
          "The delivery driver has accepted your order and is heading to the store.",
      };

    case "on_the_way":
      return {
        type: "order_on_the_way",
        title: "Out for Delivery",
        message:
          "Your order has been picked up and is on the way to your address.",
      };

    case "delivered":
      return {
        type: "order_delivered",
        title: "Order Delivered!",
        message: `${storeName} order has been marked as delivered.`,
      };

    default:
      return null;
  }
}

function getOptionalExpoPrint() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("expo-print");
  } catch {
    return null;
  }
}

function getOptionalExpoSharing() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require("expo-sharing");
  } catch {
    return null;
  }
}

export default function App() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);

  const [cart, setCart] = useState<{ [id: number]: number }>({});
  const [refreshSignal, setRefreshSignal] = useState(0);

  const [authVisible, setAuthVisible] = useState(false);
  const [addProductVisible, setAddProductVisible] = useState(false);
  const [cartVisible, setCartVisible] = useState(false);

  const [chatOrderId, setChatOrderId] = useState<string | null>(null);
  const [customerOrders, setCustomerOrders] = useState<OrderRecord[]>([]);

  // Persistent notification center.
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  // Unread seller events that have not created notification records.
  const [extraUnreadNotifications, setExtraUnreadNotifications] = useState(0);

  const [unreadMessages, setUnreadMessages] = useState(0);

  const seenOrderStatusesRef = useRef(new Map<string, string>());

  const unreadNotifications =
    notifications.filter((item) => !item.read_at).length +
    extraUnreadNotifications;

  const isCustomer = profile?.role === "customer";

  const totalItems = Object.values(cart).reduce(
    (sum, quantity) => sum + quantity,
    0,
  );

  const homeBarangay = (profile as any)?.barangay || "San Jose";

  // ======================================
  // LOAD NOTIFICATIONS
  // ======================================

  async function refreshNotifications(userId?: string) {
    const targetUserId = userId || profile?.id;

    if (!targetUserId) {
      setNotifications([]);
      return;
    }

    setNotificationsLoading(true);

    try {
      const list = await fetchNotifications(targetUserId);
      setNotifications(list);
    } catch (error: any) {
      console.error("Could not load notifications:", error?.message || error);

      Alert.alert(
        "Notifications",
        error?.message || "Could not load your notifications.",
      );
    } finally {
      setNotificationsLoading(false);
    }
  }

  // ======================================
  // NOTIFICATION REALTIME SUBSCRIPTION
  // ======================================

  useEffect(() => {
    if (!profile?.id) {
      setNotifications([]);
      setNotificationsLoading(false);
      return;
    }

    const userId = profile.id;
    let active = true;

    async function loadUserNotifications() {
      setNotificationsLoading(true);

      try {
        const list = await fetchNotifications(userId);

        if (active) {
          setNotifications(list);
        }
      } catch (error: any) {
        console.error("Notification loading error:", error?.message || error);
      } finally {
        if (active) {
          setNotificationsLoading(false);
        }
      }
    }

    void loadUserNotifications();

    const notificationChannel = supabase
      .channel(`notifications-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${profile.id}`,
        },
        async () => {
          try {
            const updated = await fetchNotifications(profile.id);

            if (active) {
              setNotifications(updated);
            }
          } catch (error: any) {
            console.error(
              "Could not sync notifications:",
              error?.message || error,
            );
          }
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(notificationChannel);
    };
  }, [profile?.id]);

  // ======================================
  // SAVE CUSTOMER NOTIFICATION
  // ======================================

  async function pushCustomerNotif(
    title: string,
    message: string,
    notificationType: string,
  ) {
    if (!profile || profile.role !== "customer") {
      return;
    }

    try {
      const savedNotification = await createNotification({
        userId: profile.id,
        notificationType,
        title,
        message,
      });

      setNotifications((previous) => [
        savedNotification,
        ...previous.filter((item) => item.id !== savedNotification.id),
      ]);
    } catch (error: any) {
      console.error("Could not save notification:", error?.message || error);

      Alert.alert(
        "Notification Error",
        "Your order was updated, but the notification could not be saved. Please check your connection and Supabase notification permissions.",
      );
    }
  }

  // ======================================
  // MARK ONE NOTIFICATION AS READ
  // ======================================

  async function handleMarkNotificationRead(id: string) {
    if (!profile) return;

    const readAt = new Date().toISOString();

    try {
      await markNotificationRead(profile.id, id);

      setNotifications((previous) =>
        previous.map((item) =>
          item.id === id ? { ...item, read_at: readAt } : item,
        ),
      );
    } catch (error: any) {
      Alert.alert(
        "Could Not Update Notification",
        error?.message || "Please try again.",
      );
    }
  }

  // ======================================
  // MARK ALL NOTIFICATIONS AS READ
  // ======================================

  async function handleMarkAllNotificationsRead() {
    if (!profile) return;

    const readAt = new Date().toISOString();

    try {
      await markAllNotificationsRead(profile.id);

      setNotifications((previous) =>
        previous.map((item) => ({
          ...item,
          read_at: item.read_at || readAt,
        })),
      );

      setExtraUnreadNotifications(0);
    } catch (error: any) {
      Alert.alert(
        "Could Not Mark Notifications as Read",
        error?.message || "Please try again.",
      );
    }
  }

  // ======================================
  // DELETE ALL NOTIFICATIONS
  // ======================================

  async function handleDeleteAllNotifications() {
    if (!profile) return;

    try {
      await deleteAllNotificationsForUser(profile.id);

      setNotifications([]);
      setExtraUnreadNotifications(0);
    } catch (error: any) {
      Alert.alert(
        "Could Not Delete Notifications",
        error?.message || "Please try again.",
      );
    }
  }

  // ======================================
  // INITIAL LOAD
  // ======================================

  useEffect(() => {
    void loadInitialData();
  }, []);

  // ======================================
  // LISTEN FOR INCOMING ORDER MESSAGES
  // ======================================

  useEffect(() => {
    if (!profile) {
      setUnreadMessages(0);
      return;
    }

    const msgChannel = supabase
      .channel(`unread-msgs-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "order_messages",
        },
        (payload) => {
          const message = payload.new as any;

          if (message && message.sender_id !== profile.id && !chatOrderId) {
            setUnreadMessages((count) => count + 1);
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(msgChannel);
    };
  }, [profile?.id, chatOrderId]);

  // ======================================
  // LOAD CUSTOMER ORDERS
  // ======================================

  useEffect(() => {
    if (profile?.role !== "customer") {
      setCustomerOrders([]);
      seenOrderStatusesRef.current.clear();
      return;
    }

    const customerId = profile.id;
    let active = true;

    async function syncCustomerOrders() {
      try {
        const list = dedupeOrders(await fetchCustomerOrders(customerId));

        if (!active) return;

        setCustomerOrders(list);

        // Seed initial statuses without sending old notifications.
        list.forEach((order) => {
          if (!seenOrderStatusesRef.current.has(order.id)) {
            seenOrderStatusesRef.current.set(order.id, order.status);
          }
        });
      } catch (error: any) {
        console.error(
          "Could not refresh customer orders:",
          error?.message || error,
        );
      }
    }

    void syncCustomerOrders();

    const channel = supabase
      .channel(`customer-orders-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `customer_id=eq.${profile.id}`,
        },
        (payload) => {
          const updated = payload.new as OrderRecord | undefined;
          const oldRow = payload.old as Partial<OrderRecord> | undefined;
          const orderId = updated?.id || oldRow?.id;

          if (updated?.status && orderId) {
            const previousStatus =
              seenOrderStatusesRef.current.get(orderId) || oldRow?.status;

            if (previousStatus && previousStatus !== updated.status) {
              const notification = getOrderNotification(
                updated.status,
                updated.store_name || "the store",
              );

              if (notification) {
                void pushCustomerNotif(
                  notification.title,
                  notification.message,
                  notification.type,
                );
              }

              if (updated.status === "delivered") {
                setChatOrderId(null);
              }
            }

            seenOrderStatusesRef.current.set(orderId, updated.status);
          }

          void syncCustomerOrders();
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [profile?.id, profile?.role]);

  // ======================================
  // INITIAL APP DATA
  // ======================================

  async function loadInitialData() {
    setLoading(true);

    try {
      const currentProfile = await fetchCurrentProfile();

      setProfile(currentProfile);

      if (currentProfile?.role === "seller") {
        const myStore = await fetchSellerStore(currentProfile.id);
        setStore(myStore);
      } else {
        setStore(null);
      }
    } catch (error: any) {
      console.error("Load error:", error?.message || error);
    } finally {
      setLoading(false);
    }
  }

  // ======================================
  // AUTH SUCCESS
  // ======================================

  async function handleAuthSuccess(loggedInProfile: UserProfile) {
    setProfile(loggedInProfile);

    setNotifications([]);
    setExtraUnreadNotifications(0);
    setUnreadMessages(0);

    seenOrderStatusesRef.current.clear();

    if (loggedInProfile.role === "seller") {
      const myStore = await fetchSellerStore(loggedInProfile.id);
      setStore(myStore);
    } else {
      setStore(null);

      if (loggedInProfile.role !== "customer") {
        setCart({});
      }
    }
  }

  // ======================================
  // SIGN OUT
  // ======================================

  async function handleSignOut() {
    try {
      await signOutUser();

      setProfile(null);
      setStore(null);
      setCart({});
      setCustomerOrders([]);
      setChatOrderId(null);

      setNotifications([]);
      setNotificationsVisible(false);
      setNotificationsLoading(false);
      setExtraUnreadNotifications(0);
      setUnreadMessages(0);

      seenOrderStatusesRef.current.clear();
    } catch (error: any) {
      Alert.alert(
        "Sign Out Error",
        error?.message || "Could not sign out. Please try again.",
      );
    }
  }

  // ======================================
  // CART
  // ======================================

  function addToCart(productId: number) {
    if (profile && profile.role !== "customer") {
      return;
    }

    setCart((previous) => ({
      ...previous,
      [productId]: (previous[productId] || 0) + 1,
    }));
  }

  function updateCartQty(productId: number, delta: number) {
    setCart((previous) => {
      const nextQuantity = (previous[productId] || 0) + delta;

      if (nextQuantity <= 0) {
        const updated = { ...previous };
        delete updated[productId];
        return updated;
      }

      return {
        ...previous,
        [productId]: nextQuantity,
      };
    });
  }

  function removeFromCart(productId: number) {
    setCart((previous) => {
      const updated = { ...previous };
      delete updated[productId];
      return updated;
    });
  }

  // ======================================
  // OPEN NOTIFICATIONS
  // ======================================

  function showNotifications() {
    if (!profile) {
      setAuthVisible(true);
      return;
    }

    setExtraUnreadNotifications(0);
    setNotificationsVisible(true);

    void refreshNotifications(profile.id);
  }

  // ======================================
  // OPEN CUSTOMER MESSAGES
  // ======================================

  function showMessages() {
    setUnreadMessages(0);

    if (customerOrders[0]) {
      setChatOrderId(customerOrders[0].id);
    } else {
      Alert.alert(
        "Messages",
        "There is no active customer order chat right now.",
      );
    }
  }

  // ======================================
  // OPEN CHAT FOR AN ORDER
  // ======================================

  function openOrderChat(orderId: string) {
    setUnreadMessages(0);
    setChatOrderId(orderId);
  }

  // ======================================
  // DOWNLOAD RECEIPT
  // ======================================

  async function handleDownloadReceipt(order: OrderRecord) {
    try {
      const { data: items, error } = await supabase
        .from("order_items")
        .select("item_name, quantity, unit, actual_price")
        .eq("order_id", order.id);

      if (error) {
        throw error;
      }

      const list = items ?? [];
      const Print = getOptionalExpoPrint();
      const Sharing = getOptionalExpoSharing();

      if (Print?.printToFileAsync) {
        const rows = list
          .map(
            (item: any) => `
              <tr>
                <td>${item.item_name}</td>
                <td>${item.quantity} ${item.unit}</td>
                <td>₱${Number(item.actual_price).toFixed(2)}</td>
              </tr>
            `,
          )
          .join("");

        const html = `
          <html>
            <body style="font-family: Arial, sans-serif; padding: 24px; color: #19251D;">
              <h2 style="color: #123D2B;">eMarket Rodriguez</h2>
              <p><strong>Order ID:</strong> ${order.id}</p>
              <p><strong>Store:</strong> ${order.store_name} (${order.barangay})</p>
              <p><strong>Status:</strong> ${order.status.replace(/_/g, " ").toUpperCase()}</p>

              <table
                border="1"
                cellpadding="9"
                cellspacing="0"
                width="100%"
                style="border-collapse: collapse; border-color: #E5EAE4;"
              >
                <tr>
                  <th align="left">Item</th>
                  <th align="left">Quantity</th>
                  <th align="left">Price</th>
                </tr>
                ${rows}
              </table>

              <h3>Total: ₱${Number(order.total_amount).toFixed(2)}</h3>
            </body>
          </html>
        `;

        const { uri } = await Print.printToFileAsync({
          html,
        });

        if (Sharing?.isAvailableAsync && (await Sharing.isAvailableAsync())) {
          await Sharing.shareAsync(uri);
          return;
        }

        Alert.alert("Receipt Created", `Your receipt was saved at: ${uri}`);
        return;
      }

      const itemLines = list
        .map(
          (item: any) =>
            `- ${item.item_name} (${item.quantity} ${item.unit}): ₱${Number(
              item.actual_price,
            ).toFixed(2)}`,
        )
        .join("\n");

      await Share.share({
        title: "eMarket Rodriguez Receipt",
        message: [
          "eMarket Rodriguez Receipt",
          `Order ID: ${order.id}`,
          `Store: ${order.store_name} (${order.barangay})`,
          `Status: ${order.status.replace(/_/g, " ").toUpperCase()}`,
          itemLines || "Items unavailable",
          `Total: ₱${Number(order.total_amount).toFixed(2)}`,
        ].join("\n"),
      });
    } catch (error: any) {
      Alert.alert(
        "Receipt Error",
        error?.message || "Could not create your receipt.",
      );
    }
  }

  // ======================================
  // CHECKOUT
  // ======================================

  async function handleConfirmBuy(notes: {
    sellerNote: string;
    riderNote: string;
  }): Promise<void> {
    // Do not swallow checkout errors. CartModal needs to know when the
    // order failed so it can keep the cart open and preserve the notes.
    if (!profile || profile.role !== "customer") {
      throw new Error(
        "Please sign in with a customer account before placing an order.",
      );
    }

    const entries = Object.entries(cart)
      .map(([id, quantity]) => ({
        productId: Number(id),
        quantity: Number(quantity),
      }))
      .filter(
        (item) =>
          Number.isFinite(item.productId) &&
          item.productId > 0 &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0,
      );

    if (entries.length === 0) {
      throw new Error("Your cart is empty.");
    }

    const { data: productRows, error } = await supabase
      .from("products")
      .select(
        "id, store_id, estimated_price, stock_qty, in_stock, is_active, stores(name)",
      )
      .in(
        "id",
        entries.map((entry) => entry.productId),
      )
      .eq("is_active", true);

    if (error) {
      throw new Error(error.message);
    }

    if (!productRows || productRows.length !== entries.length) {
      throw new Error(
        "One or more selected products are no longer available. Please refresh your cart.",
      );
    }

    const productMap = new Map<number, any>();

    productRows.forEach((row: any) => {
      productMap.set(Number(row.id), row);
    });

    const storeIds = new Set(
      productRows
        .map((row: any) => row.store_id)
        .filter((id: string | null) => Boolean(id)),
    );

    if (storeIds.size !== 1) {
      throw new Error(
        "Please order from one store at a time. Remove products from other stores before checking out.",
      );
    }

    const priceMap = new Map<number, number>();

    let storeName = "Local Market Store";
    let storeId: string | null = null;

    for (const entry of entries) {
      const product = productMap.get(entry.productId);

      if (!product) {
        throw new Error(
          "One of the selected products could not be found. Please refresh your cart.",
        );
      }

      const stockQty = Math.max(0, Number(product.stock_qty) || 0);

      if (!product.in_stock || stockQty <= 0) {
        throw new Error(
          `Sorry, ${product.id} is currently unavailable. Please refresh your cart.`,
        );
      }

      if (stockQty < entry.quantity) {
        throw new Error(
          `There is not enough stock for one of your selected items. Only ${stockQty} available.`,
        );
      }

      const price = Number(product.estimated_price);

      if (!Number.isFinite(price) || price <= 0) {
        throw new Error(
          "A product has an invalid price. Please refresh your cart.",
        );
      }

      priceMap.set(entry.productId, price);

      if (!storeId) {
        storeId = product.store_id;
      }

      if (product.stores?.name) {
        storeName = product.stores.name;
      }
    }

    if (!storeId) {
      throw new Error("Could not determine the store for this order.");
    }

    const items = entries.map((entry) => ({
      productId: entry.productId,
      quantity: entry.quantity,
      price: priceMap.get(entry.productId) ?? 0,
    }));

    const totalAmount = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );

    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      throw new Error(
        "The total amount could not be calculated. Please refresh the marketplace and try again.",
      );
    }

    // placeOrder performs a second inventory validation before saving.
    const order = await placeOrder({
      customerId: profile.id,
      storeId,
      barangay: homeBarangay,
      storeName,
      totalAmount,
      sellerNote: notes.sellerNote,
      riderNote: notes.riderNote,
      items,
    });

    // Only clear the cart after the order is successfully created.
    seenOrderStatusesRef.current.set(order.id, order.status);

    setCustomerOrders((previous) => dedupeOrders([order, ...previous]));

    setCart({});

    // Save the order notification. A notification failure does not undo
    // an order that has already been successfully placed.
    void pushCustomerNotif(
      "Order Placed!",
      `Your order from ${storeName} totals ₱${totalAmount.toFixed(2)}.`,
      "order_placed",
    );
  }

  // ======================================
  // APP UI
  // ======================================

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <StatusBar barStyle="dark-content" />

        <View style={styles.container}>
          <Header
            cartCount={totalItems}
            showCart={isCustomer}
            onPressCart={() => setCartVisible(true)}
            unreadNotifications={unreadNotifications}
            unreadMessages={unreadMessages}
            onPressNotifications={profile ? showNotifications : undefined}
            onPressMessages={isCustomer ? showMessages : undefined}
          />

          {/* ACCOUNT BAR */}

          <View style={styles.accountBar}>
            {profile ? (
              <>
                <View style={styles.accountIdentity}>
                  <View style={styles.accountAvatar}>
                    <Text style={styles.accountAvatarText}>
                      {(profile.full_name || "U")
                        .trim()
                        .charAt(0)
                        .toUpperCase()}
                    </Text>
                  </View>

                  <View style={styles.accountCopy}>
                    <Text style={styles.accountText} numberOfLines={1}>
                      {profile.full_name || "My Account"}
                    </Text>

                    <Text style={styles.accountRole}>
                      {getRoleLabel(profile.role)}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.logoutButton}
                  onPress={handleSignOut}
                  activeOpacity={0.8}
                >
                  <Text style={styles.logoutText}>Log Out</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.accountIdentity}>
                  <View style={styles.guestAvatar}>
                    <Text style={styles.guestAvatarText}>G</Text>
                  </View>

                  <View style={styles.accountCopy}>
                    <Text style={styles.accountText}>Browsing as Guest</Text>

                    <Text style={styles.accountRole}>
                      Sign in to place an order
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.loginButton}
                  onPress={() => setAuthVisible(true)}
                  activeOpacity={0.85}
                >
                  <Text style={styles.loginButtonText}>Log In</Text>
                </TouchableOpacity>
              </>
            )}
          </View>

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.loadingText}>Loading eMarket...</Text>
            </View>
          ) : profile?.role === "rider" ? (
            <RiderMapScreen riderId={profile.id} onOpenChat={openOrderChat} />
          ) : profile?.role === "seller" ? (
            store ? (
              <View style={styles.sellerScreen}>
                <SellerDashboard
                  store={store}
                  refreshSignal={refreshSignal}
                  onOpenPostProduct={() => setAddProductVisible(true)}
                  onStoreUpdated={setStore}
                  onUnreadNotif={() =>
                    setExtraUnreadNotifications((count) => count + 1)
                  }
                  onOpenChat={openOrderChat}
                />
              </View>
            ) : (
              <View style={styles.centerBox}>
                <View style={styles.emptyStateCard}>
                  <Text style={styles.emptyTitle}>
                    No store found for this seller
                  </Text>

                  <Text style={styles.emptyText}>
                    Your seller account is signed in, but there is no store
                    connected to your profile yet.
                  </Text>
                </View>
              </View>
            )
          ) : (
            <View style={styles.customerArea}>
              {isCustomer && customerOrders.length > 0 && (
                <View style={styles.queueWrap}>
                  <View style={styles.queueHeading}>
                    <Text style={styles.queueTitle}>Your Active Orders</Text>

                    <Text style={styles.queueCount}>
                      {customerOrders.length}
                    </Text>
                  </View>

                  {dedupeOrders(customerOrders).map((order) => {
                    const currentIndex = TRACKER_STEPS.findIndex(
                      (step) => step.key === order.status,
                    );

                    const canDownloadReceipt = [
                      "ready_for_pickup",
                      "accepted",
                      "on_the_way",
                      "delivered",
                    ].includes(order.status);

                    return (
                      <View key={order.id} style={styles.orderBanner}>
                        <View style={styles.orderHeaderRow}>
                          <View style={styles.orderTitleCopy}>
                            <Text
                              style={styles.orderBannerTitle}
                              numberOfLines={1}
                            >
                              {order.store_name}
                            </Text>

                            <Text style={styles.orderBannerAmount}>
                              ₱{Number(order.total_amount).toFixed(2)}
                            </Text>

                            <Text style={styles.orderBannerMeta}>
                              {order.status.replace(/_/g, " ").toUpperCase()}
                            </Text>
                          </View>

                          <TouchableOpacity
                            style={styles.messageButton}
                            onPress={() => openOrderChat(order.id)}
                            activeOpacity={0.8}
                          >
                            <Text style={styles.messageButtonText}>Chat</Text>
                          </TouchableOpacity>
                        </View>

                        <View style={styles.trackerRow}>
                          {TRACKER_STEPS.map((step, index) => {
                            const done = currentIndex >= index;

                            return (
                              <View key={step.key} style={styles.trackerStep}>
                                <View
                                  style={[
                                    styles.trackerDot,
                                    done && styles.trackerDotDone,
                                  ]}
                                />

                                <Text
                                  style={[
                                    styles.trackerLabel,
                                    done && styles.trackerLabelDone,
                                  ]}
                                >
                                  {step.label}
                                </Text>
                              </View>
                            );
                          })}
                        </View>

                        {canDownloadReceipt && (
                          <TouchableOpacity
                            style={styles.receiptButton}
                            onPress={() => handleDownloadReceipt(order)}
                            activeOpacity={0.85}
                          >
                            <ReceiptIcon size={15} color="#FFFFFF" />

                            <Text style={styles.receiptButtonText}>
                              Download Receipt
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}

              <View style={styles.marketInset}>
                <CustomerMarket
                  customerId={isCustomer ? profile.id : null}
                  defaultBarangay={homeBarangay}
                  cart={cart}
                  onAddToCart={addToCart}
                  refreshSignal={refreshSignal}
                />
              </View>
            </View>
          )}
        </View>

        {/* AUTH */}

        <AuthModal
          visible={authVisible}
          onClose={() => setAuthVisible(false)}
          onSuccess={handleAuthSuccess}
        />

        {/* CART */}

        <CartModal
          visible={cartVisible}
          cart={cart}
          barangay={homeBarangay}
          onClose={() => setCartVisible(false)}
          onUpdateQty={updateCartQty}
          onRemoveItem={removeFromCart}
          onConfirmBuy={handleConfirmBuy}
        />

        {/* NOTIFICATION CENTER */}

        {profile && (
          <NotificationsModal
            visible={notificationsVisible}
            notifications={notifications}
            loading={notificationsLoading}
            onClose={() => setNotificationsVisible(false)}
            onMarkRead={handleMarkNotificationRead}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onDeleteAll={handleDeleteAllNotifications}
          />
        )}

        {/* ORDER CHAT */}

        {profile && (
          <OrderChatModal
            visible={!!chatOrderId}
            orderId={chatOrderId}
            currentUserId={profile.id}
            currentRole={profile.role}
            onClose={() => setChatOrderId(null)}
          />
        )}

        {/* ADD PRODUCT */}

        {store && (
          <AddProductModal
            visible={addProductVisible}
            storeId={store.id}
            onClose={() => setAddProductVisible(false)}
            onCreated={() => setRefreshSignal((count) => count + 1)}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },

  loadingText: {
    color: COLORS.secondary,
    fontSize: 14,
    fontWeight: "600",
  },

  // ACCOUNT BAR

  accountBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 70,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 5,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: "#1A3828",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.045,
    shadowRadius: 8,
    elevation: 2,
  },

  accountIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    marginRight: 10,
  },

  accountAvatar: {
    width: 39,
    height: 39,
    borderRadius: 13,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },

  accountAvatarText: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "900",
  },

  guestAvatar: {
    width: 39,
    height: 39,
    borderRadius: 13,
    backgroundColor: "#F0F2ED",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },

  guestAvatarText: {
    color: COLORS.secondary,
    fontSize: 15,
    fontWeight: "900",
  },

  accountCopy: {
    flex: 1,
    minWidth: 0,
  },

  accountText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },

  accountRole: {
    color: COLORS.secondary,
    fontSize: 12,
    fontWeight: "500",
    marginTop: 3,
  },

  loginButton: {
    minHeight: 43,
    paddingHorizontal: 17,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  loginButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },

  logoutButton: {
    minHeight: 42,
    paddingHorizontal: 13,
    borderRadius: 10,
    backgroundColor: "#FCEFED",
    alignItems: "center",
    justifyContent: "center",
  },

  logoutText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: "800",
  },

  // CUSTOMER LAYOUT

  customerArea: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },

  marketInset: {
    flex: 1,
    minWidth: 0,
    width: "100%",
    overflow: "visible",
  },

  queueWrap: {
    width: "100%",
    padding: 12,
    marginBottom: 12,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 10,
  },

  queueHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  queueTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },

  queueCount: {
    minWidth: 25,
    height: 25,
    paddingHorizontal: 6,
    borderRadius: 8,
    overflow: "hidden",
    textAlign: "center",
    textAlignVertical: "center",
    backgroundColor: COLORS.primaryLight,
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "800",
  },

  orderBanner: {
    width: "100%",
    padding: 12,
    borderRadius: 13,
    backgroundColor: "#F7FAF6",
    borderWidth: 1,
    borderColor: "#E4EDE4",
    gap: 10,
  },

  orderHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  orderTitleCopy: {
    flex: 1,
    minWidth: 0,
  },

  orderBannerTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
  },

  orderBannerAmount: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "800",
    marginTop: 2,
  },

  orderBannerMeta: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
    letterSpacing: 0.35,
  },

  messageButton: {
    minHeight: 42,
    paddingHorizontal: 13,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  messageButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  trackerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingTop: 2,
  },

  trackerStep: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
  },

  trackerDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: "#D8DED7",
    marginBottom: 5,
  },

  trackerDotDone: {
    backgroundColor: COLORS.green,
  },

  trackerLabel: {
    color: COLORS.muted,
    fontSize: 10,
    textAlign: "center",
  },

  trackerLabelDone: {
    color: COLORS.primary,
    fontWeight: "800",
  },

  receiptButton: {
    minHeight: 43,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    borderRadius: 10,
  },

  receiptButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  // SELLER AND EMPTY STATES

  sellerScreen: {
    flex: 1,
    minWidth: 0,
  },

  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 24,
  },

  emptyStateCard: {
    width: "100%",
    maxWidth: 420,
    padding: 22,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
  },

  emptyTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },

  emptyText: {
    color: COLORS.secondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 8,
  },
});
