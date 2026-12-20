import React, { useState } from "react";
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

interface CartModalProps {
  visible: boolean;
  totalItems: number;
  estimatedTotal: number;
  barangay: string;
  onClose: () => void;
  onConfirmBuy: (note: string) => Promise<void>;
}

export function CartModal({
  visible,
  totalItems,
  estimatedTotal,
  barangay,
  onClose,
  onConfirmBuy,
}: CartModalProps) {
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleBuy() {
    if (totalItems === 0) {
      Alert.alert("Empty Cart", "Add at least one item before buying.");
      return;
    }
    setSubmitting(true);
    try {
      await onConfirmBuy(note);
      setNote("");
      onClose();
    } catch (err: any) {
      Alert.alert("Order Failed", err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Checkout ({totalItems} items)</Text>
          <Text style={styles.meta}>Delivery Barangay: {barangay}</Text>
          <Text style={styles.total}>
            Estimated Total: ₱{estimatedTotal.toFixed(2)}
          </Text>

          <Text style={styles.label}>Note / Comment for Rider & Seller</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Blue gate near sari-sari store, call on arrival..."
            value={note}
            onChangeText={setNote}
            multiline
          />

          <TouchableOpacity
            style={styles.buyBtn}
            onPress={handleBuy}
            disabled={submitting}
          >
            <Text style={styles.buyBtnText}>
              {submitting ? "Placing Order..." : "Buy & Find Rider"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
            <Text style={styles.cancelText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.5)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#ffffff",
    padding: 20,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0f172a" },
  meta: { fontSize: 13, color: "#64748b" },
  total: { fontSize: 16, fontWeight: "700", color: "#16a34a" },
  label: { fontSize: 13, fontWeight: "700", color: "#334155", marginTop: 6 },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    padding: 12,
    minHeight: 72,
    textAlignVertical: "top",
    fontSize: 14,
  },
  buyBtn: {
    backgroundColor: "#16a34a",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 6,
  },
  buyBtnText: { color: "#ffffff", fontWeight: "800", fontSize: 15 },
  cancelBtn: { paddingVertical: 10, alignItems: "center" },
  cancelText: { color: "#64748b", fontWeight: "600" },
});
