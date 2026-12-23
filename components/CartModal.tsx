import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { supabase } from "../lib/supabase";
import { COLORS, RADII, SHADOWS } from "./theme";

interface CartProduct {
  id: number;
  store_id: string;
  name: string;
  unit: string;
  estimated_price: number;
  image_url?: string | null;
  stock_qty?: number;
  stores?: {
    name?: string;
  } | null;
}

interface CartModalProps {
  visible: boolean;
  cart: { [id: number]: number };
  barangay: string;
  isSignedIn?: boolean;
  onRequireSignIn?: () => void;
  onClose: () => void;
  onUpdateQty: (productId: number, delta: number) => void;
  onRemoveItem: (productId: number) => void;
  onConfirmBuy: (notes: {
    sellerNote: string;
    riderNote: string;
  }) => Promise<void>;
}

export function CartModal({
  visible,
  cart,
  barangay,
  isSignedIn = true,
  onRequireSignIn,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onConfirmBuy,
}: CartModalProps) {
  const [products, setProducts] = useState<CartProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [sellerNote, setSellerNote] = useState("");
  const [riderNote, setRiderNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const productIds = useMemo(
    () =>
      Object.keys(cart)
        .map(Number)
        .filter((id) => Number.isFinite(id) && cart[id] > 0),
    [cart],
  );

  const productIdKey = productIds.join(",");

  useEffect(() => {
    if (!visible) return;

    if (productIds.length === 0) {
      setProducts([]);
      setLoadError("");
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadCartProducts() {
      setLoading(true);
      setLoadError("");

      try {
        const { data, error } = await supabase
          .from("products")
          .select(
            "id, store_id, name, unit, estimated_price, image_url, stock_qty, stores(name)",
          )
          .in("id", productIds)
          .eq("is_active", true);

        if (error) throw error;

        if (!cancelled) {
          const normalized = ((data ?? []) as any[]).map((product) => ({
            ...product,
            estimated_price: Number(product.estimated_price) || 0,
            stock_qty: Math.max(0, Number(product.stock_qty) || 0),
          })) as CartProduct[];

          setProducts(normalized);
        }
      } catch (error: any) {
        if (!cancelled) {
          setLoadError(
            error?.message || "Could not load your cart items. Please retry.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadCartProducts();

    return () => {
      cancelled = true;
    };
  }, [visible, productIdKey, reloadKey]);

  const cartItems = useMemo(
    () =>
      products
        .filter((product) => (cart[product.id] ?? 0) > 0)
        .map((product) => {
          const qty = cart[product.id] ?? 0;
          const price = Number(product.estimated_price) || 0;
          const stock = Math.max(0, Number(product.stock_qty) || 0);

          return {
            ...product,
            qty,
            price,
            stock,
            subtotal: price * qty,
          };
        }),
    [products, cart],
  );

  const loadedProductIds = new Set(products.map((product) => product.id));

  const missingProductIds = productIds.filter(
    (productId) => !loadedProductIds.has(productId),
  );

  const storeIds = [
    ...new Set(
      cartItems
        .map((item) => item.store_id)
        .filter((storeId): storeId is string => Boolean(storeId)),
    ),
  ];

  const hasMultipleStores = storeIds.length > 1;

  const totalItems = cartItems.reduce((sum, item) => sum + item.qty, 0);

  const totalPrice = cartItems.reduce((sum, item) => sum + item.subtotal, 0);

  const unavailableItem = cartItems.find(
    (item) => item.stock <= 0 || item.qty > item.stock,
  );

  const canCheckout =
    cartItems.length > 0 &&
    !loading &&
    !loadError &&
    !submitting &&
    missingProductIds.length === 0 &&
    !hasMultipleStores &&
    !unavailableItem;

  function handleRemoveUnavailable() {
    missingProductIds.forEach((productId) => {
      onRemoveItem(productId);
    });
  }

  async function handleCheckout() {
    if (!isSignedIn) {
      Alert.alert(
        "Sign in to continue",
        "You can browse products as a guest, but you need a customer account to place an order.",
        [
          { text: "Not now", style: "cancel" },
          {
            text: "Sign in",
            onPress: () => {
              onClose();
              onRequireSignIn?.();
            },
          },
        ],
      );
      return;
    }

    if (loading) return;

    if (loadError) {
      Alert.alert(
        "Cart could not be checked",
        "Please refresh your cart before placing an order.",
      );
      return;
    }

    if (productIds.length === 0) {
      Alert.alert(
        "Your cart is empty",
        "Add products from a local store before checking out.",
      );
      return;
    }

    if (missingProductIds.length > 0) {
      Alert.alert(
        "Some products are unavailable",
        "Remove unavailable products from your cart before continuing.",
      );
      return;
    }

    if (hasMultipleStores) {
      Alert.alert(
        "One store per order",
        "Your cart contains products from more than one store. Remove products from other stores so you can check out with a single store.",
      );
      return;
    }

    if (unavailableItem) {
      Alert.alert(
        "Stock has changed",
        unavailableItem.stock <= 0
          ? `${unavailableItem.name} is currently out of stock.`
          : `${unavailableItem.name} has only ${unavailableItem.stock} available. Please update the quantity.`,
      );
      return;
    }

    setSubmitting(true);

    try {
      await onConfirmBuy({
        sellerNote: sellerNote.trim(),
        riderNote: riderNote.trim(),
      });

      setSellerNote("");
      setRiderNote("");
      onClose();
    } catch (error: any) {
      Alert.alert(
        "Order not completed",
        error?.message || "Could not place your order. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const selectedStoreName =
    cartItems[0]?.stores?.name || "Selected local store";

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      statusBarTranslucent
      onRequestClose={submitting ? undefined : onClose}
    >
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          style={styles.keyboardWrap}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.sheet}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <View style={styles.headerCopy}>
                <Text style={styles.eyebrow}>YOUR SELECTION</Text>
                <Text style={styles.title}>Shopping cart</Text>
                <Text style={styles.subtitle}>Delivery area: {barangay}</Text>
              </View>

              <TouchableOpacity
                onPress={onClose}
                style={styles.closeButton}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityLabel="Close shopping cart"
              >
                <Text style={styles.closeText}>×</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.itemsHeader}>
                <View>
                  <Text style={styles.sectionTitle}>Your items</Text>
                  <Text style={styles.sectionSubtitle}>
                    Review quantities and availability.
                  </Text>
                </View>

                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>{totalItems}</Text>
                </View>
              </View>

              {loading ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator color={COLORS.green} size="large" />
                  <Text style={styles.loadingText}>Checking your cart...</Text>
                </View>
              ) : loadError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorTitle}>
                    Could not load cart items
                  </Text>
                  <Text style={styles.errorText}>{loadError}</Text>

                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={() => setReloadKey((value) => value + 1)}
                  >
                    <Text style={styles.retryText}>Try again</Text>
                  </TouchableOpacity>
                </View>
              ) : cartItems.length === 0 && missingProductIds.length === 0 ? (
                <View style={styles.empty}>
                  <View style={styles.emptyIconWrap}>
                    <Text style={styles.emptyIcon}>🛒</Text>
                  </View>

                  <Text style={styles.emptyTitle}>Your cart is empty</Text>

                  <Text style={styles.emptyText}>
                    Explore local stores and add the products you need. Your
                    selected items will appear here.
                  </Text>

                  <TouchableOpacity
                    style={styles.continueButton}
                    onPress={onClose}
                  >
                    <Text style={styles.continueButtonText}>
                      Continue shopping
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  {missingProductIds.length > 0 && (
                    <View style={styles.warningBox}>
                      <Text style={styles.warningTitle}>
                        Some products are no longer available
                      </Text>
                      <Text style={styles.warningText}>
                        {missingProductIds.length} item(s) could not be found.
                        Remove them to continue.
                      </Text>

                      <TouchableOpacity
                        style={styles.warningAction}
                        onPress={handleRemoveUnavailable}
                      >
                        <Text style={styles.warningActionText}>
                          Remove unavailable items
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {hasMultipleStores && (
                    <View style={styles.warningBox}>
                      <Text style={styles.warningTitle}>
                        Your cart has products from multiple stores
                      </Text>
                      <Text style={styles.warningText}>
                        eMarket checkout currently supports one store per order.
                        Remove items from other stores before placing your
                        order.
                      </Text>
                    </View>
                  )}

                  {!hasMultipleStores && cartItems.length > 0 && (
                    <View style={styles.storeNotice}>
                      <View style={styles.storeNoticeIcon}>
                        <Text style={styles.storeNoticeIconText}>S</Text>
                      </View>

                      <View style={styles.storeNoticeCopy}>
                        <Text style={styles.storeNoticeLabel}>
                          ORDERING FROM
                        </Text>
                        <Text style={styles.storeNoticeName} numberOfLines={1}>
                          {selectedStoreName}
                        </Text>
                      </View>

                      <View style={styles.singleStoreBadge}>
                        <Text style={styles.singleStoreBadgeText}>
                          ONE STORE
                        </Text>
                      </View>
                    </View>
                  )}

                  {cartItems.map((item) => {
                    const stockError = item.stock <= 0 || item.qty > item.stock;

                    return (
                      <View key={item.id} style={styles.itemCard}>
                        <View style={styles.itemMain}>
                          {item.image_url ? (
                            <Image
                              source={{ uri: item.image_url }}
                              style={styles.itemImage}
                              resizeMode="cover"
                            />
                          ) : (
                            <View style={styles.itemImagePlaceholder}>
                              <Text style={styles.itemImagePlaceholderText}>
                                🥬
                              </Text>
                            </View>
                          )}

                          <View style={styles.itemDetails}>
                            <Text style={styles.itemName} numberOfLines={2}>
                              {item.name}
                            </Text>

                            <Text style={styles.itemUnit}>
                              ₱{item.price.toFixed(2)} / {item.unit}
                            </Text>

                            <Text style={styles.subtotal}>
                              ₱{item.subtotal.toFixed(2)}
                            </Text>

                            <Text
                              style={[
                                styles.stockText,
                                stockError && styles.stockError,
                              ]}
                            >
                              {item.stock <= 0
                                ? "Out of stock"
                                : stockError
                                  ? `Only ${item.stock} available`
                                  : `${item.stock} available`}
                            </Text>
                          </View>

                          <TouchableOpacity
                            style={styles.removeButton}
                            onPress={() => onRemoveItem(item.id)}
                            disabled={submitting}
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${item.name}`}
                          >
                            <Text style={styles.removeText}>Remove</Text>
                          </TouchableOpacity>
                        </View>

                        <View style={styles.itemFooter}>
                          <Text style={styles.quantityLabel}>Quantity</Text>

                          <View style={styles.quantityControl}>
                            <TouchableOpacity
                              style={styles.quantityButton}
                              onPress={() => onUpdateQty(item.id, -1)}
                              disabled={submitting}
                              accessibilityRole="button"
                              accessibilityLabel={`Decrease ${item.name} quantity`}
                            >
                              <Text style={styles.quantityButtonText}>−</Text>
                            </TouchableOpacity>

                            <Text style={styles.quantityValue}>{item.qty}</Text>

                            <TouchableOpacity
                              style={[
                                styles.quantityButton,
                                styles.plusButton,
                                item.qty >= item.stock &&
                                  styles.quantityDisabled,
                              ]}
                              onPress={() => onUpdateQty(item.id, 1)}
                              disabled={submitting || item.qty >= item.stock}
                              accessibilityRole="button"
                              accessibilityLabel={`Increase ${item.name} quantity`}
                            >
                              <Text style={styles.quantityButtonText}>+</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </View>
                    );
                  })}

                  <View style={styles.notesSection}>
                    <Text style={styles.sectionTitle}>Order instructions</Text>

                    <Text style={styles.sectionSubtitle}>
                      Add helpful details for the seller and delivery driver.
                    </Text>

                    <Text style={styles.label}>For the seller</Text>
                    <TextInput
                      style={styles.noteInput}
                      value={sellerNote}
                      onChangeText={setSellerNote}
                      placeholder="Preparation requests, substitutions, or product preferences..."
                      placeholderTextColor={COLORS.textMuted}
                      multiline
                      maxLength={300}
                      textAlignVertical="top"
                      editable={!submitting}
                    />

                    <Text style={styles.characterCount}>
                      {sellerNote.length}/300
                    </Text>

                    <Text style={styles.label}>For the delivery driver</Text>
                    <TextInput
                      style={styles.noteInput}
                      value={riderNote}
                      onChangeText={setRiderNote}
                      placeholder="House number, street, nearby landmark, or delivery instructions..."
                      placeholderTextColor={COLORS.textMuted}
                      multiline
                      maxLength={300}
                      textAlignVertical="top"
                      editable={!submitting}
                    />

                    <Text style={styles.characterCount}>
                      {riderNote.length}/300
                    </Text>
                  </View>
                </>
              )}
            </ScrollView>

            <View style={styles.checkoutSection}>
              <View style={styles.totalRow}>
                <View>
                  <Text style={styles.totalLabel}>Order total</Text>
                  <Text style={styles.totalSmall}>
                    {totalItems} {totalItems === 1 ? "item" : "items"}
                  </Text>
                </View>

                <Text style={styles.totalValue}>₱{totalPrice.toFixed(2)}</Text>
              </View>

              <TouchableOpacity
                style={[
                  styles.checkoutButton,
                  !canCheckout && styles.checkoutDisabled,
                ]}
                onPress={handleCheckout}
                disabled={
                  submitting ||
                  loading ||
                  Boolean(loadError) ||
                  (isSignedIn && !canCheckout)
                }
                activeOpacity={0.86}
                accessibilityRole="button"
                accessibilityLabel="Place order"
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.checkoutText}>
                    {isSignedIn ? "Place order" : "Sign in to place order"}
                  </Text>
                )}
              </TouchableOpacity>

              <Text style={styles.checkoutHint}>
                {hasMultipleStores
                  ? "Keep items from one store to continue."
                  : !isSignedIn
                    ? "A customer account is required to place an order."
                    : "Your order will be sent to the selected store."}
              </Text>
            </View>
          </View>
        </KeyboardAvoidingView>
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

  keyboardWrap: {
    width: "100%",
    maxHeight: "96%",
  },

  sheet: {
    height: "94%",
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 17,
    paddingTop: 10,
    paddingBottom: 12,
    overflow: "hidden",
  },

  handle: {
    width: 44,
    height: 5,
    borderRadius: 5,
    alignSelf: "center",
    backgroundColor: "#CDD5CE",
    marginBottom: 14,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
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
    color: COLORS.primary,
    fontSize: 25,
    lineHeight: 31,
    fontWeight: "900",
    marginTop: 3,
  },

  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surfaceSoft,
    marginLeft: 10,
  },

  closeText: {
    color: COLORS.text,
    fontSize: 27,
    fontWeight: "700",
    lineHeight: 30,
  },

  scroll: {
    flex: 1,
  },

  scrollContent: {
    paddingBottom: 20,
  },

  itemsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 16,
    paddingBottom: 12,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "900",
  },

  sectionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },

  countBadge: {
    minWidth: 35,
    height: 35,
    paddingHorizontal: 9,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  countBadgeText: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "900",
  },

  loadingBox: {
    paddingVertical: 35,
    alignItems: "center",
  },

  loadingText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 11,
  },

  errorBox: {
    padding: 16,
    marginTop: 8,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: "#F3D0CC",
  },

  errorTitle: {
    color: COLORS.danger,
    fontSize: 15,
    fontWeight: "900",
  },

  errorText: {
    color: "#8F3C3C",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },

  retryButton: {
    minHeight: 42,
    paddingHorizontal: 14,
    alignSelf: "flex-start",
    justifyContent: "center",
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    marginTop: 12,
  },

  retryText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "800",
  },

  empty: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 22,
  },

  emptyIconWrap: {
    width: 70,
    height: 70,
    borderRadius: 23,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyIcon: {
    fontSize: 32,
  },

  emptyTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "900",
    marginTop: 14,
  },

  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 6,
  },

  continueButton: {
    minHeight: 45,
    paddingHorizontal: 18,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 17,
  },

  continueButtonText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "900",
  },

  warningBox: {
    padding: 13,
    borderRadius: RADII.md,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: "#F3D8B5",
    marginBottom: 11,
  },

  warningTitle: {
    color: "#76501D",
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
  },

  warningText: {
    color: "#765A31",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },

  warningAction: {
    alignSelf: "flex-start",
    minHeight: 38,
    justifyContent: "center",
    paddingHorizontal: 11,
    backgroundColor: "#F8E3C5",
    borderRadius: RADII.sm,
    marginTop: 10,
  },

  warningActionText: {
    color: "#76501D",
    fontSize: 12,
    fontWeight: "900",
  },

  storeNotice: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: "#D5E9DA",
    marginBottom: 11,
  },

  storeNoticeIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  storeNoticeIconText: {
    color: COLORS.white,
    fontSize: 19,
    fontWeight: "900",
  },

  storeNoticeCopy: {
    flex: 1,
    minWidth: 0,
    marginLeft: 10,
  },

  storeNoticeLabel: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.7,
  },

  storeNoticeName: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 3,
  },

  singleStoreBadge: {
    backgroundColor: "#D7ECDD",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    marginLeft: 7,
  },

  singleStoreBadgeText: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
  },

  itemCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
    ...SHADOWS.card,
  },

  itemMain: {
    flexDirection: "row",
    alignItems: "flex-start",
  },

  itemImage: {
    width: 66,
    height: 66,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceSoft,
  },

  itemImagePlaceholder: {
    width: 66,
    height: 66,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  itemImagePlaceholderText: {
    fontSize: 25,
  },

  itemDetails: {
    flex: 1,
    minWidth: 0,
    marginLeft: 11,
  },

  itemName: {
    color: COLORS.text,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
  },

  itemUnit: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },

  subtotal: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "900",
    marginTop: 5,
  },

  stockText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 4,
  },

  stockError: {
    color: COLORS.danger,
  },

  removeButton: {
    minHeight: 38,
    minWidth: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    marginLeft: 5,
  },

  removeText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.danger,
  },

  itemFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
    marginTop: 11,
  },

  quantityLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },

  quantityControl: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },

  quantityButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },

  plusButton: {
    backgroundColor: COLORS.greenSoft,
  },

  quantityDisabled: {
    opacity: 0.45,
  },

  quantityButtonText: {
    color: COLORS.primary,
    fontSize: 22,
    fontWeight: "900",
  },

  quantityValue: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
    minWidth: 20,
    textAlign: "center",
  },

  notesSection: {
    paddingTop: 15,
    gap: 7,
  },

  label: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "800",
    marginTop: 9,
  },

  noteInput: {
    minHeight: 76,
    maxHeight: 110,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 19,
  },

  characterCount: {
    color: COLORS.textMuted,
    fontSize: 10,
    textAlign: "right",
    marginTop: -3,
  },

  checkoutSection: {
    paddingTop: 13,
    marginTop: 5,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.background,
  },

  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },

  totalLabel: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
  },

  totalSmall: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },

  totalValue: {
    color: COLORS.primary,
    fontSize: 25,
    fontWeight: "900",
  },

  checkoutButton: {
    minHeight: 52,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },

  checkoutDisabled: {
    backgroundColor: "#A9B4AB",
  },

  checkoutText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "900",
  },

  checkoutHint: {
    color: COLORS.textMuted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 8,
  },
});
