import React, { useCallback, useEffect, useState } from "react";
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

          fetchStoreOrders(store.id).then((list) => {
            setOrders(dedupeOrders(list));
          });

          if (payload.eventType === "INSERT") {
            onUnreadNotif?.();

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
          fetchProductsForStore();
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
          fetchLogsForStore();
        },
      )

      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [store.id, fetchProductsForStore, fetchLogsForStore, onUnreadNotif]);

  // =========================================
  // ORDER MANAGEMENT
  // =========================================

  async function handleOrderStatus(
    orderId: string,
    nextStatus: "preparing" | "ready_for_pickup",
  ) {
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
    if (!editingProduct) return;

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
        name: editName,
        category: editCategory,
        unit: editUnit,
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

    if (nextStock === product.stock_qty) return;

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
          >
            <Text style={styles.editProductText}>Edit</Text>
          </TouchableOpacity>

          <View style={styles.stockStepper}>
            <TouchableOpacity
              style={styles.stepButton}
              disabled={busy || item.stock_qty <= 0}
              onPress={() => adjustStock(item, -1)}
            >
              <Text style={styles.stepButtonText}>−</Text>
            </TouchableOpacity>

            <Text style={styles.stepValue}>{busy ? "…" : item.stock_qty}</Text>

            <TouchableOpacity
              style={[styles.stepButton, styles.stepPlus]}
              disabled={busy}
              onPress={() => adjustStock(item, 1)}
            >
              <Text style={styles.stepButtonText}>+</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.removeProductButton}
            onPress={() => confirmRemoveProduct(item)}
            disabled={removing}
          >
            <Text style={styles.removeProductText}>
              {removing ? "..." : "Remove"}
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
                >
                  <Text style={styles.statusButtonText}>
                    {changingStoreStatus
                      ? "Updating..."
                      : isStoreOpen
                        ? "Close Store"
                        : "Open Store"}
                  </Text>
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
              >
                <Text style={styles.refreshText}>↻</Text>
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

                    <View style={styles.orderStatus}>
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
                  ) : null}

                  {order.status === "pending" && (
                    <TouchableOpacity
                      style={styles.prepareButton}
                      disabled={updatingOrderId === order.id}
                      onPress={() => handleOrderStatus(order.id, "preparing")}
                    >
                      <Text style={styles.orderActionText}>
                        {updatingOrderId === order.id
                          ? "Updating..."
                          : "Start preparing"}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {order.status === "preparing" && (
                    <TouchableOpacity
                      style={styles.readyButton}
                      disabled={updatingOrderId === order.id}
                      onPress={() =>
                        handleOrderStatus(order.id, "ready_for_pickup")
                      }
                    >
                      <Text style={styles.orderActionText}>
                        {updatingOrderId === order.id
                          ? "Updating..."
                          : "Mark ready for rider"}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {(order.status === "ready_for_pickup" ||
                    order.status === "accepted" ||
                    order.status === "on_the_way") && (
                    <Text style={styles.orderWaiting}>
                      This order is being handled by the delivery process.
                    </Text>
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

              <TouchableOpacity onPress={fetchLogsForStore}>
                <Text style={styles.refreshLogs}>REFRESH</Text>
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
                        {new Date(log.created_at).toLocaleString()}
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
                >
                  <Text style={styles.modalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.editPhotoBox}
                onPress={pickEditPhoto}
                disabled={savingEdit}
              >
                {editImageUri || editingProduct?.image_url ? (
                  <Image
                    source={{
                      uri:
                        editImageUri || editingProduct?.image_url || undefined,
                    }}
                    style={styles.editPhoto}
                  />
                ) : (
                  <Text style={styles.photoHint}>＋ Add product photo</Text>
                )}
              </TouchableOpacity>

              <Text style={styles.modalLabel}>Product Name</Text>
              <TextInput
                style={styles.modalInput}
                value={editName}
                onChangeText={setEditName}
                placeholder="Product name"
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
              />

              <Text style={styles.modalLabel}>Unit</Text>
              <TextInput
                style={styles.modalInput}
                value={editUnit}
                onChangeText={setEditUnit}
                placeholder="kg, pc, pack"
              />

              <Text style={styles.modalLabel}>Available stock</Text>
              <TextInput
                style={styles.modalInput}
                value={editStock}
                onChangeText={setEditStock}
                keyboardType="number-pad"
                placeholder="0"
              />

              <View style={styles.editStockHint}>
                <Text style={styles.editStockHintText}>
                  Stock changes will be recorded in your inventory activity.
                </Text>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setEditingProduct(null)}
                  disabled={savingEdit}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.saveButton}
                  onPress={saveProductEdit}
                  disabled={savingEdit}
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
                  <Text style={styles.modalTitle}>Store hours</Text>
                </View>

                <TouchableOpacity
                  style={styles.modalClose}
                  onPress={() => setEditStoreVisible(false)}
                  disabled={savingStore}
                >
                  <Text style={styles.modalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.modalLabel}>Store Name</Text>
              <TextInput
                style={styles.modalInput}
                value={storeName}
                onChangeText={setStoreName}
              />

              <Text style={styles.modalLabel}>Barangay</Text>
              <TextInput
                style={styles.modalInput}
                value={storeBarangay}
                onChangeText={setStoreBarangay}
              />

              <View style={styles.scheduleInfo}>
                <Text style={styles.scheduleInfoIcon}>🕒</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.scheduleInfoTitle}>
                    Manage your weekly schedule
                  </Text>
                  <Text style={styles.scheduleInfoText}>
                    Set different opening and closing times for every day.
                  </Text>
                </View>
              </View>

              <Text style={styles.modalSectionTitle}>STORE AVAILABILITY</Text>

              <View style={styles.modeRow}>
                {(
                  [
                    { value: "auto", label: "Schedule" },
                    { value: "open", label: "Force open" },
                    { value: "closed", label: "Closed" },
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
                Use the 24-hour format. Example: 08:00 means 8 AM, and 17:00
                means 5 PM.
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
                            : "No business hours"}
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
                            maxLength={5}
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
                            maxLength={5}
                          />
                        </View>
                      </View>
                    )}
                  </View>
                );
              })}

              <View style={styles.scheduleFooter}>
                <Text style={styles.scheduleFooterText}>
                  Saving will update the store's availability for customers.
                </Text>
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => setEditStoreVisible(false)}
                  disabled={savingStore}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.saveButton}
                  onPress={saveStoreDetails}
                  disabled={savingStore}
                >
                  {savingStore ? (
                    <ActivityIndicator color={COLORS.white} />
                  ) : (
                    <Text style={styles.saveButtonText}>Save schedule</Text>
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
    padding: 16,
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
    width: 44,
    height: 44,
    backgroundColor: "rgba(255,255,255,0.13)",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  heroIconText: {
    fontSize: 22,
  },
  heroIdentity: {
    flex: 1,
  },
  heroEyebrow: {
    color: "#A9D4B4",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 1.3,
  },
  heroStoreName: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: "900",
    marginTop: 4,
  },
  heroLocation: {
    color: "#D4E6D8",
    fontSize: 10,
    marginTop: 3,
  },
  heroStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  heroOpen: {
    backgroundColor: "#D9F1DF",
  },
  heroClosed: {
    backgroundColor: "#F9DEDB",
  },
  heroStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotOpen: {
    backgroundColor: COLORS.green,
  },
  dotClosed: {
    backgroundColor: COLORS.danger,
  },
  heroStatusText: {
    fontSize: 8,
    fontWeight: "900",
    color: COLORS.text,
  },
  heroActions: {
    flexDirection: "row",
    gap: 8,
  },
  storeSettingsButton: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.13)",
    paddingVertical: 11,
    borderRadius: RADII.sm,
    alignItems: "center",
  },
  storeSettingsText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: "900",
  },
  statusButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADII.sm,
    alignItems: "center",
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
    fontSize: 10,
  },
  hoursSummary: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.13)",
    paddingTop: 11,
  },
  hoursSummaryTitle: {
    fontSize: 8,
    letterSpacing: 1,
    color: "#A9D4B4",
    fontWeight: "900",
  },
  hoursSummaryText: {
    color: "#E0EDE2",
    fontSize: 10,
    lineHeight: 16,
    marginTop: 5,
  },
  metricsRow: {
    flexDirection: "row",
    gap: 8,
  },
  metricCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    paddingVertical: 13,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  metricIcon: {
    fontSize: 17,
  },
  metricValue: {
    color: COLORS.primary,
    fontWeight: "900",
    fontSize: 21,
    marginTop: 6,
  },
  metricLabel: {
    color: COLORS.textSecondary,
    fontSize: 9,
    fontWeight: "700",
    marginTop: 3,
  },
  stockWarning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: "#F2D8B0",
  },
  warningIcon: {
    fontSize: 20,
  },
  warningBody: {
    flex: 1,
  },
  warningTitle: {
    color: "#80501D",
    fontSize: 11,
    fontWeight: "900",
  },
  warningDescription: {
    color: "#926C42",
    fontSize: 9,
    lineHeight: 14,
    marginTop: 3,
  },
  mainActions: {
    flexDirection: "row",
    gap: 8,
  },
  addProductButton: {
    flex: 1,
    minHeight: 47,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: RADII.md,
  },
  addProductText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "900",
  },
  refreshButton: {
    width: 47,
    minHeight: 47,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    justifyContent: "center",
    alignItems: "center",
  },
  refreshText: {
    fontSize: 22,
    color: COLORS.green,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
    marginBottom: 1,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  sectionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 4,
    lineHeight: 15,
  },
  countBadge: {
    minWidth: 27,
    height: 27,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  countBadgeText: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
  },
  emptyOrderCard: {
    padding: 20,
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
  },
  emptyOrderIcon: {
    fontSize: 28,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "900",
    marginTop: 8,
  },
  emptyDescription: {
    color: COLORS.textSecondary,
    fontSize: 10,
    textAlign: "center",
    marginTop: 4,
    lineHeight: 15,
  },
  orderCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 12,
    gap: 9,
    ...SHADOWS.card,
  },
  orderTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  orderMain: {
    flex: 1,
  },
  orderEyebrow: {
    fontSize: 8,
    letterSpacing: 1,
    fontWeight: "900",
    color: COLORS.green,
  },
  orderAmount: {
    fontSize: 17,
    fontWeight: "900",
    color: COLORS.primary,
    marginTop: 3,
  },
  orderLocation: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  orderStatus: {
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  orderStatusText: {
    color: "#80501D",
    fontSize: 8,
    fontWeight: "900",
  },
  orderNote: {
    backgroundColor: COLORS.surfaceSoft,
    padding: 9,
    borderRadius: RADII.sm,
  },
  orderNoteLabel: {
    color: COLORS.textSecondary,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  orderNoteText: {
    color: COLORS.text,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
  prepareButton: {
    backgroundColor: COLORS.accent,
    minHeight: 42,
    borderRadius: RADII.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  readyButton: {
    backgroundColor: COLORS.primary,
    minHeight: 42,
    borderRadius: RADII.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  orderActionText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: "900",
  },
  orderWaiting: {
    fontSize: 9,
    color: COLORS.textSecondary,
    textAlign: "center",
  },
  productCount: {
    color: COLORS.green,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    fontSize: 9,
    fontWeight: "900",
  },
  productCard: {
    backgroundColor: COLORS.surface,
    padding: 10,
    marginBottom: 9,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    ...SHADOWS.card,
  },
  productImage: {
    width: 68,
    height: 75,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceSoft,
  },
  imagePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderIcon: {
    fontSize: 24,
  },
  productDetails: {
    flex: 1,
    gap: 3,
  },
  productCategory: {
    color: COLORS.green,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  productName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "900",
  },
  productPrice: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "900",
  },
  productUnit: {
    color: COLORS.textSecondary,
    fontSize: 9,
    fontWeight: "500",
  },
  stockLabel: {
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 4,
    marginTop: 2,
    borderRadius: 5,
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
    fontSize: 7,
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
    alignItems: "center",
    gap: 7,
  },
  editProductButton: {
    minWidth: 58,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: COLORS.blueSoft,
  },
  editProductText: {
    color: COLORS.blue,
    fontSize: 9,
    fontWeight: "900",
  },
  stockStepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  stepButton: {
    width: 23,
    height: 23,
    borderRadius: 7,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  stepPlus: {
    backgroundColor: COLORS.greenSoft,
  },
  stepButtonText: {
    fontSize: 15,
    fontWeight: "900",
    color: COLORS.primary,
  },
  stepValue: {
    minWidth: 16,
    fontSize: 10,
    fontWeight: "900",
    color: COLORS.text,
    textAlign: "center",
  },
  removeProductButton: {
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  removeProductText: {
    fontSize: 9,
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
    fontSize: 33,
  },
  emptyAddButton: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 12,
  },
  emptyAddText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: "900",
  },
  logsSection: {
    paddingTop: 19,
    gap: 9,
  },
  refreshLogs: {
    color: COLORS.green,
    fontWeight: "900",
    fontSize: 9,
  },
  emptyLogCard: {
    padding: 15,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  logCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 10,
  },
  logIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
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
    fontSize: 17,
    fontWeight: "900",
    color: COLORS.text,
  },
  logBody: {
    flex: 1,
  },
  logProduct: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "900",
  },
  logDescription: {
    color: COLORS.textSecondary,
    fontSize: 9,
    marginTop: 3,
    textTransform: "capitalize",
  },
  logDate: {
    color: COLORS.textMuted,
    fontSize: 8,
    marginTop: 3,
  },
  logAmounts: {
    alignItems: "flex-end",
  },
  logChange: {
    fontSize: 13,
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
    fontSize: 8,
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
    fontSize: 8,
    letterSpacing: 1.2,
    color: COLORS.green,
    fontWeight: "900",
  },
  modalTitle: {
    fontSize: 20,
    color: COLORS.primary,
    fontWeight: "900",
    marginTop: 3,
  },
  modalClose: {
    width: 33,
    height: 33,
    borderRadius: 11,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCloseText: {
    fontSize: 13,
    fontWeight: "900",
    color: COLORS.text,
  },
  editPhotoBox: {
    height: 130,
    width: 145,
    alignSelf: "center",
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 13,
  },
  editPhoto: {
    width: "100%",
    height: "100%",
  },
  photoHint: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: "800",
  },
  modalLabel: {
    fontSize: 10,
    color: COLORS.textSecondary,
    fontWeight: "900",
    marginBottom: 6,
    marginTop: 10,
  },
  modalInput: {
    height: 45,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 11,
    color: COLORS.text,
    fontSize: 12,
  },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  categoryChip: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  categoryChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  categoryText: {
    fontSize: 9,
    fontWeight: "800",
    color: COLORS.textSecondary,
  },
  categoryTextActive: {
    color: COLORS.white,
  },
  editStockHint: {
    backgroundColor: COLORS.primaryLight,
    padding: 9,
    borderRadius: RADII.sm,
    marginTop: 9,
  },
  editStockHintText: {
    color: COLORS.green,
    fontSize: 9,
    lineHeight: 14,
    fontWeight: "700",
  },
  modalActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
    marginBottom: 5,
  },
  cancelButton: {
    flex: 1,
    height: 45,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: RADII.sm,
  },
  cancelButtonText: {
    fontSize: 10,
    fontWeight: "900",
    color: COLORS.textSecondary,
  },
  saveButton: {
    flex: 1,
    height: 45,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: RADII.sm,
  },
  saveButtonText: {
    fontSize: 10,
    fontWeight: "900",
    color: COLORS.white,
  },
  scheduleInfo: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.md,
    padding: 12,
    marginVertical: 13,
  },
  scheduleInfoIcon: {
    fontSize: 23,
  },
  scheduleInfoTitle: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "900",
  },
  scheduleInfoText: {
    color: COLORS.textSecondary,
    fontSize: 9,
    lineHeight: 14,
    marginTop: 3,
  },
  modalSectionTitle: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1,
    marginTop: 12,
    marginBottom: 8,
  },
  modeRow: {
    flexDirection: "row",
    gap: 6,
  },
  modeButton: {
    flex: 1,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.sm,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modeButtonActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  modeText: {
    color: COLORS.textSecondary,
    fontSize: 9,
    fontWeight: "900",
  },
  modeTextActive: {
    color: COLORS.white,
  },
  scheduleHint: {
    color: COLORS.textSecondary,
    fontSize: 10,
    lineHeight: 15,
    marginBottom: 8,
  },
  dayCard: {
    backgroundColor: COLORS.surface,
    padding: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 8,
  },
  dayHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dayIdentity: {
    flex: 1,
  },
  dayName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "900",
  },
  dayDescription: {
    color: COLORS.textSecondary,
    fontSize: 9,
    marginTop: 3,
  },
  dayToggle: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  dayToggleOpen: {
    backgroundColor: COLORS.greenSoft,
  },
  dayToggleClosed: {
    backgroundColor: COLORS.dangerSoft,
  },
  dayToggleText: {
    color: COLORS.text,
    fontSize: 8,
    fontWeight: "900",
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 9,
    marginTop: 11,
  },
  timeField: {
    flex: 1,
  },
  timeLabel: {
    fontSize: 8,
    color: COLORS.textSecondary,
    fontWeight: "900",
    marginBottom: 5,
  },
  timeInput: {
    height: 41,
    textAlign: "center",
    color: COLORS.text,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    fontSize: 12,
    fontWeight: "800",
  },
  timeTo: {
    color: COLORS.textMuted,
    fontSize: 9,
    paddingBottom: 13,
    fontWeight: "900",
  },
  scheduleFooter: {
    backgroundColor: COLORS.surfaceSoft,
    padding: 10,
    borderRadius: RADII.sm,
    marginTop: 12,
  },
  scheduleFooterText: {
    color: COLORS.textSecondary,
    fontSize: 9,
    lineHeight: 14,
  },
});
