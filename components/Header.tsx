import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface HeaderProps {
  cartCount: number;
  showCart: boolean;
  onPressCart?: () => void;
}

export function Header({ cartCount, showCart, onPressCart }: HeaderProps) {
  return (
    <View style={styles.header}>
      <View>
        <Text style={styles.title}>eMarket</Text>
        <Text style={styles.subtitle}>Barangay Suki & Fresh Goods</Text>
      </View>

      {showCart && (
        <TouchableOpacity style={styles.cartBtn} onPress={onPressCart}>
          <Text style={styles.cartText}>Cart ({cartCount})</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  title: { fontSize: 22, fontWeight: "800", color: "#0f172a" },
  subtitle: { fontSize: 12, color: "#64748b" },
  cartBtn: {
    backgroundColor: "#16a34a",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  cartText: { color: "#ffffff", fontWeight: "700", fontSize: 13 },
});
