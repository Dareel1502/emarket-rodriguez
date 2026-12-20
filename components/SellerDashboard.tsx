import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { supabase } from "../lib/supabase";
import {
  BARANGAYS,
  fetchStoreProducts,
  updateProductStock,
  updateStoreSettings,
} from "../services/marketplace";
import { Product, Store } from "../types";

interface InventoryLog {
  id: string;
  product_name: string;
  change_qty: number;
  remaining_qty: number;
  reason: string;
  created_at: string;
}

interface SellerDashboardProps {
  store: Store;
  refreshSignal: number;
  onOpenPostProduct: () => void;
  onStoreUpdated: (updated: Store) => void;
}

export function SellerDashboard({
  store,
  refreshSignal,
  onOpenPostProduct,
  onStoreUpdated,
}: SellerDashboardProps) {
  const [isOpen, setIsOpen] = useState(store.is_open);
  const [openHours, setOpenHours] = useState(
    store.open_hours || "6:00 AM - 6:00 PM",
  );
  const [barangay, setBarangay] = useState(store.barangay || "San Jose");
  const [savingStore, setSavingStore] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [logs, setLogs] = useState<InventoryLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadProducts();
    loadLogs();
  }, [store.id, refreshSignal]);

  // Real-time stock updates, orders & sale/delivery notifications
  useEffect(() => {
    const channel = supabase
      .channel(`seller-realtime-${store.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "products",
          filter: `store_id=eq.${store.id}`,
        },
        () => {
          loadProducts();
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
        (payload) => {
          const newLog = payload.new as InventoryLog;
          setLogs((prev) => [newLog, ...prev].slice(0, 10));
          loadProducts();
          if (newLog.reason === "sale") {
            Alert.alert(
              "New Sale!",
              `${Math.abs(newLog.change_qty)}x ${newLog.product_name} sold (${newLog.remaining_qty} left).`,
            );
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
        },
        (payload) => {
          const row = payload.new as any;
          if (row?.store_id && row.store_id !== store.id) return;
          loadProducts();
          loadLogs();
          if (payload.eventType === "UPDATE" && row?.status === "delivered") {
            Alert.alert(
              "Order Delivered",
              `Order for ${row.barangay || store.barangay} has been delivered.`,
            );
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [store.id, store.barangay]);

  async function loadProducts() {
    setLoading(true);
    try {
      const items = await fetchStoreProducts(store.id);
      setProducts(items);
    } catch (err: any) {
      Alert.alert("Error loading products", err.message);
    } finally {
      setLoading(false);
    }
  }

  async function loadLogs() {
    const { data } = await supabase
      .from("inventory_logs")
      .select("id, product_name, change_qty, remaining_qty, reason, created_at")
      .eq("store_id", store.id)
      .order("created_at", { ascending: false })
      .limit(10);

    setLogs((data ?? []) as InventoryLog[]);
  }

  async function saveSettings() {
    setSavingStore(true);
    try {
      await updateStoreSettings(store.id, {
        is_open: isOpen,
        open_hours: openHours.trim() || "6:00 AM - 6:00 PM",
        barangay,
      });
      onStoreUpdated({
        ...store,
        is_open: isOpen,
        open_hours: openHours,
        barangay,
      });
      Alert.alert("Saved", "Store status and hours updated.");
    } catch (err: any) {
      Alert.alert("Update failed", err.message);
    } finally {
      setSavingStore(false);
    }
  }

  async function changeStock(product: Product, delta: number) {
    const nextQty = Math.max(0, (product.stock_qty ?? 0) + delta);
    try {
      await updateProductStock(product.id, nextQty);
      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id
            ? { ...p, stock_qty: nextQty, in_stock: nextQty > 0 }
            : p,
        ),
      );
      const { data: insertedLog } = await supabase
        .from("inventory_logs")
        .insert({
          store_id: store.id,
          product_id: product.id,
          product_name: product.name,
          change_qty: delta,
          remaining_qty: nextQty,
          reason: delta > 0 ? "restock" : "adjustment",
        })
        .select(
          "id, product_name, change_qty, remaining_qty, reason, created_at",
        )
        .single();

      if (insertedLog) {
        setLogs((prev) => [insertedLog as InventoryLog, ...prev].slice(0, 10));
      }
    } catch (err: any) {
      Alert.alert("Stock update failed", err.message);
    }
  }

  return (
    <FlatList
      data={products}
      keyExtractor={(item) => item.id.toString()}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.storeTitle}>{store.name}</Text>
              <Text style={styles.meta}>
                Manage hours, barangay & live stock
              </Text>
            </View>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={() => {
                  loadProducts();
                  loadLogs();
                }}
              >
                <Text style={styles.refreshBtnText}>Refresh</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.postBtn}
                onPress={onOpenPostProduct}
              >
                <Text style={styles.postBtnText}>+ Post Product</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.rowBetween}>
            <Text style={styles.label}>
              Store Status: {isOpen ? "OPEN" : "CLOSED"}
            </Text>
            <Switch value={isOpen} onValueChange={setIsOpen} />
          </View>

          <Text style={styles.label}>Operating Hours</Text>
          <TextInput
            style={styles.input}
            value={openHours}
            onChangeText={setOpenHours}
            placeholder="e.g. 6:00 AM - 6:00 PM"
          />

          <Text style={styles.label}>Barangay</Text>
          <View style={styles.brgyRow}>
            {BARANGAYS.map((b) => (
              <TouchableOpacity
                key={b}
                style={[
                  styles.brgyChip,
                  barangay === b && styles.brgyChipActive,
                ]}
                onPress={() => setBarangay(b)}
              >
                <Text
                  style={[
                    styles.brgyText,
                    barangay === b && styles.brgyTextActive,
                  ]}
                >
                  {b}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={styles.saveBtn}
            onPress={saveSettings}
            disabled={savingStore}
          >
            <Text style={styles.saveBtnText}>
              {savingStore ? "Saving..." : "Save Store Settings"}
            </Text>
          </TouchableOpacity>

          <Text style={styles.sectionTitle}>Inventory ({products.length})</Text>
          {loading && (
            <ActivityIndicator color="#16a34a" style={{ marginVertical: 12 }} />
          )}
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.productRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.prodName}>{item.name}</Text>
            <Text style={styles.meta}>
              ₱{item.estimated_price} / {item.unit} • {item.stock_qty ?? 0} left
              {(item.stock_qty ?? 0) === 0 ? " (Out of stock)" : ""}
            </Text>
          </View>
          <View style={styles.stepper}>
            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => changeStock(item, -1)}
            >
              <Text style={styles.stepText}>-</Text>
            </TouchableOpacity>
            <Text style={styles.qtyText}>{item.stock_qty ?? 0}</Text>
            <TouchableOpacity
              style={styles.stepBtn}
              onPress={() => changeStock(item, 1)}
            >
              <Text style={styles.stepText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      ListFooterComponent={
        <View style={styles.logCard}>
          <Text style={styles.sectionTitle}>Recent Inventory Activity</Text>
          {logs.length === 0 ? (
            <Text style={styles.meta}>
              No sales or stock changes recorded yet.
            </Text>
          ) : (
            logs.map((log) => (
              <View key={log.id} style={styles.logRow}>
                <Text style={styles.logText}>
                  <Text style={styles.bold}>{log.product_name}</Text> (
                  {log.reason})
                </Text>
                <Text
                  style={[
                    styles.logQty,
                    log.change_qty < 0 ? styles.logDown : styles.logUp,
                  ]}
                >
                  {log.change_qty > 0 ? `+${log.change_qty}` : log.change_qty} →{" "}
                  {log.remaining_qty} left
                </Text>
              </View>
            ))
          )}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 10 },
  card: {
    backgroundColor: "#ffffff",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 6,
    gap: 10,
  },
  logCard: {
    backgroundColor: "#ffffff",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginTop: 8,
    gap: 8,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  actionsRow: { flexDirection: "row", gap: 6 },
  storeTitle: { fontSize: 18, fontWeight: "800", color: "#0f172a" },
  meta: { fontSize: 12, color: "#64748b" },
  label: { fontSize: 13, fontWeight: "700", color: "#334155" },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#0f172a",
  },
  brgyRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  brgyChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#f1f5f9",
  },
  brgyChipActive: { backgroundColor: "#0f172a" },
  brgyText: { fontSize: 11, fontWeight: "600", color: "#334155" },
  brgyTextActive: { color: "#ffffff" },
  refreshBtn: {
    backgroundColor: "#e2e8f0",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  refreshBtnText: { color: "#0f172a", fontWeight: "700", fontSize: 12 },
  postBtn: {
    backgroundColor: "#16a34a",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  postBtnText: { color: "#ffffff", fontWeight: "700", fontSize: 12 },
  saveBtn: {
    backgroundColor: "#0f172a",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  saveBtnText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0f172a",
    marginTop: 4,
  },
  productRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  prodName: { fontSize: 15, fontWeight: "700", color: "#0f172a" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  qtyText: {
    fontSize: 14,
    fontWeight: "700",
    minWidth: 22,
    textAlign: "center",
  },
  logRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  logText: { fontSize: 13, color: "#334155", flex: 1 },
  bold: { fontWeight: "700", color: "#0f172a" },
  logQty: { fontSize: 12, fontWeight: "700" },
  logDown: { color: "#dc2626" },
  logUp: { color: "#16a34a" },
});
