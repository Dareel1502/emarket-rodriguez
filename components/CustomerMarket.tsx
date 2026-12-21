import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  BARANGAYS,
  fetchStoreProducts,
  fetchStoresByBarangay,
  fetchSukiStoreIds,
  toggleSukiStore,
  isStoreCurrentlyOpen,
} from "../services/marketplace";

import { Product, Store } from "../types";
import { CategoryBar } from "./CategoryBar";
import { ProductCard } from "./ProductCard";
import { COLORS, RADII, SHADOWS } from "./theme";

interface CustomerMarketProps {
  customerId: string | null;
  defaultBarangay: string;
  cart: { [id: number]: number };
  onAddToCart: (productId: number) => void;

  // Optional signal from App.tsx to reload marketplace data.
  refreshSignal?: number;
}

export function CustomerMarket({
  customerId,
  defaultBarangay,
  cart,
  onAddToCart,
  refreshSignal = 0,
}: CustomerMarketProps) {
  const [selectedBarangay, setSelectedBarangay] = useState(
    defaultBarangay || "San Jose",
  );

  const [stores, setStores] = useState<Store[]>([]);
  const [sukiIds, setSukiIds] = useState<string[]>([]);
  const [selectedStore, setSelectedStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);

  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  const [loadingStores, setLoadingStores] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [loadingSuki, setLoadingSuki] = useState<string | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);

  // Prevent outdated requests from replacing newer results.
  const storeRequestRef = useRef(0);
  const productRequestRef = useRef(0);

  // ======================================
  // DEFAULT AREA
  // ======================================

  useEffect(() => {
    if (defaultBarangay && selectedBarangay !== defaultBarangay) {
      setSelectedBarangay(defaultBarangay);
    }
  }, [defaultBarangay]);

  // ======================================
  // LOAD STORES
  // ======================================

  useEffect(() => {
    let cancelled = false;
    const requestId = ++storeRequestRef.current;

    async function loadBarangayData() {
      setLoadingStores(true);

      try {
        const [storeList, suki] = await Promise.all([
          fetchStoresByBarangay(selectedBarangay),
          customerId ? fetchSukiStoreIds(customerId) : Promise.resolve([]),
        ]);

        if (cancelled || requestId !== storeRequestRef.current) {
          return;
        }

        // Do not accidentally erase an existing store list when a
        // refresh unexpectedly returns an empty response.
        setStores((previous) => {
          if (storeList.length === 0 && previous.length > 0) {
            console.warn(
              "Marketplace refresh returned no stores. Keeping the previous store list.",
            );

            return previous;
          }

          return storeList;
        });

        setSukiIds(suki);
      } catch (err: any) {
        if (!cancelled) {
          console.error(
            "Could not load marketplace stores:",
            err?.message || err,
          );

          Alert.alert(
            "Error Loading Stores",
            err?.message ||
              "Could not load stores. Your existing store list has been preserved.",
          );
        }
      } finally {
        if (!cancelled && requestId === storeRequestRef.current) {
          setLoadingStores(false);
        }
      }
    }

    loadBarangayData();

    return () => {
      cancelled = true;
    };
  }, [selectedBarangay, customerId, refreshKey, refreshSignal]);

  // ======================================
  // AUTOMATIC STORE AVAILABILITY
  // ======================================

  useEffect(() => {
    const timer = setInterval(() => {
      setStores((previous) => {
        let changed = false;

        const updated = previous.map((store) => {
          const isOpen = isStoreCurrentlyOpen(store);

          if (isOpen !== store.is_open) {
            changed = true;
            return { ...store, is_open: isOpen };
          }

          return store;
        });

        return changed ? updated : previous;
      });

      setSelectedStore((previous) => {
        if (!previous) return previous;

        const isOpen = isStoreCurrentlyOpen(previous);

        return isOpen !== previous.is_open
          ? { ...previous, is_open: isOpen }
          : previous;
      });
    }, 30_000);

    return () => clearInterval(timer);
  }, []);

  // ======================================
  // CHANGE MARKET AREA
  // ======================================

  function handleChangeBarangay(barangay: string) {
    if (barangay === selectedBarangay) return;

    setSelectedBarangay(barangay);

    setStores([]);
    setSelectedStore(null);
    setProducts([]);
    setSelectedCategory("All");
    setSearchQuery("");
  }

  // ======================================
  // REFRESH STORES
  // ======================================

  function handleRefreshStores() {
    if (loadingStores) return;

    setRefreshKey((previous) => previous + 1);
  }

  // ======================================
  // OPEN STORE
  // ======================================

  async function openStore(store: Store) {
    const requestId = ++productRequestRef.current;

    const latestStore = {
      ...store,
      is_open: isStoreCurrentlyOpen(store),
    };

    setSelectedStore(latestStore);
    setSelectedCategory("All");
    setSearchQuery("");
    setLoadingProducts(true);
    setProducts([]);

    try {
      const items = await fetchStoreProducts(store.id);

      if (requestId !== productRequestRef.current) {
        return;
      }

      setProducts(items);
    } catch (err: any) {
      if (requestId === productRequestRef.current) {
        Alert.alert(
          "Error Loading Products",
          err?.message || "Could not load products.",
        );
      }
    } finally {
      if (requestId === productRequestRef.current) {
        setLoadingProducts(false);
      }
    }
  }

  // ======================================
  // CLOSE STORE
  // ======================================

  function handleBackToStores() {
    // Invalidate any product request still running.
    productRequestRef.current += 1;

    setSelectedStore(null);
    setProducts([]);
    setLoadingProducts(false);
    setSearchQuery("");
    setSelectedCategory("All");
  }

  // ======================================
  // SUKI STORES
  // ======================================

  async function handleToggleSuki(storeId: string) {
    if (!customerId) {
      Alert.alert(
        "Sign In Required",
        "Create a customer account or sign in to save your favorite stores.",
      );
      return;
    }

    if (loadingSuki) return;

    const isSuki = sukiIds.includes(storeId);

    setLoadingSuki(storeId);

    try {
      await toggleSukiStore(customerId, storeId, isSuki);

      setSukiIds((previous) =>
        isSuki
          ? previous.filter((id) => id !== storeId)
          : [...previous, storeId],
      );
    } catch (err: any) {
      Alert.alert(
        "Could Not Update Favorite",
        err?.message || "Please try again.",
      );
    } finally {
      setLoadingSuki(null);
    }
  }

  // ======================================
  // FILTER AND SORT STORES
  // ======================================

  const sortedStores = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return [...stores]
      .filter((store) => {
        if (!query || selectedStore) return true;

        return (
          store.name.toLowerCase().includes(query) ||
          store.barangay.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        const aSuki = sukiIds.includes(a.id) ? 0 : 1;
        const bSuki = sukiIds.includes(b.id) ? 0 : 1;

        if (aSuki !== bSuki) return aSuki - bSuki;

        if (a.is_open !== b.is_open) {
          return a.is_open ? -1 : 1;
        }

        return a.name.localeCompare(b.name);
      });
  }, [stores, sukiIds, searchQuery, selectedStore]);

  // ======================================
  // FILTER PRODUCTS
  // ======================================

  const visibleProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return products.filter((product) => {
      const matchesCategory =
        selectedCategory === "All" || product.category === selectedCategory;

      const matchesSearch =
        !query ||
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query);

      return matchesCategory && matchesSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  // ======================================
  // MARKETPLACE UI
  // ======================================

  return (
    <View style={styles.flex}>
      {!selectedStore ? (
        <>
          {/* WELCOME BANNER */}

          <View style={styles.hero}>
            <View style={styles.heroCircle} />

            <Text style={styles.heroEyebrow}>YOUR NEIGHBORHOOD MARKET</Text>

            <Text style={styles.heroTitle}>
              Fresh finds,{"\n"}
              right around you.
            </Text>

            <Text style={styles.heroDescription}>
              Discover everyday essentials from local stores in Rodriguez.
            </Text>

            <View style={styles.locationPill}>
              <Text style={styles.locationIcon}>⌖</Text>

              <Text style={styles.locationText}>
                {selectedBarangay}, Rodriguez
              </Text>
            </View>
          </View>

          {/* AREA SELECTOR */}

          <View style={styles.areaSection}>
            <Text style={styles.sectionTitle}>Your market area</Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.areaChips}
            >
              {BARANGAYS.map((barangay) => {
                const active = barangay === selectedBarangay;

                return (
                  <TouchableOpacity
                    key={barangay}
                    style={[styles.areaChip, active && styles.areaChipActive]}
                    onPress={() => handleChangeBarangay(barangay)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.areaChipText,
                        active && styles.areaChipTextActive,
                      ]}
                    >
                      {barangay}
                    </Text>

                    {barangay === defaultBarangay && (
                      <Text
                        style={[
                          styles.homeMark,
                          active && styles.homeMarkActive,
                        ]}
                      >
                        HOME
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* SEARCH */}

          <View style={styles.searchWrap}>
            <Text style={styles.searchIcon}>⌕</Text>

            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search local stores..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="search"
              autoCapitalize="none"
            />

            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery("")}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Text style={styles.clearSearch}>×</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* STORES HEADER */}

          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Local stores</Text>

              <Text style={styles.sectionSubtitle}>
                {sortedStores.length} stores in your area
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.refreshButton,
                loadingStores && styles.refreshButtonDisabled,
              ]}
              onPress={handleRefreshStores}
              disabled={loadingStores}
              activeOpacity={0.8}
            >
              {loadingStores ? (
                <ActivityIndicator size="small" color={COLORS.green} />
              ) : (
                <Text style={styles.refreshText}>REFRESH</Text>
              )}
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          {/* STORE DETAIL HEADER */}

          <View style={styles.selectedHeader}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={handleBackToStores}
              activeOpacity={0.8}
            >
              <Text style={styles.backText}>‹</Text>
              <Text style={styles.backLabel}>All stores</Text>
            </TouchableOpacity>

            <Text style={styles.selectedStoreName}>{selectedStore.name}</Text>

            <View
              style={[
                styles.statusPill,
                selectedStore.is_open ? styles.statusOpen : styles.statusClosed,
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  selectedStore.is_open
                    ? styles.statusDotOpen
                    : styles.statusDotClosed,
                ]}
              />

              <Text style={styles.statusText}>
                {selectedStore.is_open ? "OPEN NOW" : "CLOSED"}
              </Text>
            </View>

            <Text style={styles.storeMeta}>
              {selectedStore.barangay} •{" "}
              {selectedStore.open_hours || "Business hours not set"}
            </Text>

            {!selectedStore.is_open && (
              <View style={styles.closedNotice}>
                <Text style={styles.closedNoticeText}>
                  This store is closed right now. You can browse products, but
                  ordering is unavailable.
                </Text>
              </View>
            )}
          </View>

          <View style={styles.searchWrap}>
            <Text style={styles.searchIcon}>⌕</Text>

            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search this store's products..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="search"
              autoCapitalize="none"
            />

            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery("")}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Text style={styles.clearSearch}>×</Text>
              </TouchableOpacity>
            )}
          </View>

          <CategoryBar
            selected={selectedCategory}
            onSelect={setSelectedCategory}
          />

          <View style={styles.productResultsHeader}>
            <Text style={styles.sectionTitle}>Products</Text>

            <Text style={styles.sectionSubtitle}>
              {visibleProducts.length} items
            </Text>
          </View>
        </>
      )}

      {/* STORE LIST */}

      {!selectedStore &&
        (loadingStores && stores.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={COLORS.green} />

            <Text style={styles.loadingText}>Finding local stores...</Text>
          </View>
        ) : (
          <FlatList
            data={sortedStores}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.storeList}
            showsVerticalScrollIndicator={false}
            refreshing={loadingStores}
            onRefresh={handleRefreshStores}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyIcon}>STORE</Text>

                <Text style={styles.emptyTitle}>No stores found</Text>

                <Text style={styles.emptyText}>
                  Try another market area or refresh your store list.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isSuki = sukiIds.includes(item.id);

              return (
                <TouchableOpacity
                  style={styles.storeCard}
                  onPress={() => openStore(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.storeAvatar}>
                    <Text style={styles.storeAvatarText}>
                      {item.name.trim().charAt(0).toUpperCase()}
                    </Text>
                  </View>

                  <View style={styles.storeDetails}>
                    <View style={styles.storeNameRow}>
                      <Text style={styles.storeName} numberOfLines={1}>
                        {item.name}
                      </Text>

                      {isSuki && (
                        <View style={styles.sukiBadge}>
                          <Text style={styles.sukiBadgeText}>♥ SUKI</Text>
                        </View>
                      )}
                    </View>

                    <Text style={styles.storeBarangay}>{item.barangay}</Text>

                    <View style={styles.storeBottomRow}>
                      <View
                        style={[
                          styles.statusPill,
                          item.is_open
                            ? styles.statusOpen
                            : styles.statusClosed,
                        ]}
                      >
                        <View
                          style={[
                            styles.statusDot,
                            item.is_open
                              ? styles.statusDotOpen
                              : styles.statusDotClosed,
                          ]}
                        />

                        <Text style={styles.statusText}>
                          {item.is_open ? "OPEN" : "CLOSED"}
                        </Text>
                      </View>

                      <Text style={styles.storeHours} numberOfLines={1}>
                        {item.open_hours || "Hours not set"}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.storeActions}>
                    <TouchableOpacity
                      style={styles.favoriteButton}
                      onPress={() => handleToggleSuki(item.id)}
                      disabled={loadingSuki === item.id}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isSuki ? "Remove favorite store" : "Add favorite store"
                      }
                    >
                      <Text style={styles.favoriteIcon}>
                        {loadingSuki === item.id ? "..." : isSuki ? "♥" : "♡"}
                      </Text>
                    </TouchableOpacity>

                    <Text style={styles.chevron}>›</Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        ))}

      {/* PRODUCT LIST */}

      {selectedStore &&
        (loadingProducts ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={COLORS.green} />

            <Text style={styles.loadingText}>Loading products...</Text>
          </View>
        ) : (
          <FlatList
            data={visibleProducts}
            keyExtractor={(item) => item.id.toString()}
            contentContainerStyle={styles.productList}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyIcon}>ITEMS</Text>

                <Text style={styles.emptyTitle}>No products found</Text>

                <Text style={styles.emptyText}>
                  Try another category or search term.
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <ProductCard
                product={item}
                quantityInCart={cart[item.id] || 0}
                onAdd={onAddToCart}
                storeOpen={selectedStore.is_open}
              />
            )}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },

  hero: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 20,
    borderBottomLeftRadius: RADII.xxl,
    borderBottomRightRadius: RADII.xxl,
    overflow: "hidden",
  },

  heroCircle: {
    position: "absolute",
    width: 190,
    height: 190,
    borderRadius: 95,
    right: -80,
    top: -90,
    backgroundColor: "rgba(255,255,255,0.07)",
  },

  heroEyebrow: {
    color: "#ACD2B5",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.6,
  },

  heroTitle: {
    color: COLORS.white,
    fontSize: 27,
    lineHeight: 33,
    fontWeight: "900",
    letterSpacing: -0.7,
    marginTop: 10,
  },

  heroDescription: {
    maxWidth: 285,
    color: "#DBE9DF",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },

  locationPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: "rgba(255,255,255,0.13)",
    marginTop: 15,
  },

  locationIcon: {
    color: "#FFFFFF",
    fontSize: 18,
  },

  locationText: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: "800",
  },

  areaSection: {
    paddingTop: 17,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: COLORS.text,
    letterSpacing: -0.3,
  },

  sectionSubtitle: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 3,
  },

  areaChips: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 8,
  },

  areaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  areaChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },

  areaChipText: {
    color: COLORS.textSecondary,
    fontWeight: "800",
    fontSize: 10,
  },

  areaChipTextActive: {
    color: COLORS.white,
  },

  homeMark: {
    fontSize: 7,
    fontWeight: "900",
    color: COLORS.green,
  },

  homeMarkActive: {
    color: "#AED6B8",
  },

  searchWrap: {
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 15,
    paddingHorizontal: 13,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  searchIcon: {
    color: COLORS.textSecondary,
    fontSize: 25,
    marginRight: 8,
  },

  searchInput: {
    flex: 1,
    height: "100%",
    color: COLORS.text,
    fontSize: 12,
  },

  clearSearch: {
    color: COLORS.textSecondary,
    fontSize: 22,
    paddingHorizontal: 5,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 9,
  },

  refreshButton: {
    minWidth: 76,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.sm,
  },

  refreshButtonDisabled: {
    opacity: 0.7,
  },

  refreshText: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
  },

  storeList: {
    paddingHorizontal: 16,
    paddingBottom: 30,
    gap: 11,
  },

  storeCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },

  storeAvatar: {
    width: 49,
    height: 49,
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
  },

  storeAvatarText: {
    color: COLORS.primary,
    fontSize: 22,
    fontWeight: "900",
  },

  storeDetails: {
    flex: 1,
    marginLeft: 11,
    gap: 4,
    minWidth: 0,
  },

  storeNameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },

  storeName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "900",
    flexShrink: 1,
  },

  sukiBadge: {
    backgroundColor: COLORS.dangerSoft,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 5,
  },

  sukiBadgeText: {
    color: COLORS.danger,
    fontSize: 8,
    fontWeight: "900",
  },

  storeBarangay: {
    color: COLORS.textSecondary,
    fontSize: 10,
  },

  storeBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 3,
  },

  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },

  statusOpen: {
    backgroundColor: COLORS.greenSoft,
  },

  statusClosed: {
    backgroundColor: COLORS.dangerSoft,
  },

  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },

  statusDotOpen: {
    backgroundColor: COLORS.green,
  },

  statusDotClosed: {
    backgroundColor: COLORS.danger,
  },

  statusText: {
    fontSize: 8,
    fontWeight: "900",
    color: COLORS.text,
  },

  storeHours: {
    fontSize: 9,
    color: COLORS.textMuted,
    flexShrink: 1,
  },

  storeActions: {
    alignItems: "center",
    marginLeft: 6,
  },

  favoriteButton: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },

  favoriteIcon: {
    color: COLORS.danger,
    fontSize: 23,
  },

  chevron: {
    color: COLORS.textMuted,
    fontSize: 22,
    lineHeight: 22,
  },

  selectedHeader: {
    padding: 16,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 14,
  },

  backText: {
    fontSize: 27,
    lineHeight: 27,
    color: COLORS.green,
  },

  backLabel: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: "800",
  },

  selectedStoreName: {
    fontSize: 21,
    fontWeight: "900",
    color: COLORS.primary,
    letterSpacing: -0.5,
  },

  storeMeta: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 7,
    lineHeight: 16,
  },

  closedNotice: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADII.sm,
    padding: 9,
    marginTop: 10,
  },

  closedNoticeText: {
    color: COLORS.danger,
    fontSize: 10,
    fontWeight: "700",
    lineHeight: 15,
  },

  productResultsHeader: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  productList: {
    paddingHorizontal: 16,
    paddingBottom: 30,
    gap: 11,
  },

  loadingBox: {
    paddingTop: 45,
    alignItems: "center",
  },

  loadingText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 10,
  },

  emptyBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    marginTop: 15,
    marginHorizontal: 16,
    paddingVertical: 34,
    paddingHorizontal: 20,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  emptyIcon: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 10,
  },

  emptyTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: COLORS.text,
  },

  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 5,
  },
});
