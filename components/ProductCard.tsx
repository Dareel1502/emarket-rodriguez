import React from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Product } from "../types";
import { COLORS, RADII, SHADOWS } from "./theme";

type ProductCardProps = {
  product: Product;
  quantityInCart: number;
  onAdd: (productId: number) => void;
  storeOpen?: boolean;
};

export function ProductCard({
  product,
  quantityInCart,
  onAdd,
  storeOpen = true,
}: ProductCardProps) {
  const availableStock = Math.max(0, Number(product.stock_qty) || 0);

  const available = product.in_stock && availableStock > 0;

  const maximumReached = quantityInCart >= availableStock;

  const canAdd = available && storeOpen && !maximumReached;

  return (
    <View style={styles.card}>
      <View style={styles.imageWrap}>
        {product.image_url ? (
          <Image
            source={{ uri: product.image_url }}
            style={styles.image}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.placeholder}>
            <Text style={styles.placeholderIcon}>🥬</Text>
            <Text style={styles.placeholderText}>No photo</Text>
          </View>
        )}

        <View
          style={[
            styles.stockBadge,
            available ? styles.stockAvailable : styles.stockUnavailable,
          ]}
        >
          <View
            style={[
              styles.stockDot,
              available ? styles.stockDotGreen : styles.stockDotRed,
            ]}
          />
          <Text style={styles.stockBadgeText}>
            {available ? "IN STOCK" : "SOLD OUT"}
          </Text>
        </View>
      </View>

      <View style={styles.body}>
        <Text style={styles.store} numberOfLines={1}>
          {product.stores?.name || "Local Market Stall"}
        </Text>

        <Text style={styles.name} numberOfLines={2}>
          {product.name}
        </Text>

        <View style={styles.priceRow}>
          <Text style={styles.price}>
            ₱{Number(product.estimated_price).toFixed(2)}
          </Text>
          <Text style={styles.unit}>/ {product.unit}</Text>
        </View>

        <Text style={styles.stockText}>
          {available ? `${availableStock} available` : "Currently unavailable"}
        </Text>

        <TouchableOpacity
          style={[styles.button, !canAdd && styles.buttonDisabled]}
          disabled={!canAdd}
          activeOpacity={0.8}
          onPress={() => onAdd(product.id)}
        >
          <Text style={styles.buttonText}>
            {!storeOpen
              ? "Store Closed"
              : !available
                ? "Out of Stock"
                : maximumReached
                  ? "Maximum Stock Reached"
                  : quantityInCart > 0
                    ? `+ Add More (${quantityInCart})`
                    : "+ Add to Cart"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },
  imageWrap: {
    width: 112,
    minHeight: 142,
    backgroundColor: COLORS.surfaceSoft,
    position: "relative",
  },
  image: {
    width: "100%",
    height: "100%",
    position: "absolute",
  },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 142,
  },
  placeholderIcon: {
    fontSize: 26,
  },
  placeholderText: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 5,
  },
  stockBadge: {
    position: "absolute",
    left: 5,
    right: 5,
    bottom: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 3,
    borderRadius: RADII.sm,
  },
  stockAvailable: {
    backgroundColor: "#E6F4E9",
  },
  stockUnavailable: {
    backgroundColor: COLORS.dangerSoft,
  },
  stockDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  stockDotGreen: {
    backgroundColor: COLORS.green,
  },
  stockDotRed: {
    backgroundColor: COLORS.danger,
  },
  stockBadgeText: {
    color: COLORS.text,
    fontSize: 8,
    fontWeight: "900",
  },
  body: {
    flex: 1,
    padding: 11,
    justifyContent: "space-between",
  },
  store: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "800",
  },
  name: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "900",
    marginTop: 4,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginTop: 5,
    flexWrap: "wrap",
  },
  price: {
    fontSize: 17,
    fontWeight: "900",
    color: COLORS.primary,
  },
  unit: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginLeft: 3,
  },
  stockText: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  button: {
    minHeight: 36,
    marginTop: 9,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 7,
  },
  buttonDisabled: {
    backgroundColor: "#A9B4AB",
  },
  buttonText: {
    fontSize: 10,
    fontWeight: "900",
    color: COLORS.white,
    textAlign: "center",
  },
});
