import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";

import { supabase } from "../lib/supabase";

import {
  dedupeOrders,
  fetchStoreOrders,
  OrderRecord,
  updateOrderStatus,
} from "../services/orders";

import {
  adjustSellerProductStock,
  archiveSellerProduct,
  updateSellerProduct,
} from "../services/sellerProducts";

import {
  formatBusinessHours,
  normalizeBusinessHours,
  updateStoreSettings,
} from "../services/marketplace";

import {
  BUSINESS_DAYS,
  BusinessDayKey,
  BusinessHours,
  CATEGORIES,
  ManualStoreStatus,
  Store,
} from "../types";

import { COLORS, RADII, SHADOWS } from "./theme";

interface SellerDashboardProps {
  store: Store;
  refreshSignal: number;
  onOpenPostProduct: () => void;
  onStoreUpdated: (store: Store) => void;
  onUnreadNotif?: () => void;
  onOpenChat?: (orderId: string) => void;
}

interface ProductRow {
  id: number;
  store_id: string;
  name: string;
  category: string;
  unit: string;
  estimated_price: number;
  stock_qty: number;
  image_url: string | null;
  in_stock: boolean;
  is_active: boolean;
}

interface InventoryLogRow {
  id: string;
  product_id: number | null;
  product_name: string | null;
  change_qty: number;
  remaining_qty: number | null;
  reason: string;
  created_at: string;
}

const PRODUCT_SELECT =
  "id, store_id, name, category, unit, estimated_price, stock_qty, image_url, in_stock, is_active";

const LOG_SELECT =
  "id, product_id, product_name, change_qty, remaining_qty, reason, created_at";

function isValidBusinessTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value);

  if (!match) return false;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  return hours <= 23 && minutes <= 59;
}

export function SellerDashboard({
  store,
  refreshSignal,
  onOpenPostProduct,
  onStoreUpdated,
  onUnreadNotif,
  onOpenChat,
}: SellerDashboardProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [logs, setLogs] = useState<InventoryLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [updatingStockId, setUpdatingStockId] = useState<number | null>(null);
  const [removingProductId, setRemovingProductId] = useState<number | null>(
    null,
  );

  // Product editor
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("Meat");
  const [editPrice, setEditPrice] = useState("");
  const [editUnit, setEditUnit] = useState("");
  const [editStock, setEditStock] = useState("");
  const [editImageUri, setEditImageUri] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Store settings
  const [editStoreVisible, setEditStoreVisible] = useState(false);
  const [storeName, setStoreName] = useState(store.name || "");
  const [storeBarangay, setStoreBarangay] = useState(
    store.barangay || "San Jose",
  );
  const [businessHours, setBusinessHours] = useState<BusinessHours>(() =>
    normalizeBusinessHours(store.business_hours),
  );
  const [manualStatus, setManualStatus] = useState<ManualStoreStatus>(
    store.manual_status || "auto",
  );
  const [savingStore, setSavingStore] = useState(false);
  const [changingStoreStatus, setChangingStoreStatus] = useState(false);

  // Keep the newest callback without rebuilding the realtime subscription.
  const onUnreadNotifRef = useRef(onUnreadNotif);

  useEffect(() => {
    onUnreadNotifRef.current = onUnreadNotif;
  }, [onUnreadNotif]);

  // =========================================
  // SYNC STORE PROPS
  // =========================================

  useEffect(() => {
    setStoreName(store.name || "");
    setStoreBarangay(store.barangay || "San Jose");
    setBusinessHours(normalizeBusinessHours(store.business_hours));
    setManualStatus(store.manual_status || "auto");
  }, [store]);

  // =========================================
  // LOAD PRODUCTS
  // =========================================

  const fetchProductsForStore = useCallback(async () => {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("store_id", store.id)
      .eq("is_active", true)
      .order("id", { ascending: false });

    if (error) {
      Alert.alert("Products Error", error.message);
      return;
    }

    setProducts(
      ((data ?? []) as ProductRow[]).map((product) => ({
        ...product,
        stock_qty: Number(product.stock_qty) || 0,
        in_stock: Number(product.stock_qty) > 0,
      })),
    );
  }, [store.id]);

  // =========================================
  // LOAD INVENTORY LOGS
  // =========================================

  const fetchLogsForStore = useCallback(async () => {
    const { data, error } = await supabase
      .from("inventory_logs")
      .select(LOG_SELECT)
      .eq("store_id", store.id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      Alert.alert("Inventory Logs Error", error.message);
      return;
    }

    setLogs((data ?? []) as InventoryLogRow[]);
  }, [store.id]);

  // =========================================
  // LOAD DASHBOARD
  // =========================================

  const loadAll = useCallback(async () => {
    setLoading(true);

    try {
      const [orderList, productResult, logResult] = await Promise.all([
        fetchStoreOrders(store.id),

        supabase
          .from("products")
          .select(PRODUCT_SELECT)
          .eq("store_id", store.id)
          .eq("is_active", true)
          .order("id", { ascending: false }),

        supabase
          .from("inventory_logs")
          .select(LOG_SELECT)
          .eq("store_id", store.id)
          .order("created_at", { ascending: false })
          .limit(30),
      ]);

      setOrders(dedupeOrders(orderList));

      if (productResult.error) {
        Alert.alert("Products Error", productResult.error.message);
      } else {
        setProducts(
          ((productResult.data ?? []) as ProductRow[]).map((product) => ({
            ...product,
            stock_qty: Number(product.stock_qty) || 0,
            in_stock: Number(product.stock_qty) > 0,
          })),
        );
      }

      if (logResult.error) {
        Alert.alert("Inventory Logs Error", logResult.error.message);
      } else {
        setLogs((logResult.data ?? []) as InventoryLogRow[]);
      }
    } catch (err: any) {
      Alert.alert(
        "Dashboard Error",
        err.message || "Could not load dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [store.id]);

  useEffect(() => {
    loadAll();
  }, [loadAll, refreshSignal]);

  // =========================================
  // REALTIME DATABASE LISTENER
  // =========================================

  useEffect(() => {
    const channel = supabase
      .channel(`seller-live-${store.id}`)

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `store_id=eq.${store.id}`,
        },
        (payload) => {
          const updated = payload.new as OrderRecord | undefined;

          void fetchStoreOrders(store.id)
            .then((list) => {
              setOrders(dedupeOrders(list));
            })
            .catch((error) => {
              console.error("Could not refresh seller orders:", error);
            });

          if (payload.eventType === "INSERT") {
            onUnreadNotifRef.current?.();

            Alert.alert(
              "New Order!",
              `You received a new order worth ₱${Number(
                updated?.total_amount ?? 0,
              ).toFixed(2)}.`,
            );
          }
        },
      )

      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "products",
          filter: `store_id=eq.${store.id}`,
        },
        () => {
          void fetchProductsForStore();
        },
      )

      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "inventory_logs",
          filter: `store_id=eq.${store.id}`,
        },
        () => {
          void fetchLogsForStore();
        },
      )

      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [store.id, fetchProductsForStore, fetchLogsForStore]);

  // =========================================
  // ORDER MANAGEMENT
  // =========================================

  async function handleOrderStatus(
    orderId: string,
    nextStatus: "preparing" | "ready_for_pickup",
  ) {
    if (updatingOrderId) return;

    setUpdatingOrderId(orderId);

    try {
      await updateOrderStatus(orderId, nextStatus);

      setOrders((previous) =>
        dedupeOrders(
          previous.map((order) =>
            order.id === orderId ? { ...order, status: nextStatus } : order,
          ),
        ),
      );

      if (nextStatus === "ready_for_pickup") {
        Alert.alert(
          "Order Ready!",
          "The rider can now accept this order. The customer has received an update.",
        );
      }
    } catch (err: any) {
      Alert.alert("Order Error", err.message || "Could not update order.");
    } finally {
      setUpdatingOrderId(null);
    }
  }

  // =========================================
  // PRODUCT EDITING
  // =========================================

  function openEditModal(product: ProductRow) {
    setEditingProduct(product);
    setEditName(product.name);
    setEditCategory(product.category || "Meat");
    setEditPrice(String(product.estimated_price ?? 0));
    setEditUnit(product.unit || "pc");
    setEditStock(String(product.stock_qty ?? 0));
    setEditImageUri(null);
  }

  async function pickEditPhoto() {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission Required",
          "Allow photo access to update your product picture.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]?.uri) {
        setEditImageUri(result.assets[0].uri);
      }
    } catch (err: any) {
      Alert.alert(
        "Photo Error",
        err.message || "Could not open your photo library.",
      );
    }
  }

  async function saveProductEdit() {
    if (!editingProduct || savingEdit) return;

    const parsedPrice = Number(editPrice);
    const parsedStock = Number(editStock);

    if (!editName.trim() || !editUnit.trim()) {
      Alert.alert("Missing Information", "Enter a product name and unit.");
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      Alert.alert("Invalid Price", "Enter a valid product price.");
      return;
    }

    if (
      !Number.isInteger(parsedStock) ||
      !Number.isFinite(parsedStock) ||
      parsedStock < 0
    ) {
      Alert.alert(
        "Invalid Stock",
        "Enter a whole number greater than or equal to zero.",
      );
      return;
    }

    setSavingEdit(true);

    try {
      const updated = await updateSellerProduct({
        productId: editingProduct.id,
        storeId: store.id,
        name: editName.trim(),
        category: editCategory,
        unit: editUnit.trim(),
        estimatedPrice: parsedPrice,
        stockQty: parsedStock,
        imageUri: editImageUri,
      });

      setProducts((previous) =>
        previous.map((product) =>
          product.id === editingProduct.id ? (updated as ProductRow) : product,
        ),
      );

      setEditingProduct(null);
      setEditImageUri(null);

      await fetchLogsForStore();

      Alert.alert("Product Updated", "Your product changes were saved.");
    } catch (err: any) {
      Alert.alert("Update Error", err.message || "Could not update product.");
    } finally {
      setSavingEdit(false);
    }
  }

  // =========================================
  // REMOVE PRODUCT
  // =========================================

  function confirmRemoveProduct(product: ProductRow) {
    Alert.alert(
      "Remove Product",
      `Remove "${product.name}" from your marketplace listing? Existing orders will remain in your order history.`,
      [
        {
          text: "Keep Product",
          style: "cancel",
        },
        {
          text: "Remove Product",
          style: "destructive",
          onPress: () => removeProduct(product),
        },
      ],
    );
  }

  async function removeProduct(product: ProductRow) {
    if (removingProductId !== null) return;
    setRemovingProductId(product.id);

    try {
      await archiveSellerProduct(product.id, store.id);

      setProducts((previous) =>
        previous.filter((item) => item.id !== product.id),
      );

      Alert.alert(
        "Product Removed",
        "The product is now hidden from customers.",
      );
    } catch (err: any) {
      Alert.alert("Remove Error", err.message || "Could not remove product.");
    } finally {
      setRemovingProductId(null);
    }
  }

  // =========================================
  // STOCK MANAGEMENT
  // =========================================

  async function adjustStock(product: ProductRow, delta: number) {
    const nextStock = Math.max(0, product.stock_qty + delta);

    if (nextStock === product.stock_qty || updatingStockId !== null) return;

    setUpdatingStockId(product.id);

    try {
      const updated = await adjustSellerProductStock({
        productId: product.id,
        storeId: store.id,
        productName: product.name,
        currentStock: product.stock_qty,
        delta,
      });

      if (updated) {
        setProducts((previous) =>
          previous.map((item) =>
            item.id === product.id ? (updated as ProductRow) : item,
          ),
        );
      }

      await fetchLogsForStore();
    } catch (err: any) {
      Alert.alert("Stock Error", err.message || "Could not adjust stock.");
    } finally {
      setUpdatingStockId(null);
    }
  }

  // =========================================
  // BUSINESS HOURS
  // =========================================

  function updateDayHours(
    day: BusinessDayKey,
    updates: Partial<BusinessHours[BusinessDayKey]>,
  ) {
    setBusinessHours((previous) => ({
      ...previous,
      [day]: {
        ...previous[day],
        ...updates,
      },
    }));
  }

  async function saveStoreDetails() {
    if (savingStore) return;

    if (!storeName.trim() || !storeBarangay.trim()) {
      Alert.alert(
        "Missing Information",
        "Please enter your store name and barangay.",
      );
      return;
    }

    const invalidDay = BUSINESS_DAYS.find(({ key }) => {
      const day = businessHours[key];

      return (
        day.isOpen &&
        (!isValidBusinessTime(day.open) ||
          !isValidBusinessTime(day.close) ||
          day.open === day.close)
      );
    });

    if (invalidDay) {
      Alert.alert(
        "Invalid Business Hours",
        `Check ${invalidDay.label}. Use HH:MM format, such as 08:00 to 17:00.`,
      );
      return;
    }

    setSavingStore(true);

    try {
      const updatedStore = await updateStoreSettings(store.id, {
        name: storeName.trim(),
        barangay: storeBarangay.trim(),
        business_hours: businessHours,
        manual_status: manualStatus,
        open_hours: formatBusinessHours(businessHours),
      });

      onStoreUpdated(updatedStore);
      setEditStoreVisible(false);

      Alert.alert(
        "Store Settings Saved",
        "Your weekly business hours have been updated.",
      );
    } catch (err: any) {
      Alert.alert(
        "Store Error",
        err.message || "Could not save store settings.",
      );
    } finally {
      setSavingStore(false);
    }
  }

  // =========================================
  // MANUAL STORE STATUS
  // =========================================

  async function toggleStoreStatus() {
    if (changingStoreStatus) return;

    const nextStatus: ManualStoreStatus = store.is_open ? "closed" : "open";

    setChangingStoreStatus(true);

    try {
      const hours = normalizeBusinessHours(store.business_hours);

      const updatedStore = await updateStoreSettings(store.id, {
        name: store.name,
        barangay: store.barangay,
        business_hours: hours,
        manual_status: nextStatus,
        open_hours: formatBusinessHours(hours),
      });

      onStoreUpdated(updatedStore);
    } catch (err: any) {
      Alert.alert(
        "Availability Error",
        err.message || "Could not change store status.",
      );
    } finally {
      setChangingStoreStatus(false);
    }
  }

  // =========================================
  // INVENTORY SUMMARY
  // =========================================

  const totalStock = products.reduce(
    (sum, product) => sum + product.stock_qty,
    0,
  );

  const lowStockCount = products.filter(
    (product) => product.stock_qty > 0 && product.stock_qty <= 5,
  ).length;

  const outOfStockCount = products.filter(
    (product) => product.stock_qty <= 0,
  ).length;

  const isStoreOpen = Boolean(store.is_open);

  function getLogLabel(log: InventoryLogRow) {
    switch (log.reason) {
      case "sale":
        return "Sold";
      case "restock":
        return "Restocked";
      case "initial_stock":
        return "Initial stock";
      case "manual_adjust":
        return "Stock adjustment";
      default:
        return log.reason.replace(/_/g, " ");
    }
  }

  // =========================================
  // PRODUCT ROW
  // =========================================

  function renderProduct({ item }: { item: ProductRow }) {
    const outOfStock = item.stock_qty <= 0;
    const busy = updatingStockId === item.id;
    const removing = removingProductId === item.id;

    return (
      <View style={styles.productCard}>
        {item.image_url ? (
          <Image
            source={{ uri: item.image_url }}
            style={styles.productImage}
            resizeMode="cover"
          />
        ) : (
          <View style={[styles.productImage, styles.imagePlaceholder]}>
            <Text style={styles.placeholderIcon}>🥬</Text>
          </View>
        )}

        <View style={styles.productDetails}>
          <Text style={styles.productCategory}>{item.category}</Text>

          <Text style={styles.productName} numberOfLines={2}>
            {item.name}
          </Text>

          <Text style={styles.productPrice}>
            ₱{Number(item.estimated_price).toFixed(2)}
            <Text style={styles.productUnit}> / {item.unit}</Text>
          </Text>

          <View
            style={[
              styles.stockLabel,
              outOfStock
                ? styles.stockLabelEmpty
                : item.stock_qty <= 5
                  ? styles.stockLabelLow
                  : styles.stockLabelGood,
            ]}
          >
            <Text
              style={[
                styles.stockLabelText,
                outOfStock
                  ? styles.stockTextEmpty
                  : item.stock_qty <= 5
                    ? styles.stockTextLow
                    : styles.stockTextGood,
              ]}
            >
              {outOfStock
                ? "OUT OF STOCK"
                : item.stock_qty <= 5
                  ? `LOW STOCK • ${item.stock_qty} LEFT`
                  : `${item.stock_qty} AVAILABLE`}
            </Text>
          </View>
        </View>

        <View style={styles.productControls}>
          <TouchableOpacity
            style={styles.editProductButton}
            onPress={() => openEditModal(item)}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${item.name}`}
          >
            <Text style={styles.editProductText}>Edit product</Text>
          </TouchableOpacity>

          <View style={styles.stockStepper}>
            <TouchableOpacity
              style={styles.stepButton}
              disabled={busy || item.stock_qty <= 0}
              onPress={() => adjustStock(item, -1)}
              accessibilityRole="button"
              accessibilityLabel={`Decrease ${item.name} stock`}
            >
              <Text style={styles.stepButtonText}>−</Text>
            </TouchableOpacity>

            <Text style={styles.stepValue}>{busy ? "…" : item.stock_qty}</Text>

            <TouchableOpacity
              style={[styles.stepButton, styles.stepPlus]}
              disabled={busy}
              onPress={() => adjustStock(item, 1)}
              accessibilityRole="button"
              accessibilityLabel={`Increase ${item.name} stock`}
            >
              <Text style={styles.stepButtonText}>+</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.removeProductButton}
            onPress={() => confirmRemoveProduct(item)}
            disabled={removing}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${item.name}`}
          >
            <Text style={styles.removeProductText}>
              {removing ? "Removing..." : "Remove"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // =========================================
  // MAIN DASHBOARD
  // =========================================

  return (
    <>
      <FlatList
        data={products}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderProduct}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshing={loading}
        onRefresh={loadAll}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            {/* STORE OVERVIEW */}

            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <View style={styles.heroIcon}>
                  <Text style={styles.heroIconText}>🏪</Text>
                </View>

                <View style={styles.heroIdentity}>
                  <Text style={styles.heroEyebrow}>YOUR BUSINESS</Text>
                  <Text style={styles.heroStoreName}>{store.name}</Text>
                  <Text style={styles.heroLocation}>{store.barangay}</Text>
                </View>

                <View
                  style={[
                    styles.heroStatus,
                    isStoreOpen ? styles.heroOpen : styles.heroClosed,
                  ]}
                >
                  <View
                    style={[
                      styles.heroStatusDot,
                      isStoreOpen ? styles.dotOpen : styles.dotClosed,
                    ]}
                  />
                  <Text style={styles.heroStatusText}>
                    {isStoreOpen ? "OPEN" : "CLOSED"}
                  </Text>
                </View>
              </View>

              <View style={styles.heroActions}>
                <TouchableOpacity
                  style={styles.storeSettingsButton}
                  onPress={() => setEditStoreVisible(true)}
                  activeOpacity={0.82}
                >
                  <Text style={styles.storeSettingsText}>⚙ Store settings</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.statusButton,
                    isStoreOpen ? styles.statusClose : styles.statusOpen,
                  ]}
                  onPress={toggleStoreStatus}
                  disabled={changingStoreStatus}
                  activeOpacity={0.82}
                >
                  {changingStoreStatus ? (
                    <ActivityIndicator color={COLORS.white} size="small" />
                  ) : (
                    <Text style={styles.statusButtonText}>
                      {isStoreOpen ? "Close store" : "Open store"}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.hoursSummary}>
                <Text style={styles.hoursSummaryTitle}>WEEKLY SCHEDULE</Text>
                <Text style={styles.hoursSummaryText}>
                  {store.open_hours || "Configure your business hours"}
                </Text>
              </View>
            </View>

            {/* BUSINESS METRICS */}

            <View style={styles.metricsRow}>
              <View style={styles.metricCard}>
                <Text style={styles.metricIcon}>📦</Text>
                <Text style={styles.metricValue}>{products.length}</Text>
                <Text style={styles.metricLabel}>Products</Text>
              </View>

              <View style={styles.metricCard}>
                <Text style={styles.metricIcon}>📊</Text>
                <Text style={styles.metricValue}>{totalStock}</Text>
                <Text style={styles.metricLabel}>Total stock</Text>
              </View>

              <View style={styles.metricCard}>
                <Text style={styles.metricIcon}>🧾</Text>
                <Text style={styles.metricValue}>{orders.length}</Text>
                <Text style={styles.metricLabel}>Active orders</Text>
              </View>
            </View>

            {/* STOCK WARNINGS */}

            {(lowStockCount > 0 || outOfStockCount > 0) && (
              <View style={styles.stockWarning}>
                <Text style={styles.warningIcon}>⚠</Text>
                <View style={styles.warningBody}>
                  <Text style={styles.warningTitle}>
                    Inventory attention needed
                  </Text>
                  <Text style={styles.warningDescription}>
                    {lowStockCount} low-stock products and {outOfStockCount}{" "}
                    out-of-stock products.
                  </Text>
                </View>
              </View>
            )}

            {/* MAIN ACTIONS */}

            <View style={styles.mainActions}>
              <TouchableOpacity
                style={styles.addProductButton}
                onPress={onOpenPostProduct}
                activeOpacity={0.85}
              >
                <Text style={styles.addProductText}>＋ Add new product</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.refreshButton}
                onPress={loadAll}
                disabled={loading}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Refresh seller dashboard"
              >
                {loading ? (
                  <ActivityIndicator color={COLORS.green} />
                ) : (
                  <Text style={styles.refreshText}>↻</Text>
                )}
              </TouchableOpacity>
            </View>

            {/* INCOMING ORDERS */}

            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionTitle}>Incoming orders</Text>
                <Text style={styles.sectionSubtitle}>
                  Manage your current customer orders.
                </Text>
              </View>

              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{orders.length}</Text>
              </View>
            </View>

            {loading && orders.length === 0 ? (
              <ActivityIndicator
                color={COLORS.green}
                style={{ marginVertical: 18 }}
              />
            ) : orders.length === 0 ? (
              <View style={styles.emptyOrderCard}>
                <Text style={styles.emptyOrderIcon}>🧾</Text>
                <Text style={styles.emptyTitle}>No incoming orders</Text>
                <Text style={styles.emptyDescription}>
                  New customer orders will show up here.
                </Text>
              </View>
            ) : (
              orders.map((order) => (
                <View key={order.id} style={styles.orderCard}>
                  <View style={styles.orderTop}>
                    <View style={styles.orderMain}>
                      <Text style={styles.orderEyebrow}>ORDER RECEIVED</Text>
                      <Text style={styles.orderAmount}>
                        ₱{Number(order.total_amount).toFixed(2)}
                      </Text>
                      <Text style={styles.orderLocation}>
                        Delivery area: {order.barangay}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.orderStatus,
                        order.status === "ready_for_pickup"
                          ? styles.orderStatusReady
                          : order.status === "preparing"
                            ? styles.orderStatusPreparing
                            : styles.orderStatusDefault,
                      ]}
                    >
                      <Text style={styles.orderStatusText}>
                        {order.status.replace(/_/g, " ").toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  {order.seller_note ? (
                    <View style={styles.orderNote}>
                      <Text style={styles.orderNoteLabel}>
                        CUSTOMER REQUEST
                      </Text>
                      <Text style={styles.orderNoteText}>
                        {order.seller_note}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.noOrderNote}>
                      <Text style={styles.noOrderNoteText}>
                        No special seller instructions.
                      </Text>
                    </View>
                  )}

                  {order.status === "pending" && (
                    <TouchableOpacity
                      style={styles.prepareButton}
                      disabled={Boolean(updatingOrderId)}
                      onPress={() => handleOrderStatus(order.id, "preparing")}
                      activeOpacity={0.85}
                    >
                      {updatingOrderId === order.id ? (
                        <ActivityIndicator color={COLORS.white} />
                      ) : (
                        <Text style={styles.orderActionText}>
                          Start preparing
                        </Text>
                      )}
                    </TouchableOpacity>
                  )}

                  {order.status === "preparing" && (
                    <TouchableOpacity
                      style={styles.readyButton}
                      disabled={Boolean(updatingOrderId)}
                      onPress={() =>
                        handleOrderStatus(order.id, "ready_for_pickup")
                      }
                      activeOpacity={0.85}
                    >
                      {updatingOrderId === order.id ? (
                        <ActivityIndicator color={COLORS.white} />
                      ) : (
                        <Text style={styles.orderActionText}>
                          Mark ready for pickup
                        </Text>
                      )}
                    </TouchableOpacity>
                  )}

                  {(order.status === "ready_for_pickup" ||
                    order.status === "accepted" ||
                    order.status === "on_the_way") && (
                    <Text style={styles.orderWaiting}>
                      {order.status === "ready_for_pickup"
                        ? "This order is waiting for a delivery driver."
                        : order.status === "accepted"
                          ? "A delivery driver has accepted this order."
                          : "The order is on its way to the customer."}
                    </Text>
                  )}

                  {onOpenChat && (
                    <TouchableOpacity
                      style={styles.orderChatButton}
                      onPress={() => onOpenChat(order.id)}
                      activeOpacity={0.82}
                      accessibilityRole="button"
                      accessibilityLabel={`Message customer about order ${order.id}`}
                    >
                      <Text style={styles.orderChatText}>
                        ✉ Message customer
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}

            {/* PRODUCTS */}

            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionTitle}>Your products</Text>
                <Text style={styles.sectionSubtitle}>
                  Manage product details and quantities.
                </Text>
              </View>

              <Text style={styles.productCount}>{products.length} listed</Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyProductCard}>
            <Text style={styles.emptyProductIcon}>🥬</Text>
            <Text style={styles.emptyTitle}>No products listed</Text>
            <Text style={styles.emptyDescription}>
              Add your first product to make it available in the marketplace.
            </Text>

            <TouchableOpacity
              style={styles.emptyAddButton}
              onPress={onOpenPostProduct}
              activeOpacity={0.85}
            >
              <Text style={styles.emptyAddText}>＋ Add product</Text>
            </TouchableOpacity>
          </View>
        }
        ListFooterComponent={
          <View style={styles.logsSection}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionTitle}>Inventory activity</Text>
                <Text style={styles.sectionSubtitle}>
                  Track sales and stock adjustments.
                </Text>
              </View>

              <TouchableOpacity
                style={styles.refreshLogsButton}
                onPress={fetchLogsForStore}
                activeOpacity={0.8}
              >
                <Text style={styles.refreshLogs}>Refresh</Text>
              </TouchableOpacity>
            </View>

            {logs.length === 0 ? (
              <View style={styles.emptyLogCard}>
                <Text style={styles.emptyDescription}>
                  No inventory activity recorded yet.
                </Text>
              </View>
            ) : (
              logs.map((log) => {
                const isSale = log.change_qty < 0;

                return (
                  <View key={log.id} style={styles.logCard}>
                    <View
                      style={[
                        styles.logIcon,
                        isSale ? styles.logIconSale : styles.logIconRestock,
                      ]}
                    >
                      <Text style={styles.logIconText}>
                        {isSale ? "↓" : "↑"}
                      </Text>
                    </View>

                    <View style={styles.logBody}>
                      <Text style={styles.logProduct}>
                        {log.product_name ||
                          `Product #${log.product_id ?? "Unknown"}`}
                      </Text>

                      <Text style={styles.logDescription}>
                        {getLogLabel(log)}
                      </Text>

                      <Text style={styles.logDate}>
                        {new Date(log.created_at).toLocaleString("en-PH")}
                      </Text>
                    </View>

                    <View style={styles.logAmounts}>
                      <Text
                        style={[
                          styles.logChange,
                          isSale
                            ? styles.logChangeSale
                            : styles.logChangeRestock,
                        ]}
                      >
                        {log.change_qty > 0
                          ? `+${log.change_qty}`
                          : log.change_qty}
                      </Text>

                      <Text style={styles.logRemaining}>
                        {log.remaining_qty !== null
                          ? `${log.remaining_qty} left`
                          : "—"}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        }
      />

      {/* ================================= */}
      {/* EDIT PRODUCT MODAL */}
      {/* ================================= */}

      <Modal
        visible={!!editingProduct}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!savingEdit) setEditingProduct(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalEyebrow}>PRODUCT MANAGEMENT</Text>
                  <Text style={styles.modalTitle}>Edit product</Text>
                </View>

                <TouchableOpacity
                  style={styles.modalClose}
                  onPress={() => setEditingProduct(null)}
                  disabled={savingEdit}
                  accessibilityRole="button"
                  accessibilityLabel="Close product editor"
                >
                  <Text style={styles.modalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.modalDescription}>
                Update the product information customers see in your store.
              </Text>

              <TouchableOpacity
                style={styles.editPhotoBox}
                onPress={pickEditPhoto}
                disabled={savingEdit}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Change product photo"
              >
                {editImageUri || editingProduct?.image_url ? (
                  <>
                    <Image
                      source={{
                        uri:
                          editImageUri ||
                          editingProduct?.image_url ||
                          undefined,
                      }}
                      style={styles.editPhoto}
                    />
                    <View style={styles.photoOverlay}>
                      <Text style={styles.photoOverlayText}>Change photo</Text>
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.photoIconCircle}>
                      <Text style={styles.photoIcon}>＋</Text>
                    </View>
                    <Text style={styles.photoHint}>Add product photo</Text>
                    <Text style={styles.photoSubHint}>
                      Square photos work best.
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <Text style={styles.modalLabel}>Product name</Text>
              <TextInput
                style={styles.modalInput}
                value={editName}
                onChangeText={setEditName}
                placeholder="Product name"
                placeholderTextColor={COLORS.textMuted}
                editable={!savingEdit}
              />

              <Text style={styles.modalLabel}>Category</Text>

              <View style={styles.categoryGrid}>
                {CATEGORIES.filter((item) => item !== "All").map((category) => (
                  <TouchableOpacity
                    key={category}
                    style={[
                      styles.categoryChip,
                      editCategory === category && styles.categoryChipActive,
                    ]}
                    onPress={() => setEditCategory(category)}
                    disabled={savingEdit}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: editCategory === category,
                    }}
                  >
                    <Text
                      style={[
                        styles.categoryText,
                        editCategory === category && styles.categoryTextActive,
                      ]}
                    >
                      {category}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.modalLabel}>Price (₱)</Text>
              <TextInput
                style={styles.modalInput}
                value={editPrice}
                onChangeText={setEditPrice}
                keyboardType="decimal-pad"
                placeholder="195"
                placeholderTextColor={COLORS.textMuted}
                editable={!savingEdit}
              />

              <Text style={styles.modalLabel}>Unit or packaging</Text>
              <TextInput
                style={styles.modalInput}
                value={editUnit}
                onChangeText={setEditUnit}
                placeholder="kg, pc, pack"
                placeholderTextColor={COLORS.textMuted}
                editable={!savingEdit}
              />

              <Text style={styles.modalLabel}>Available stock</Text>
              <TextInput
                style={styles.modalInput}
                value={editStock}
                onChangeText={setEditStock}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={COLORS.textMuted}
                editable={!savingEdit}
              />

              <View style={styles.editStockHint}>
                <Text style={styles.editStockHintText}>
                  Stock changes will be recorded in your inventory activity.
                  Setting stock to zero makes the product unavailable to
                  customers.
                </Text>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setEditingProduct(null)}
                  disabled={savingEdit}
                  activeOpacity={0.8}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveButton,
                    savingEdit && styles.disabledButton,
                  ]}
                  onPress={saveProductEdit}
                  disabled={savingEdit}
                  activeOpacity={0.85}
                >
                  {savingEdit ? (
                    <ActivityIndicator color={COLORS.white} />
                  ) : (
                    <Text style={styles.saveButtonText}>Save changes</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ================================= */}
      {/* STORE BUSINESS HOURS MODAL */}
      {/* ================================= */}

      <Modal
        visible={editStoreVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!savingStore) setEditStoreVisible(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.storeModalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalEyebrow}>BUSINESS SETTINGS</Text>
                  <Text style={styles.modalTitle}>Store settings</Text>
                </View>

                <TouchableOpacity
                  style={styles.modalClose}
                  onPress={() => setEditStoreVisible(false)}
                  disabled={savingStore}
                  accessibilityRole="button"
                  accessibilityLabel="Close store settings"
                >
                  <Text style={styles.modalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.modalDescription}>
                Keep your store profile and weekly business hours up to date.
              </Text>

              <Text style={styles.modalLabel}>Store name</Text>
              <TextInput
                style={styles.modalInput}
                value={storeName}
                onChangeText={setStoreName}
                placeholder="Your store name"
                placeholderTextColor={COLORS.textMuted}
                editable={!savingStore}
              />

              <Text style={styles.modalLabel}>Barangay</Text>
              <TextInput
                style={styles.modalInput}
                value={storeBarangay}
                onChangeText={setStoreBarangay}
                placeholder="Your barangay"
                placeholderTextColor={COLORS.textMuted}
                editable={!savingStore}
              />

              <View style={styles.scheduleInfo}>
                <Text style={styles.scheduleInfoIcon}>🕒</Text>
                <View style={styles.scheduleInfoBody}>
                  <Text style={styles.scheduleInfoTitle}>
                    Manage your weekly schedule
                  </Text>
                  <Text style={styles.scheduleInfoText}>
                    Set different opening and closing times for every day.
                    Customers will see your availability automatically.
                  </Text>
                </View>
              </View>

              <Text style={styles.modalSectionTitle}>STORE AVAILABILITY</Text>

              <View style={styles.modeRow}>
                {(
                  [
                    { value: "auto", label: "Schedule" },
                    { value: "open", label: "Force open" },
                    { value: "closed", label: "Force closed" },
                  ] as {
                    value: ManualStoreStatus;
                    label: string;
                  }[]
                ).map((mode) => (
                  <TouchableOpacity
                    key={mode.value}
                    style={[
                      styles.modeButton,
                      manualStatus === mode.value && styles.modeButtonActive,
                    ]}
                    onPress={() => setManualStatus(mode.value)}
                    disabled={savingStore}
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: manualStatus === mode.value,
                    }}
                  >
                    <Text
                      style={[
                        styles.modeText,
                        manualStatus === mode.value && styles.modeTextActive,
                      ]}
                    >
                      {mode.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.modalSectionTitle}>OPENING HOURS BY DAY</Text>

              <Text style={styles.scheduleHint}>
                Use the 24-hour format. Example: 08:00 means 8 AM and 17:00
                means 5 PM. Overnight schedules are also supported.
              </Text>

              {BUSINESS_DAYS.map((day) => {
                const hours = businessHours[day.key];

                return (
                  <View key={day.key} style={styles.dayCard}>
                    <View style={styles.dayHeader}>
                      <View style={styles.dayIdentity}>
                        <Text style={styles.dayName}>{day.label}</Text>
                        <Text style={styles.dayDescription}>
                          {hours.isOpen
                            ? `${hours.open} - ${hours.close}`
                            : "Closed for the day"}
                        </Text>
                      </View>

                      <TouchableOpacity
                        style={[
                          styles.dayToggle,
                          hours.isOpen
                            ? styles.dayToggleOpen
                            : styles.dayToggleClosed,
                        ]}
                        onPress={() =>
                          updateDayHours(day.key, {
                            isOpen: !hours.isOpen,
                          })
                        }
                        disabled={savingStore}
                        activeOpacity={0.82}
                        accessibilityRole="button"
                        accessibilityState={{ checked: hours.isOpen }}
                      >
                        <Text style={styles.dayToggleText}>
                          {hours.isOpen ? "OPEN" : "CLOSED"}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {hours.isOpen && (
                      <View style={styles.timeRow}>
                        <View style={styles.timeField}>
                          <Text style={styles.timeLabel}>OPENS AT</Text>
                          <TextInput
                            style={styles.timeInput}
                            value={hours.open}
                            onChangeText={(value) =>
                              updateDayHours(day.key, { open: value })
                            }
                            placeholder="08:00"
                            placeholderTextColor={COLORS.textMuted}
                            keyboardType="numbers-and-punctuation"
                            maxLength={5}
                            editable={!savingStore}
                          />
                        </View>

                        <Text style={styles.timeTo}>TO</Text>

                        <View style={styles.timeField}>
                          <Text style={styles.timeLabel}>CLOSES AT</Text>
                          <TextInput
                            style={styles.timeInput}
                            value={hours.close}
                            onChangeText={(value) =>
                              updateDayHours(day.key, { close: value })
                            }
                            placeholder="17:00"
                            placeholderTextColor={COLORS.textMuted}
                            keyboardType="numbers-and-punctuation"
                            maxLength={5}
                            editable={!savingStore}
                          />
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}

              <View style={styles.scheduleFooter}>
                <Text style={styles.scheduleFooterText}>
                  Saving updates your store availability. The manual
                  availability setting takes priority over your weekly schedule.
                </Text>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setEditStoreVisible(false)}
                  disabled={savingStore}
                  activeOpacity={0.8}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveButton,
                    savingStore && styles.disabledButton,
                  ]}
                  onPress={saveStoreDetails}
                  disabled={savingStore}
                  activeOpacity={0.85}
                >
                  {savingStore ? (
                    <ActivityIndicator color={COLORS.white} />
                  ) : (
                    <Text style={styles.saveButtonText}>Save settings</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 15,
    paddingBottom: 35,
  },

  headerBlock: {
    gap: 13,
  },

  heroCard: {
    padding: 17,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.xl,
    gap: 15,
  },

  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  heroIcon: {
    width: 48,
    height: 48,
    backgroundColor: "rgba(255,255,255,0.13)",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  heroIconText: {
    fontSize: 24,
  },

  heroIdentity: {
    flex: 1,
    minWidth: 0,
  },

  heroEyebrow: {
    color: "#A9D4B4",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.3,
  },

  heroStoreName: {
    color: COLORS.white,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: "900",
    marginTop: 4,
  },

  heroLocation: {
    color: "#D4E6D8",
    fontSize: 12,
    marginTop: 3,
  },

  heroStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },

  heroOpen: {
    backgroundColor: "#D9F1DF",
  },

  heroClosed: {
    backgroundColor: "#F9DEDB",
  },

  heroStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  dotOpen: {
    backgroundColor: COLORS.green,
  },

  dotClosed: {
    backgroundColor: COLORS.danger,
  },

  heroStatusText: {
    fontSize: 10,
    fontWeight: "900",
    color: COLORS.text,
  },

  heroActions: {
    flexDirection: "row",
    gap: 9,
  },

  storeSettingsButton: {
    flex: 1,
    minHeight: 46,
    backgroundColor: "rgba(255,255,255,0.13)",
    paddingHorizontal: 9,
    borderRadius: RADII.sm,
    alignItems: "center",
    justifyContent: "center",
  },

  storeSettingsText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "900",
  },

  statusButton: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 9,
    borderRadius: RADII.sm,
    alignItems: "center",
    justifyContent: "center",
  },

  statusOpen: {
    backgroundColor: COLORS.green,
  },

  statusClose: {
    backgroundColor: COLORS.danger,
  },

  statusButtonText: {
    color: COLORS.white,
    fontWeight: "900",
    fontSize: 12,
  },

  hoursSummary: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.13)",
    paddingTop: 11,
  },

  hoursSummaryTitle: {
    fontSize: 10,
    letterSpacing: 1,
    color: "#A9D4B4",
    fontWeight: "900",
  },

  hoursSummaryText: {
    color: "#E0EDE2",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },

  metricsRow: {
    flexDirection: "row",
    gap: 8,
  },

  metricCard: {
    flex: 1,
    minHeight: 104,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },

  metricIcon: {
    fontSize: 19,
  },

  metricValue: {
    color: COLORS.primary,
    fontWeight: "900",
    fontSize: 22,
    marginTop: 6,
  },

  metricLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
  },

  stockWarning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 13,
    borderRadius: RADII.md,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: "#F2D8B0",
  },

  warningIcon: {
    fontSize: 22,
  },

  warningBody: {
    flex: 1,
  },

  warningTitle: {
    color: "#80501D",
    fontSize: 13,
    fontWeight: "900",
  },

  warningDescription: {
    color: "#926C42",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },

  mainActions: {
    flexDirection: "row",
    gap: 9,
  },

  addProductButton: {
    flex: 1,
    minHeight: 51,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: RADII.md,
  },

  addProductText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "900",
  },

  refreshButton: {
    width: 51,
    minHeight: 51,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    justifyContent: "center",
    alignItems: "center",
  },

  refreshText: {
    fontSize: 24,
    color: COLORS.green,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 9,
    marginBottom: 3,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.3,
  },

  sectionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
    lineHeight: 18,
  },

  countBadge: {
    minWidth: 34,
    height: 34,
    borderRadius: RADII.pill,
    paddingHorizontal: 9,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  countBadgeText: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: "900",
  },

  emptyOrderCard: {
    padding: 21,
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
  },

  emptyOrderIcon: {
    fontSize: 29,
  },

  emptyTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "900",
    marginTop: 9,
  },

  emptyDescription: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: "center",
    marginTop: 5,
    lineHeight: 18,
  },

  orderCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 13,
    gap: 10,
    ...SHADOWS.card,
  },

  orderTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 9,
  },

  orderMain: {
    flex: 1,
    minWidth: 0,
  },

  orderEyebrow: {
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: "900",
    color: COLORS.green,
  },

  orderAmount: {
    fontSize: 20,
    fontWeight: "900",
    color: COLORS.primary,
    marginTop: 4,
  },

  orderLocation: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },

  orderStatus: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: RADII.sm,
    maxWidth: 145,
  },

  orderStatusDefault: {
    backgroundColor: COLORS.surfaceSoft,
  },

  orderStatusPreparing: {
    backgroundColor: COLORS.accentSoft,
  },

  orderStatusReady: {
    backgroundColor: COLORS.greenSoft,
  },

  orderStatusText: {
    color: COLORS.text,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "900",
    textAlign: "center",
  },

  orderNote: {
    backgroundColor: COLORS.surfaceSoft,
    padding: 11,
    borderRadius: RADII.sm,
  },

  orderNoteLabel: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
  },

  orderNoteText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },

  noOrderNote: {
    backgroundColor: COLORS.surfaceSoft,
    padding: 10,
    borderRadius: RADII.sm,
  },

  noOrderNoteText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },

  prepareButton: {
    backgroundColor: COLORS.accent,
    minHeight: 48,
    borderRadius: RADII.sm,
    alignItems: "center",
    justifyContent: "center",
  },

  readyButton: {
    backgroundColor: COLORS.primary,
    minHeight: 48,
    borderRadius: RADII.sm,
    alignItems: "center",
    justifyContent: "center",
  },

  orderActionText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "900",
  },

  orderWaiting: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 18,
    textAlign: "center",
    paddingVertical: 5,
  },

  orderChatButton: {
    minHeight: 47,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },

  orderChatText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "900",
  },

  productCount: {
    color: COLORS.green,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    fontSize: 11,
    fontWeight: "900",
  },

  productCard: {
    backgroundColor: COLORS.surface,
    padding: 11,
    marginBottom: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: 9,
    ...SHADOWS.card,
  },

  productImage: {
    width: 78,
    height: 84,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
  },

  imagePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },

  placeholderIcon: {
    fontSize: 25,
  },

  productDetails: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },

  productCategory: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
  },

  productName: {
    color: COLORS.text,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },

  productPrice: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "900",
  },

  productUnit: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "500",
  },

  stockLabel: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginTop: 3,
    borderRadius: 6,
  },

  stockLabelGood: {
    backgroundColor: COLORS.greenSoft,
  },

  stockLabelLow: {
    backgroundColor: COLORS.accentSoft,
  },

  stockLabelEmpty: {
    backgroundColor: COLORS.dangerSoft,
  },

  stockLabelText: {
    fontSize: 10,
    fontWeight: "900",
  },

  stockTextGood: {
    color: COLORS.green,
  },

  stockTextLow: {
    color: "#956222",
  },

  stockTextEmpty: {
    color: COLORS.danger,
  },

  productControls: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 4,
  },

  editProductButton: {
    minWidth: 72,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.blueSoft,
  },

  editProductText: {
    color: COLORS.blue,
    fontSize: 11,
    fontWeight: "900",
  },

  stockStepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  stepButton: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },

  stepPlus: {
    backgroundColor: COLORS.greenSoft,
  },

  stepButtonText: {
    fontSize: 20,
    fontWeight: "900",
    color: COLORS.primary,
  },

  stepValue: {
    minWidth: 22,
    fontSize: 12,
    fontWeight: "900",
    color: COLORS.text,
    textAlign: "center",
  },

  removeProductButton: {
    minWidth: 68,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 5,
  },

  removeProductText: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.danger,
  },

  emptyProductCard: {
    alignItems: "center",
    backgroundColor: COLORS.surface,
    padding: 24,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  emptyProductIcon: {
    fontSize: 34,
  },

  emptyAddButton: {
    minHeight: 46,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 13,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyAddText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "900",
  },

  logsSection: {
    paddingTop: 21,
    gap: 10,
  },

  refreshLogsButton: {
    minHeight: 40,
    paddingHorizontal: 11,
    justifyContent: "center",
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.sm,
  },

  refreshLogs: {
    color: COLORS.green,
    fontWeight: "900",
    fontSize: 11,
  },

  emptyLogCard: {
    padding: 16,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  logCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 12,
  },

  logIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  logIconSale: {
    backgroundColor: COLORS.dangerSoft,
  },

  logIconRestock: {
    backgroundColor: COLORS.greenSoft,
  },

  logIconText: {
    fontSize: 18,
    fontWeight: "900",
    color: COLORS.text,
  },

  logBody: {
    flex: 1,
    minWidth: 0,
  },

  logProduct: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "900",
  },

  logDescription: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 4,
    textTransform: "capitalize",
  },

  logDate: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 4,
  },

  logAmounts: {
    alignItems: "flex-end",
  },

  logChange: {
    fontSize: 14,
    fontWeight: "900",
  },

  logChangeSale: {
    color: COLORS.danger,
  },

  logChangeRestock: {
    color: COLORS.green,
  },

  logRemaining: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },

  // MODALS

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(10,25,16,0.6)",
    justifyContent: "center",
    padding: 15,
  },

  modalCard: {
    maxHeight: "90%",
    backgroundColor: COLORS.background,
    borderRadius: RADII.xl,
    padding: 16,
  },

  storeModalCard: {
    maxHeight: "95%",
    backgroundColor: COLORS.background,
    borderRadius: RADII.xl,
    padding: 16,
  },

  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },

  modalEyebrow: {
    fontSize: 10,
    letterSpacing: 1.2,
    color: COLORS.green,
    fontWeight: "900",
  },

  modalTitle: {
    fontSize: 22,
    color: COLORS.primary,
    fontWeight: "900",
    marginTop: 3,
  },

  modalDescription: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },

  modalClose: {
    width: 43,
    height: 43,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },

  modalCloseText: {
    fontSize: 20,
    fontWeight: "900",
    color: COLORS.text,
  },

  editPhotoBox: {
    height: 165,
    width: 165,
    alignSelf: "center",
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 16,
  },

  editPhoto: {
    width: "100%",
    height: "100%",
  },

  photoOverlay: {
    position: "absolute",
    bottom: 9,
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: "rgba(11,45,32,0.88)",
  },

  photoOverlayText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: "900",
  },

  photoIconCircle: {
    width: 49,
    height: 49,
    borderRadius: 16,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 9,
  },

  photoIcon: {
    color: COLORS.green,
    fontSize: 26,
    fontWeight: "700",
  },

  photoHint: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: "900",
  },

  photoSubHint: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 5,
  },

  modalLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: "900",
    marginBottom: 7,
    marginTop: 12,
  },

  modalInput: {
    minHeight: 50,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    color: COLORS.text,
    fontSize: 14,
  },

  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  categoryChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    minHeight: 41,
    paddingVertical: 9,
    justifyContent: "center",
  },

  categoryChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },

  categoryText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.textSecondary,
  },

  categoryTextActive: {
    color: COLORS.white,
  },

  editStockHint: {
    backgroundColor: COLORS.primaryLight,
    padding: 11,
    borderRadius: RADII.sm,
    marginTop: 10,
  },

  editStockHintText: {
    color: COLORS.green,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },

  modalActions: {
    flexDirection: "row",
    gap: 9,
    marginTop: 19,
    marginBottom: 6,
  },

  cancelButton: {
    flex: 1,
    minHeight: 48,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: RADII.sm,
  },

  cancelButtonText: {
    fontSize: 13,
    fontWeight: "900",
    color: COLORS.textSecondary,
  },

  saveButton: {
    flex: 1,
    minHeight: 48,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: RADII.sm,
  },

  saveButtonText: {
    fontSize: 13,
    fontWeight: "900",
    color: COLORS.white,
  },

  disabledButton: {
    opacity: 0.6,
  },

  scheduleInfo: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.md,
    padding: 13,
    marginVertical: 14,
  },

  scheduleInfoIcon: {
    fontSize: 23,
  },

  scheduleInfoBody: {
    flex: 1,
    minWidth: 0,
  },

  scheduleInfoTitle: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "900",
  },

  scheduleInfoText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  modalSectionTitle: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginTop: 14,
    marginBottom: 9,
  },

  modeRow: {
    flexDirection: "row",
    gap: 7,
  },

  modeButton: {
    flex: 1,
    minHeight: 45,
    paddingHorizontal: 6,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  modeButtonActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },

  modeText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "900",
    textAlign: "center",
  },

  modeTextActive: {
    color: COLORS.white,
  },

  scheduleHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 9,
  },

  dayCard: {
    backgroundColor: COLORS.surface,
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 9,
  },

  dayHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 9,
  },

  dayIdentity: {
    flex: 1,
    minWidth: 0,
  },

  dayName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
  },

  dayDescription: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },

  dayToggle: {
    minHeight: 41,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    alignItems: "center",
    justifyContent: "center",
  },

  dayToggleOpen: {
    backgroundColor: COLORS.greenSoft,
  },

  dayToggleClosed: {
    backgroundColor: COLORS.dangerSoft,
  },

  dayToggleText: {
    color: COLORS.text,
    fontSize: 10,
    fontWeight: "900",
  },

  timeRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 9,
    marginTop: 12,
  },

  timeField: {
    flex: 1,
  },

  timeLabel: {
    fontSize: 10,
    color: COLORS.textSecondary,
    fontWeight: "900",
    marginBottom: 6,
  },

  timeInput: {
    height: 48,
    textAlign: "center",
    color: COLORS.text,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    fontSize: 14,
    fontWeight: "800",
  },

  timeTo: {
    color: COLORS.textMuted,
    fontSize: 11,
    paddingBottom: 16,
    fontWeight: "900",
  },

  scheduleFooter: {
    backgroundColor: COLORS.surfaceSoft,
    padding: 11,
    borderRadius: RADII.sm,
    marginTop: 13,
  },

  scheduleFooterText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 17,
  },
});
