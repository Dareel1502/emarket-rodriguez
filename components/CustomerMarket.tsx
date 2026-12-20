import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import {
  BARANGAYS,
  fetchStoreProducts,
  fetchStoresByBarangay,
  fetchSukiStoreIds,
  toggleSukiStore,
} from "../services/marketplace";
import { Product, Store } from "../types";
import { CategoryBar } from "./CategoryBar";
import { ProductCard } from "./ProductCard";

interface CustomerMarketProps {
  customerId: string | null;
  defaultBarangay: string;
  cart: { [id: number]: number };
  onAddToCart: (productId: number) => void;
}

export function CustomerMarket({
  customerId,
  defaultBarangay,
  cart,
  onAddToCart,
}: CustomerMarketProps) {
  const [selectedBarangay, setSelectedBarangay] = useState(
    defaultBarangay || "San Jose",
  );
  const [stores, setStores] = useState<Store[]>([]);
  const [sukiIds, setSukiIds] = useState<string[]>([]);
  const [selectedStore, setSelectedStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [loadingStores, setLoadingStores] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(false);

  useEffect(() => {
    if (defaultBarangay) setSelectedBarangay(defaultBarangay);
  }, [defaultBarangay]);

  useEffect(() => {
    loadBarangayData();
  }, [selectedBarangay, customerId]);

  async function loadBarangayData() {
    setLoadingStores(true);
    setSelectedStore(null);
    setProducts([]);
    try {
      const [storeList, suki] = await Promise.all([
        fetchStoresByBarangay(selectedBarangay),
        customerId ? fetchSukiStoreIds(customerId) : Promise.resolve([]),
      ]);
      setStores(storeList);
      setSukiIds(suki);
    } catch (err: any) {
      Alert.alert("Error loading stores", err.message);
    } finally {
      setLoadingStores(false);
    }
  }

  async function openStore(store: Store) {
    setSelectedStore(store);
    setSelectedCategory("All");
    setLoadingProducts(true);
    try {
      const items = await fetchStoreProducts(store.id);
      setProducts(items);
    } catch (err: any) {
      Alert.alert("Error loading products", err.message);
    } finally {
      setLoadingProducts(false);
    }
  }

  async function handleToggleSuki(storeId: string) {
    if (!customerId) {
      Alert.alert(
        "Log in required",
        "Sign in as a customer to save Suki stores.",
      );
      return;
    }
    const isSuki = sukiIds.includes(storeId);
    try {
      await toggleSukiStore(customerId, storeId, isSuki);
      setSukiIds((prev) =>
        isSuki ? prev.filter((id) => id !== storeId) : [...prev, storeId],
      );
    } catch (err: any) {
      Alert.alert("Could not update Suki", err.message);
    }
  }

  const sortedStores = useMemo(() => {
    return [...stores].sort((a, b) => {
      const aSuki = sukiIds.includes(a.id) ? 0 : 1;
      const bSuki = sukiIds.includes(b.id) ? 0 : 1;
      if (aSuki !== bSuki) return aSuki - bSuki;
      return a.name.localeCompare(b.name);
    });
  }, [stores, sukiIds]);

  const visibleProducts = useMemo(() => {
    if (selectedCategory === "All") return products;
    return products.filter((p) => p.category === selectedCategory);
  }, [products, selectedCategory]);

  return (
    <View style={styles.flex}>
      {/* Barangay Switcher */}
      <View style={styles.barangaySection}>
        <Text style={styles.barangayLabel}>
          Market Area
          {selectedBarangay !== defaultBarangay
            ? " (Switched for stock/emergency)"
            : ""}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          {BARANGAYS.map((brgy) => {
            const active = brgy === selectedBarangay;
            return (
              <TouchableOpacity
                key={brgy}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedBarangay(brgy)}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {brgy}
                  {brgy === defaultBarangay ? " (Home)" : ""}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {selectedStore ? (
        <View style={styles.flex}>
          <View style={styles.storeBanner}>
            <TouchableOpacity onPress={() => setSelectedStore(null)}>
              <Text style={styles.backLink}>
                ← All {selectedBarangay} Stores
              </Text>
            </TouchableOpacity>
            <Text style={styles.storeBannerTitle}>{selectedStore.name}</Text>
            <Text style={styles.storeMeta}>
              {selectedStore.is_open ? "OPEN" : "CLOSED"} •{" "}
              {selectedStore.open_hours}
            </Text>
          </View>

          <CategoryBar
            selected={selectedCategory}
            onSelect={setSelectedCategory}
          />

          {loadingProducts ? (
            <ActivityIndicator
              size="large"
              color="#16a34a"
              style={styles.loader}
            />
          ) : (
            <FlatList
              data={visibleProducts}
              keyExtractor={(item) => item.id.toString()}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  No items listed in this store yet.
                </Text>
              }
              renderItem={({ item }) => (
                <View style={styles.productWrap}>
                  <ProductCard
                    product={item}
                    quantityInCart={cart[item.id] || 0}
                    onAdd={onAddToCart}
                  />
                  <Text style={styles.stockNote}>
                    {item.in_stock && (item.stock_qty ?? 0) > 0
                      ? `${item.stock_qty ?? 0} left in stock`
                      : "Out of stock"}
                  </Text>
                </View>
              )}
            />
          )}
        </View>
      ) : loadingStores ? (
        <ActivityIndicator size="large" color="#16a34a" style={styles.loader} />
      ) : (
        <FlatList
          data={sortedStores}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>
                No stores in {selectedBarangay} yet
              </Text>
              <Text style={styles.emptyText}>
                Switch to another barangay above if you need items urgently.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isSuki = sukiIds.includes(item.id);
            return (
              <TouchableOpacity
                style={styles.storeCard}
                onPress={() => openStore(item)}
              >
                <View style={styles.flex}>
                  <View style={styles.storeRow}>
                    <Text style={styles.storeName}>{item.name}</Text>
                    {isSuki && (
                      <View style={styles.sukiBadge}>
                        <Text style={styles.sukiBadgeText}>SUKI</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.storeMeta}>
                    {item.is_open ? "Open Now" : "Closed"} • {item.open_hours} •{" "}
                    {item.barangay}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => handleToggleSuki(item.id)}
                  hitSlop={8}
                >
                  <Text style={styles.heart}>{isSuki ? "♥" : "♡"}</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  barangaySection: {
    backgroundColor: "#ffffff",
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  barangayLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  chips: { paddingHorizontal: 16, gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#f1f5f9",
  },
  chipActive: { backgroundColor: "#0f172a" },
  chipText: { fontSize: 12, fontWeight: "600", color: "#334155" },
  chipTextActive: { color: "#ffffff" },
  list: { padding: 16, gap: 12 },
  storeCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  storeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  storeName: { fontSize: 16, fontWeight: "700", color: "#0f172a" },
  sukiBadge: {
    backgroundColor: "#dcfce7",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  sukiBadgeText: { fontSize: 10, fontWeight: "800", color: "#15803d" },
  storeMeta: { fontSize: 12, color: "#64748b", marginTop: 4 },
  heart: { fontSize: 22, color: "#e11d48", paddingLeft: 12 },
  storeBanner: {
    backgroundColor: "#ffffff",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  backLink: {
    fontSize: 13,
    fontWeight: "700",
    color: "#16a34a",
    marginBottom: 4,
  },
  storeBannerTitle: { fontSize: 18, fontWeight: "800", color: "#0f172a" },
  productWrap: { marginBottom: 4 },
  stockNote: { fontSize: 12, color: "#475569", marginTop: 4, paddingLeft: 4 },
  loader: { marginTop: 40 },
  emptyBox: { alignItems: "center", paddingTop: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: "#0f172a" },
  emptyText: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
    marginTop: 6,
  },
});
