import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
  name: string;
  unit: string;
  estimated_price: number;
  image_url?: string | null;
  stock_qty?: number;
}

interface CartModalProps {
  visible: boolean;
  cart: { [id: number]: number };
  barangay: string;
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
  onClose,
  onUpdateQty,
  onRemoveItem,
  onConfirmBuy,
}: CartModalProps) {
  const [products, setProducts] = useState<CartProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [sellerNote, setSellerNote] = useState("");
  const [riderNote, setRiderNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const productIds = Object.keys(cart)
    .map(Number)
    .filter((id) => cart[id] > 0);

  useEffect(() => {
    if (!visible) return;

    if (productIds.length === 0) {
      setProducts([]);
      return;
    }

    let cancelled = false;

    async function loadCartProducts() {
      setLoading(true);

      try {
        const { data, error } = await supabase
          .from("products")
          .select("id, name, unit, estimated_price, image_url, stock_qty")
          .in("id", productIds)
          .eq("is_active", true);

        if (error) throw error;

        if (!cancelled) {
          setProducts((data ?? []) as CartProduct[]);
        }
      } catch (err: any) {
        if (!cancelled) {
          Alert.alert(
            "Cart Error",
            err.message || "Could not load cart items.",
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
  }, [visible, productIds.join(",")]);

  const cartItems = products
    .filter((product) => (cart[product.id] ?? 0) > 0)
    .map((product) => {
      const qty = cart[product.id] ?? 0;
      const price = Number(product.estimated_price) || 0;

      return {
        ...product,
        qty,
        price,
        subtotal: price * qty,
        stock: Math.max(0, Number(product.stock_qty) || 0),
      };
    });

  const totalItems = cartItems.reduce((sum, item) => sum + item.qty, 0);

  const totalPrice = cartItems.reduce((sum, item) => sum + item.subtotal, 0);

  const canCheckout =
    cartItems.length > 0 &&
    !submitting &&
    cartItems.every((item) => item.qty <= item.stock && item.stock > 0);

  async function handleCheckout() {
    if (cartItems.length === 0) {
      Alert.alert(
        "Your Cart Is Empty",
        "Add products from a local store before checking out.",
      );
      return;
    }

    const unavailable = cartItems.find(
      (item) => item.qty > item.stock || item.stock <= 0,
    );

    if (unavailable) {
      Alert.alert(
        "Stock Changed",
        `${unavailable.name} has only ${unavailable.stock} available. Please update your quantity.`,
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
    } catch (err: any) {
      Alert.alert(
        "Order Not Completed",
        err.message || "Could not place your order. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={submitting ? undefined : onClose}
    >
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          style={styles.keyboardWrap}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.sheet}>
            <View style={styles.handle} />

            {/* HEADER */}

            <View style={styles.header}>
              <View style={styles.flex}>
                <Text style={styles.eyebrow}>YOUR SELECTION</Text>
                <Text style={styles.title}>Shopping cart</Text>
                <Text style={styles.subtitle}>Delivery to {barangay}</Text>
              </View>

              <TouchableOpacity
                onPress={onClose}
                style={styles.closeButton}
                disabled={submitting}
              >
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* ITEM COUNT */}

            <View style={styles.itemsHeader}>
              <Text style={styles.sectionTitle}>Your items</Text>
              <Text style={styles.itemCount}>{totalItems} items</Text>
            </View>

            {/* ITEMS */}

            {loading ? (
              <ActivityIndicator
                color={COLORS.green}
                style={{ marginVertical: 30 }}
              />
            ) : (
              <FlatList
                data={cartItems}
                keyExtractor={(item) => item.id.toString()}
                style={styles.list}
                contentContainerStyle={styles.listContent}
                ListEmptyComponent={
                  <View style={styles.empty}>
                    <Text style={styles.emptyIcon}>🛒</Text>
                    <Text style={styles.emptyTitle}>Your cart is waiting</Text>
                    <Text style={styles.emptyText}>
                      Add some products from your favorite local stores.
                    </Text>
                  </View>
                }
                renderItem={({ item }) => {
                  const stockError = item.qty > item.stock;

                  return (
                    <View style={styles.itemCard}>
                      <View style={styles.itemContent}>
                        <View style={styles.itemIcon}>
                          <Text style={styles.itemIconText}>🛍️</Text>
                        </View>

                        <View style={styles.itemDetails}>
                          <Text style={styles.itemName}>{item.name}</Text>

                          <Text style={styles.itemUnit}>
                            ₱{item.price.toFixed(2)} / {item.unit}
                          </Text>

                          <Text style={styles.subtotal}>
                            ₱{item.subtotal.toFixed(2)}
                          </Text>

                          {stockError && (
                            <Text style={styles.stockError}>
                              Only {item.stock} available.
                            </Text>
                          )}
                        </View>
                      </View>

                      <View style={styles.itemActions}>
                        <View style={styles.quantityControl}>
                          <TouchableOpacity
                            style={styles.quantityButton}
                            onPress={() => onUpdateQty(item.id, -1)}
                          >
                            <Text style={styles.quantityButtonText}>−</Text>
                          </TouchableOpacity>

                          <Text style={styles.quantityValue}>{item.qty}</Text>

                          <TouchableOpacity
                            style={[styles.quantityButton, styles.plusButton]}
                            onPress={() => onUpdateQty(item.id, 1)}
                            disabled={item.qty >= item.stock}
                          >
                            <Text style={styles.quantityButtonText}>+</Text>
                          </TouchableOpacity>
                        </View>

                        <TouchableOpacity
                          style={styles.removeButton}
                          onPress={() => onRemoveItem(item.id)}
                        >
                          <Text style={styles.removeText}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                }}
              />
            )}

            {/* NOTES */}

            <View style={styles.notesSection}>
              <Text style={styles.sectionTitle}>Order instructions</Text>

              <Text style={styles.label}>For the seller</Text>
              <TextInput
                style={styles.noteInput}
                value={sellerNote}
                onChangeText={setSellerNote}
                placeholder="Any preparation or product requests?"
                placeholderTextColor={COLORS.textMuted}
                multiline
                maxLength={300}
                textAlignVertical="top"
              />

              <Text style={styles.label}>For the rider</Text>
              <TextInput
                style={styles.noteInput}
                value={riderNote}
                onChangeText={setRiderNote}
                placeholder="Street, house number, landmarks, or delivery instructions..."
                placeholderTextColor={COLORS.textMuted}
                multiline
                maxLength={300}
                textAlignVertical="top"
              />
            </View>

            {/* TOTAL AND CHECKOUT */}

            <View style={styles.checkoutSection}>
              <View style={styles.totalRow}>
                <View>
                  <Text style={styles.totalLabel}>Order total</Text>
                  <Text style={styles.totalSmall}>{totalItems} items</Text>
                </View>

                <Text style={styles.totalValue}>₱{totalPrice.toFixed(2)}</Text>
              </View>

              <TouchableOpacity
                style={[
                  styles.checkoutButton,
                  !canCheckout && styles.checkoutDisabled,
                ]}
                onPress={handleCheckout}
                disabled={!canCheckout}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.white} />
                ) : (
                  <Text style={styles.checkoutText}>Place Order →</Text>
                )}
              </TouchableOpacity>

              <Text style={styles.checkoutHint}>
                Your order will be sent to the selected store.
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
    backgroundColor: "rgba(10,25,16,0.55)",
    justifyContent: "flex-end",
  },
  keyboardWrap: {
    width: "100%",
  },
  sheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    paddingHorizontal: 17,
    paddingTop: 10,
    paddingBottom: 20,
    maxHeight: "94%",
  },
  flex: {
    flex: 1,
  },
  handle: {
    width: 43,
    height: 5,
    borderRadius: 5,
    alignSelf: "center",
    backgroundColor: "#CDD5CE",
    marginBottom: 15,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  eyebrow: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  title: {
    color: COLORS.primary,
    fontSize: 23,
    fontWeight: "900",
    marginTop: 3,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surfaceSoft,
  },
  closeText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
  },
  itemsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 13,
    paddingBottom: 8,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "900",
  },
  itemCount: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: "800",
  },
  list: {
    maxHeight: 200,
  },
  listContent: {
    gap: 8,
    paddingBottom: 6,
  },
  itemCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 9,
  },
  itemContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  itemIcon: {
    width: 42,
    height: 42,
    borderRadius: 11,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  itemIconText: {
    fontSize: 20,
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "900",
  },
  itemUnit: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 2,
  },
  subtotal: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "900",
    marginTop: 3,
  },
  stockError: {
    color: COLORS.danger,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 3,
  },
  itemActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  quantityControl: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  quantityButton: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  plusButton: {
    backgroundColor: COLORS.greenSoft,
  },
  quantityButtonText: {
    color: COLORS.primary,
    fontSize: 18,
    fontWeight: "900",
  },
  quantityValue: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "900",
    minWidth: 16,
    textAlign: "center",
  },
  removeButton: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  removeText: {
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.danger,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 22,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    fontSize: 33,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 8,
  },
  emptyText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 4,
  },
  notesSection: {
    paddingTop: 13,
    gap: 7,
  },
  label: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: "900",
    marginTop: 4,
  },
  noteInput: {
    minHeight: 43,
    maxHeight: 70,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 11,
    paddingVertical: 9,
    color: COLORS.text,
    fontSize: 11,
  },
  checkoutSection: {
    paddingTop: 14,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  totalLabel: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "900",
  },
  totalSmall: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 3,
  },
  totalValue: {
    color: COLORS.primary,
    fontSize: 23,
    fontWeight: "900",
  },
  checkoutButton: {
    minHeight: 50,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
  },
  checkoutDisabled: {
    backgroundColor: "#A9B4AB",
  },
  checkoutText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "900",
  },
  checkoutHint: {
    color: COLORS.textMuted,
    fontSize: 9,
    textAlign: "center",
    marginTop: 8,
  },
});
