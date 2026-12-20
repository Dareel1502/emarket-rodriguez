import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { OrderChatModal } from "./components/OrderChatModal";
import { RiderMapScreen } from "./components/RiderMapScreen";
import { SellerDashboard } from "./components/SellerDashboard";
import { supabase } from "./lib/supabase";
import { fetchCurrentProfile, signOutUser, UserProfile } from "./services/auth";
import { fetchSellerStore } from "./services/marketplace";
import {
  fetchCustomerActiveOrder,
  OrderRecord,
  placeOrder,
} from "./services/orders";
import { Store } from "./types";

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
  const [activeCustomerOrder, setActiveCustomerOrder] =
    useState<OrderRecord | null>(null);

  useEffect(() => {
    loadInitialData();
  }, []);

  // Listen for live status updates on the customer's active order
  useEffect(() => {
    if (profile?.role !== "customer") {
      setActiveCustomerOrder(null);
      return;
    }

    fetchCustomerActiveOrder(profile.id).then(setActiveCustomerOrder);

    const channel = supabase
      .channel(`customer-order-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `customer_id=eq.${profile.id}`,
        },
        (payload) => {
          const updated = payload.new as OrderRecord;
          if (!updated) return;
          if (updated.status === "delivered") {
            setActiveCustomerOrder(null);
            setChatOrderId(null);
            Alert.alert(
              "Order Delivered!",
              "Your order has been delivered. Thank you for buying from your barangay Suki store!",
            );
          } else {
            setActiveCustomerOrder(updated);
            if (updated.status === "accepted") {
              Alert.alert(
                "Rider Accepted!",
                'A rider accepted your delivery. Tap "Message Rider" to coordinate.',
              );
            }
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.id, profile?.role]);

  async function loadInitialData() {
    setLoading(true);
    try {
      const currentProfile = await fetchCurrentProfile();
      setProfile(currentProfile);
      if (currentProfile?.role === "seller") {
        const myStore = await fetchSellerStore(currentProfile.id);
        setStore(myStore);
      }
    } catch (err: any) {
      console.error("Load error:", err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleAuthSuccess(loggedInProfile: UserProfile) {
    setProfile(loggedInProfile);
    if (loggedInProfile.role === "seller") {
      const myStore = await fetchSellerStore(loggedInProfile.id);
      setStore(myStore);
    } else {
      setStore(null);
      setCart({});
    }
  }

  async function handleSignOut() {
    await signOutUser();
    setProfile(null);
    setStore(null);
    setCart({});
    setActiveCustomerOrder(null);
    setChatOrderId(null);
  }

  function addToCart(productId: number) {
    if (profile && profile.role !== "customer") return;
    setCart((prev) => ({ ...prev, [productId]: (prev[productId] || 0) + 1 }));
  }

  async function handleConfirmBuy(note: string) {
    if (!profile) {
      Alert.alert("Log in required", "Please sign in as a customer to buy.");
      return;
    }

    const entries = Object.entries(cart)
      .map(([id, qty]) => ({ productId: Number(id), quantity: qty }))
      .filter((item) => item.quantity > 0);

    if (entries.length === 0) return;

    const { data: productRows, error } = await supabase
      .from("products")
      .select("id, store_id, estimated_price, stores(name)")
      .in(
        "id",
        entries.map((e) => e.productId),
      );

    if (error) throw new Error(error.message);

    const priceMap = new Map<number, number>();
    let storeName = "Local Market Store";
    let storeId: string | null = null;
    (productRows ?? []).forEach((row: any) => {
      priceMap.set(row.id, Number(row.estimated_price) || 0);
      if (row.store_id && !storeId) storeId = row.store_id;
      if (row.stores?.name) storeName = row.stores.name;
    });

    const items = entries.map((e) => ({
      productId: e.productId,
      quantity: e.quantity,
      price: priceMap.get(e.productId) ?? 0,
    }));

    const totalAmount = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );

    const order = await placeOrder({
      customerId: profile.id,
      storeId,
      barangay: (profile as any)?.barangay || "San Jose",
      storeName,
      totalAmount,
      customerNote: note,
      items,
    });

    setActiveCustomerOrder(order);
    setCart({});
    Alert.alert(
      "Order Placed!",
      "Waiting for a rider to accept your delivery. You will be notified live.",
    );
  }

  const isCustomer = profile?.role === "customer";
  const totalItems = Object.values(cart).reduce((sum, qty) => sum + qty, 0);
  const homeBarangay = (profile as any)?.barangay || "San Jose";

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <StatusBar barStyle="dark-content" />

        <View style={styles.container}>
          <Header
            cartCount={totalItems}
            showCart={isCustomer}
            onPressCart={() => setCartVisible(true)}
          />

          <View style={styles.accountBar}>
            {profile ? (
              <>
                <Text style={styles.accountText}>
                  {profile.full_name} ({profile.role})
                </Text>
                <TouchableOpacity onPress={handleSignOut}>
                  <Text style={styles.logoutText}>Log Out</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.accountText}>Browsing as Guest</Text>
                <TouchableOpacity
                  style={styles.loginBtn}
                  onPress={() => setAuthVisible(true)}
                >
                  <Text style={styles.loginBtnText}>Log In / Sign Up</Text>
                </TouchableOpacity>
              </>
            )}
          </View>

          {loading ? (
            <ActivityIndicator
              size="large"
              color="#16a34a"
              style={{ marginTop: 40 }}
            />
          ) : profile?.role === "rider" ? (
            <RiderMapScreen
              riderId={profile.id}
              onOpenChat={(orderId) => setChatOrderId(orderId)}
            />
          ) : profile?.role === "seller" ? (
            store ? (
              <SellerDashboard
                store={store}
                refreshSignal={refreshSignal}
                onOpenPostProduct={() => setAddProductVisible(true)}
                onStoreUpdated={setStore}
              />
            ) : (
              <View style={styles.centerBox}>
                <Text style={styles.emptyTitle}>
                  No store found for this seller
                </Text>
              </View>
            )
          ) : (
            <View style={styles.flex}>
              {isCustomer && activeCustomerOrder && (
                <View style={styles.orderBanner}>
                  <View style={styles.flex}>
                    <Text style={styles.orderBannerTitle}>
                      Order Status: {activeCustomerOrder.status.toUpperCase()}
                    </Text>
                    <Text style={styles.orderBannerMeta}>
                      ₱{Number(activeCustomerOrder.total_amount).toFixed(2)} •{" "}
                      {activeCustomerOrder.barangay}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.messageBtn}
                    onPress={() => setChatOrderId(activeCustomerOrder.id)}
                  >
                    <Text style={styles.messageBtnText}>Message Rider</Text>
                  </TouchableOpacity>
                </View>
              )}

              <CustomerMarket
                customerId={isCustomer ? profile.id : null}
                defaultBarangay={homeBarangay}
                cart={cart}
                onAddToCart={addToCart}
              />
            </View>
          )}
        </View>

        <AuthModal
          visible={authVisible}
          onClose={() => setAuthVisible(false)}
          onSuccess={handleAuthSuccess}
        />

        <CartModal
          visible={cartVisible}
          totalItems={totalItems}
          estimatedTotal={0}
          barangay={homeBarangay}
          onClose={() => setCartVisible(false)}
          onConfirmBuy={handleConfirmBuy}
        />

        {profile && (
          <OrderChatModal
            visible={!!chatOrderId}
            orderId={chatOrderId}
            currentUserId={profile.id}
            currentRole={profile.role}
            onClose={() => setChatOrderId(null)}
          />
        )}

        {store && (
          <AddProductModal
            visible={addProductVisible}
            storeId={store.id}
            onClose={() => setAddProductVisible(false)}
            onCreated={() => setRefreshSignal((n) => n + 1)}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  flex: { flex: 1 },
  accountBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#f1f5f9",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  accountText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    textTransform: "capitalize",
  },
  loginBtn: {
    backgroundColor: "#0f172a",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  loginBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "600" },
  logoutText: { color: "#dc2626", fontSize: 12, fontWeight: "600" },
  orderBanner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#dcfce7",
    borderBottomWidth: 1,
    borderBottomColor: "#86efac",
    gap: 10,
  },
  orderBannerTitle: { fontSize: 13, fontWeight: "800", color: "#14532d" },
  orderBannerMeta: { fontSize: 12, color: "#166534" },
  messageBtn: {
    backgroundColor: "#16a34a",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  messageBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "700" },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: "#0f172a" },
});
