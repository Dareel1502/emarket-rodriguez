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
  const price = Math.max(0, Number(product.estimated_price) || 0);

  const available = product.in_stock && availableStock > 0;
  const maximumReached = quantityInCart >= availableStock;
  const canAdd = available && storeOpen && !maximumReached;

  let buttonLabel = "+ Add to cart";

  if (!storeOpen) {
    buttonLabel = "Store closed";
  } else if (!available) {
    buttonLabel = "Out of stock";
  } else if (maximumReached) {
    buttonLabel = "Maximum stock reached";
  } else if (quantityInCart > 0) {
    buttonLabel = `+ Add more · ${quantityInCart} in cart`;
  }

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
            <Text style={styles.placeholderText}>No product photo</Text>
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
        <View style={styles.productInformation}>
          <Text style={styles.store} numberOfLines={1}>
            {product.stores?.name || "Local Market Stall"}
          </Text>

          <Text style={styles.name} numberOfLines={2}>
            {product.name}
          </Text>

          <View style={styles.priceRow}>
            <Text style={styles.price}>₱{price.toFixed(2)}</Text>
            <Text style={styles.unit}>/ {product.unit}</Text>
          </View>

          <Text
            style={[
              styles.stockText,
              !available && styles.stockTextUnavailable,
            ]}
          >
            {available
              ? `${availableStock} ${availableStock === 1 ? "unit" : "units"} available`
              : "Currently unavailable"}
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.button, !canAdd && styles.buttonDisabled]}
          disabled={!canAdd}
          activeOpacity={0.82}
          onPress={() => onAdd(product.id)}
          accessibilityRole="button"
          accessibilityLabel={`${buttonLabel}, ${product.name}`}
          accessibilityState={{ disabled: !canAdd }}
        >
          <Text style={styles.buttonText}>{buttonLabel}</Text>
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
    width: 118,
    minHeight: 158,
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
    minHeight: 158,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },

  placeholderIcon: {
    fontSize: 31,
  },

  placeholderText: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 6,
    textAlign: "center",
  },

  stockBadge: {
    position: "absolute",
    left: 6,
    right: 6,
    bottom: 7,
    minHeight: 26,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderRadius: RADII.sm,
  },

  stockAvailable: {
    backgroundColor: "#E6F4E9",
  },

  stockUnavailable: {
    backgroundColor: COLORS.dangerSoft,
  },

  stockDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  stockDotGreen: {
    backgroundColor: COLORS.green,
  },

  stockDotRed: {
    backgroundColor: COLORS.danger,
  },

  stockBadgeText: {
    color: COLORS.text,
    fontSize: 10,
    fontWeight: "900",
  },

  body: {
    flex: 1,
    minWidth: 0,
    padding: 12,
    justifyContent: "space-between",
  },

  productInformation: {
    flex: 1,
  },

  store: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: "800",
  },

  name: {
    color: COLORS.text,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
    marginTop: 5,
  },

  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    marginTop: 7,
  },

  price: {
    fontSize: 19,
    fontWeight: "900",
    color: COLORS.primary,
  },

  unit: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginLeft: 4,
  },

  stockText: {
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.green,
    fontWeight: "700",
    marginTop: 5,
  },

  stockTextUnavailable: {
    color: COLORS.danger,
  },

  button: {
    minHeight: 44,
    marginTop: 11,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 9,
  },

  buttonDisabled: {
    backgroundColor: "#A9B4AB",
  },

  buttonText: {
    fontSize: 12,
    fontWeight: "900",
    color: COLORS.white,
    textAlign: "center",
  },
});
