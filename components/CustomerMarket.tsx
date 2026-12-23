import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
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
  isStoreCurrentlyOpen,
  toggleSukiStore,
} from "../services/marketplace";

import { Product, Store } from "../types";
import { CategoryBar } from "./CategoryBar";
import { ProductCard } from "./ProductCard";
import { KusinaAI } from "./KusinaAI";
import { COLORS, RADII, SHADOWS } from "./theme";

interface CustomerMarketProps {
  customerId: string | null;
  defaultBarangay: string;
  cart: { [id: number]: number };
  onAddToCart: (productId: number) => void;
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
  const [kusinaVisible, setKusinaVisible] = useState(false);

  const storeRequestRef = useRef(0);
  const productRequestRef = useRef(0);

  useEffect(() => {
    if (defaultBarangay && defaultBarangay !== selectedBarangay) {
      setSelectedBarangay(defaultBarangay);
    }
  }, [defaultBarangay]);

  // LOAD STORES AND CUSTOMER FAVORITES
  useEffect(() => {
    let cancelled = false;
    const requestId = ++storeRequestRef.current;

    async function loadBarangayData() {
      setLoadingStores(true);

      try {
        const [storeList, suki] = await Promise.all([
          fetchStoresByBarangay(selectedBarangay),
          customerId
            ? fetchSukiStoreIds(customerId)
            : Promise.resolve([] as string[]),
        ]);

        if (cancelled || requestId !== storeRequestRef.current) return;

        setStores(storeList);
        setSukiIds(suki);
      } catch (error: any) {
        if (!cancelled) {
          Alert.alert(
            "Could not load stores",
            error?.message ||
              "Check your connection and try refreshing the marketplace.",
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

  // UPDATE AUTOMATIC STORE AVAILABILITY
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

        return isOpen === previous.is_open
          ? previous
          : { ...previous, is_open: isOpen };
      });
    }, 30_000);

    return () => clearInterval(timer);
  }, []);

  function handleChangeBarangay(barangay: string) {
    if (barangay === selectedBarangay) return;

    productRequestRef.current += 1;

    setSelectedBarangay(barangay);
    setStores([]);
    setSelectedStore(null);
    setProducts([]);
    setSelectedCategory("All");
    setSearchQuery("");
    setLoadingProducts(false);
  }

  function handleRefreshStores() {
    if (loadingStores) return;
    setRefreshKey((previous) => previous + 1);
  }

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

      if (requestId !== productRequestRef.current) return;

      setProducts(items);
    } catch (error: any) {
      if (requestId === productRequestRef.current) {
        Alert.alert(
          "Could not load products",
          error?.message || "Please try opening this store again.",
        );
      }
    } finally {
      if (requestId === productRequestRef.current) {
        setLoadingProducts(false);
      }
    }
  }

  function handleBackToStores() {
    productRequestRef.current += 1;

    setSelectedStore(null);
    setProducts([]);
    setLoadingProducts(false);
    setSearchQuery("");
    setSelectedCategory("All");
  }

  async function handleToggleSuki(storeId: string) {
    if (!customerId) {
      Alert.alert(
        "Sign in to save stores",
        "Create a customer account or sign in to keep your favorite local stores.",
      );
      return;
    }

    if (loadingSuki) return;

    const currentlySuki = sukiIds.includes(storeId);

    setLoadingSuki(storeId);

    try {
      await toggleSukiStore(customerId, storeId, currentlySuki);

      setSukiIds((previous) =>
        currentlySuki
          ? previous.filter((id) => id !== storeId)
          : [...previous, storeId],
      );
    } catch (error: any) {
      Alert.alert(
        "Could not update favorite",
        error?.message || "Please try again.",
      );
    } finally {
      setLoadingSuki(null);
    }
  }

  const sortedStores = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return [...stores]
      .filter((store) => {
        if (!query) return true;

        return (
          store.name.toLowerCase().includes(query) ||
          store.barangay.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        const aSuki = sukiIds.includes(a.id) ? 0 : 1;
        const bSuki = sukiIds.includes(b.id) ? 0 : 1;

        if (aSuki !== bSuki) return aSuki - bSuki;
        if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;

        return a.name.localeCompare(b.name);
      });
  }, [stores, sukiIds, searchQuery]);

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

  function renderStoreCard({ item }: { item: Store }) {
    const isSuki = sukiIds.includes(item.id);
    const favoriteBusy = loadingSuki === item.id;

    return (
      <View style={styles.storeCard}>
        <Pressable
          style={styles.storeMainPressable}
          onPress={() => openStore(item)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.name}, ${item.is_open ? "open" : "closed"}`}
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
                  item.is_open ? styles.statusOpen : styles.statusClosed,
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
                  {item.is_open ? "OPEN NOW" : "CLOSED"}
                </Text>
              </View>

              <Text style={styles.storeHours} numberOfLines={1}>
                {item.open_hours || "Hours not set"}
              </Text>
            </View>
          </View>

          <Text style={styles.chevron}>›</Text>
        </Pressable>

        <View style={styles.storeActions}>
          <TouchableOpacity
            style={styles.favoriteButton}
            onPress={() => handleToggleSuki(item.id)}
            disabled={favoriteBusy}
            activeOpacity={0.7}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={
              isSuki
                ? `Remove ${item.name} from favorites`
                : `Add ${item.name} to favorites`
            }
            accessibilityState={{ disabled: favoriteBusy }}
          >
            <Text
              style={[styles.favoriteIcon, isSuki && styles.favoriteIconActive]}
            >
              {favoriteBusy ? "…" : isSuki ? "♥" : "♡"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      {!selectedStore ? (
        <>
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

          <TouchableOpacity
            style={styles.kusinaLauncher}
            onPress={() => setKusinaVisible(true)}
            activeOpacity={0.84}
            accessibilityRole="button"
            accessibilityLabel="Open Kusina AI meal assistant"
          >
            <View style={styles.kusinaLauncherMark}>
              <Text style={styles.kusinaLauncherMarkText}>K</Text>
            </View>

            <View style={styles.kusinaLauncherContent}>
              <Text style={styles.kusinaLauncherTitle}>Meet Kusina AI</Text>
              <Text style={styles.kusinaLauncherDescription}>
                Get meal ideas, plan your budget, and find ingredients from
                local stores.
              </Text>
            </View>

            <Text style={styles.kusinaLauncherArrow}>›</Text>
          </TouchableOpacity>

          <View style={styles.areaSection}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionTitle}>Your market area</Text>
              <Text style={styles.sectionHint}>Choose your area</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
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
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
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

          <View style={styles.searchWrap}>
            <Text style={styles.searchIcon}>⌕</Text>

            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search stores in this area..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="search"
              autoCapitalize="none"
              accessibilityLabel="Search local stores"
            />

            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery("")}
                style={styles.clearSearchButton}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <Text style={styles.clearSearch}>×</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Local stores</Text>
              <Text style={styles.sectionSubtitle}>
                {sortedStores.length}{" "}
                {sortedStores.length === 1 ? "store" : "stores"} in{" "}
                {selectedBarangay}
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
                <>
                  <Text style={styles.refreshIcon}>↻</Text>
                  <Text style={styles.refreshText}>Refresh</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          <View style={styles.selectedHeader}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={handleBackToStores}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Back to all stores"
            >
              <Text style={styles.backText}>‹</Text>
              <Text style={styles.backLabel}>All stores</Text>
            </TouchableOpacity>

            <Text style={styles.selectedStoreName}>{selectedStore.name}</Text>

            <View style={styles.selectedMetaRow}>
              <View
                style={[
                  styles.statusPill,
                  selectedStore.is_open
                    ? styles.statusOpen
                    : styles.statusClosed,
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

              <Text style={styles.storeMeta}>{selectedStore.barangay}</Text>
            </View>

            <Text style={styles.storeHoursDetail}>
              {selectedStore.open_hours || "Business hours not set"}
            </Text>

            {!selectedStore.is_open && (
              <View style={styles.closedNotice}>
                <Text style={styles.closedNoticeTitle}>
                  This store is currently closed
                </Text>
                <Text style={styles.closedNoticeText}>
                  You can still browse the products, but adding items to your
                  cart is disabled until the store opens.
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
              placeholder="Search products in this store..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="search"
              autoCapitalize="none"
              accessibilityLabel="Search products in this store"
            />

            {searchQuery.length > 0 && (
              <TouchableOpacity
                onPress={() => setSearchQuery("")}
                style={styles.clearSearchButton}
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
            <View>
              <Text style={styles.sectionTitle}>Products</Text>
              <Text style={styles.sectionSubtitle}>
                {visibleProducts.length}{" "}
                {visibleProducts.length === 1 ? "item" : "items"} found
              </Text>
            </View>

            {selectedCategory !== "All" && (
              <TouchableOpacity
                onPress={() => setSelectedCategory("All")}
                style={styles.clearFilterButton}
              >
                <Text style={styles.clearFilterText}>Clear filter</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}

      {!selectedStore &&
        (loadingStores && stores.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={COLORS.green} />
            <Text style={styles.loadingTitle}>Finding local stores</Text>
            <Text style={styles.loadingText}>
              Loading stores in {selectedBarangay}...
            </Text>
          </View>
        ) : (
          <FlatList
            data={sortedStores}
            keyExtractor={(item) => item.id}
            renderItem={renderStoreCard}
            contentContainerStyle={styles.storeList}
            showsVerticalScrollIndicator={false}
            refreshing={loadingStores}
            onRefresh={handleRefreshStores}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <View style={styles.emptyIconWrap}>
                  <Text style={styles.emptyIcon}>🏪</Text>
                </View>

                <Text style={styles.emptyTitle}>
                  {searchQuery ? "No matching stores" : "No stores found"}
                </Text>

                <Text style={styles.emptyText}>
                  {searchQuery
                    ? "Try another store name or clear your search."
                    : "There are no registered stores in this area yet. Try another barangay or refresh."}
                </Text>

                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    style={styles.emptyAction}
                    onPress={() => setSearchQuery("")}
                  >
                    <Text style={styles.emptyActionText}>Clear search</Text>
                  </TouchableOpacity>
                )}

                {!searchQuery && (
                  <TouchableOpacity
                    style={styles.emptyAction}
                    onPress={handleRefreshStores}
                    disabled={loadingStores}
                  >
                    <Text style={styles.emptyActionText}>Refresh stores</Text>
                  </TouchableOpacity>
                )}
              </View>
            }
          />
        ))}

      {selectedStore &&
        (loadingProducts ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={COLORS.green} />
            <Text style={styles.loadingTitle}>Loading products</Text>
            <Text style={styles.loadingText}>
              Checking this store's active listings...
            </Text>
          </View>
        ) : (
          <FlatList
            data={visibleProducts}
            keyExtractor={(item) => item.id.toString()}
            contentContainerStyle={styles.productList}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <View style={styles.emptyIconWrap}>
                  <Text style={styles.emptyIcon}>🧺</Text>
                </View>

                <Text style={styles.emptyTitle}>
                  {searchQuery || selectedCategory !== "All"
                    ? "No matching products"
                    : "No products listed"}
                </Text>

                <Text style={styles.emptyText}>
                  {searchQuery || selectedCategory !== "All"
                    ? "Try another search term or choose a different category."
                    : "This store has not listed any active products yet."}
                </Text>

                {(searchQuery || selectedCategory !== "All") && (
                  <TouchableOpacity
                    style={styles.emptyAction}
                    onPress={() => {
                      setSearchQuery("");
                      setSelectedCategory("All");
                    }}
                  >
                    <Text style={styles.emptyActionText}>
                      Show all products
                    </Text>
                  </TouchableOpacity>
                )}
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

      <KusinaAI
        visible={kusinaVisible}
        customerId={customerId}
        barangay={selectedBarangay}
        onClose={() => setKusinaVisible(false)}
        onAddToCart={onAddToCart}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minHeight: 0,
  },

  hero: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingTop: 21,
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
    color: "#B9DCC3",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
  },

  heroTitle: {
    color: COLORS.white,
    fontSize: 29,
    lineHeight: 35,
    fontWeight: "900",
    letterSpacing: -0.7,
    marginTop: 10,
  },

  heroDescription: {
    maxWidth: 300,
    color: "#E1EFE5",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },

  locationPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: "rgba(255,255,255,0.13)",
    marginTop: 15,
  },

  locationIcon: {
    color: COLORS.white,
    fontSize: 19,
  },

  locationText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "800",
  },

  kusinaLauncher: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 3,
    padding: 13,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    ...SHADOWS.card,
  },

  kusinaLauncherMark: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  kusinaLauncherMarkText: {
    color: COLORS.white,
    fontSize: 20,
    fontWeight: "900",
  },

  kusinaLauncherContent: {
    flex: 1,
    minWidth: 0,
    marginLeft: 12,
  },

  kusinaLauncherTitle: {
    color: COLORS.primary,
    fontSize: 15,
    fontWeight: "900",
  },

  kusinaLauncherDescription: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },

  kusinaLauncherArrow: {
    color: COLORS.green,
    fontSize: 28,
    fontWeight: "700",
    marginLeft: 8,
  },

  areaSection: {
    paddingTop: 17,
  },

  sectionHeadingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
  },

  sectionTitle: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "900",
    color: COLORS.text,
    letterSpacing: -0.3,
  },

  sectionHint: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "700",
  },

  sectionSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textSecondary,
    marginTop: 3,
  },

  areaChips: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 8,
  },

  areaChip: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: RADII.pill,
    paddingHorizontal: 13,
    paddingVertical: 9,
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
    fontSize: 12,
  },

  areaChipTextActive: {
    color: COLORS.white,
  },

  homeMark: {
    fontSize: 9,
    fontWeight: "900",
    color: COLORS.green,
  },

  homeMarkActive: {
    color: "#B9DCC3",
  },

  searchWrap: {
    minHeight: 49,
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 7,
    marginBottom: 14,
    paddingHorizontal: 13,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
  },

  searchIcon: {
    color: COLORS.textSecondary,
    fontSize: 26,
    marginRight: 8,
  },

  searchInput: {
    flex: 1,
    minWidth: 0,
    height: 48,
    color: COLORS.text,
    fontSize: 14,
  },

  clearSearchButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },

  clearSearch: {
    color: COLORS.textSecondary,
    fontSize: 25,
    lineHeight: 27,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 10,
  },

  refreshButton: {
    minWidth: 91,
    minHeight: 40,
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 11,
    borderRadius: RADII.md,
  },

  refreshButtonDisabled: {
    opacity: 0.65,
  },

  refreshIcon: {
    color: COLORS.green,
    fontSize: 17,
    fontWeight: "900",
  },

  refreshText: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: "900",
  },

  storeList: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 11,
  },

  storeCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 11,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },

  storeMainPressable: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 2,
  },

  storeAvatar: {
    width: 51,
    height: 51,
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
  },

  storeAvatarText: {
    color: COLORS.primary,
    fontSize: 23,
    fontWeight: "900",
  },

  storeDetails: {
    flex: 1,
    minWidth: 0,
    marginLeft: 11,
    gap: 5,
  },

  storeNameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },

  storeName: {
    color: COLORS.text,
    fontSize: 14,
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
    fontSize: 9,
    fontWeight: "900",
  },

  storeBarangay: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },

  storeBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 2,
  },

  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },

  statusOpen: {
    backgroundColor: COLORS.greenSoft,
  },

  statusClosed: {
    backgroundColor: COLORS.dangerSoft,
  },

  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  statusDotOpen: {
    backgroundColor: COLORS.green,
  },

  statusDotClosed: {
    backgroundColor: COLORS.danger,
  },

  statusText: {
    fontSize: 10,
    fontWeight: "900",
    color: COLORS.text,
  },

  storeHours: {
    fontSize: 11,
    color: COLORS.textMuted,
    flexShrink: 1,
  },

  storeActions: {
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 3,
  },

  favoriteButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: COLORS.surfaceSoft,
  },

  favoriteIcon: {
    color: COLORS.textMuted,
    fontSize: 25,
  },

  favoriteIconActive: {
    color: COLORS.danger,
  },

  chevron: {
    color: COLORS.textMuted,
    fontSize: 25,
    lineHeight: 28,
    marginLeft: 6,
    marginRight: 2,
  },

  selectedHeader: {
    padding: 16,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  backButton: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 7,
    marginBottom: 12,
  },

  backText: {
    fontSize: 28,
    lineHeight: 29,
    color: COLORS.green,
  },

  backLabel: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: "900",
  },

  selectedStoreName: {
    fontSize: 23,
    lineHeight: 29,
    fontWeight: "900",
    color: COLORS.primary,
    letterSpacing: -0.5,
  },

  selectedMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 9,
  },

  storeMeta: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },

  storeHoursDetail: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 7,
  },

  closedNotice: {
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADII.md,
    padding: 12,
    marginTop: 12,
  },

  closedNoticeTitle: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: "900",
  },

  closedNoticeText: {
    color: "#8F3C3C",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  productResultsHeader: {
    paddingHorizontal: 16,
    paddingBottom: 11,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  clearFilterButton: {
    minHeight: 38,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
  },

  clearFilterText: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: "800",
  },

  productList: {
    paddingHorizontal: 16,
    paddingBottom: 30,
    gap: 11,
  },

  loadingBox: {
    flex: 1,
    minHeight: 180,
    paddingTop: 35,
    alignItems: "center",
    justifyContent: "center",
  },

  loadingTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: COLORS.text,
    marginTop: 12,
  },

  loadingText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 5,
    textAlign: "center",
  },

  emptyBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    marginTop: 15,
    marginHorizontal: 16,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  emptyIconWrap: {
    width: 62,
    height: 62,
    borderRadius: 20,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },

  emptyIcon: {
    fontSize: 28,
  },

  emptyTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: COLORS.text,
    textAlign: "center",
  },

  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 6,
  },

  emptyAction: {
    minHeight: 43,
    paddingHorizontal: 15,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 15,
  },

  emptyActionText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "900",
  },
});
