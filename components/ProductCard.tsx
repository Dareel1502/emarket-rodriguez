import React from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Product } from "../types";

type ProductCardProps = {
  product: Product;
  quantityInCart: number;
  onAdd: (productId: number) => void;
};

export function ProductCard({
  product,
  quantityInCart,
  onAdd,
}: ProductCardProps) {
  return (
    <View style={styles.card}>
      {product.image_url ? (
        <Image source={{ uri: product.image_url }} style={styles.image} />
      ) : (
        <View style={[styles.image, styles.placeholder]}>
          <Text style={styles.placeholderText}>No photo</Text>
        </View>
      )}

      <View style={styles.body}>
        <Text style={styles.store}>
          {product.stores?.name || "Local Market Stall"}
        </Text>
        <Text style={styles.name}>{product.name}</Text>
        <Text style={styles.price}>
          ₱{Number(product.estimated_price).toFixed(2)} / {product.unit}
        </Text>

        <TouchableOpacity style={styles.btn} onPress={() => onAdd(product.id)}>
          <Text style={styles.btnText}>
            {quantityInCart > 0
              ? `Add more (${quantityInCart})`
              : "Add to Cart"}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  image: { width: 90, height: 90, borderRadius: 8 },
  placeholder: {
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderText: { fontSize: 11, color: "#94a3b8" },
  body: { flex: 1, marginLeft: 12, justifyContent: "space-between" },
  store: { fontSize: 11, color: "#16a34a", fontWeight: "600" },
  name: { fontSize: 16, fontWeight: "600", color: "#0f172a", marginTop: 2 },
  price: { fontSize: 14, fontWeight: "700", color: "#334155", marginTop: 4 },
  btn: {
    marginTop: 8,
    backgroundColor: "#16a34a",
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: "center",
  },
  btnText: { color: "#ffffff", fontWeight: "600", fontSize: 13 },
});
