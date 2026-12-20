import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { createSellerProduct } from "../services/sellerProducts";
import { CATEGORIES } from "../types";

type Props = {
  visible: boolean;
  storeId: string;
  onClose: () => void;
  onCreated: () => void;
};

const SELLER_CATEGORIES = CATEGORIES.filter((c) => c !== "All");

export function AddProductModal({
  visible,
  storeId,
  onClose,
  onCreated,
}: Props) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("Meat");
  const [unit, setUnit] = useState("500g");
  const [price, setPrice] = useState("");
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function pickPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "Permission needed",
        "Allow photo access to upload product photos.",
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      setImageUri(result.assets[0].uri);
    }
  }

  async function handleSave() {
    const parsedPrice = Number(price);
    if (
      !name.trim() ||
      !unit.trim() ||
      Number.isNaN(parsedPrice) ||
      parsedPrice <= 0
    ) {
      Alert.alert(
        "Missing info",
        "Enter a product name, unit, and valid price.",
      );
      return;
    }

    setSaving(true);
    try {
      await createSellerProduct({
        storeId,
        name,
        category,
        unit,
        estimatedPrice: parsedPrice,
        imageUri,
      });
      setName("");
      setPrice("");
      setImageUri(null);
      onCreated();
      onClose();
    } catch (err: any) {
      Alert.alert("Upload failed", err.message || "Could not save product.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Post Product to Store</Text>

        <TouchableOpacity style={styles.photoBox} onPress={pickPhoto}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.preview} />
          ) : (
            <Text style={styles.photoText}>Tap to pick product photo</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.label}>Product Name</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., Pork Liempo"
          value={name}
          onChangeText={setName}
        />

        <Text style={styles.label}>Category</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: 12 }}
        >
          {SELLER_CATEGORIES.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[styles.chip, category === cat && styles.chipActive]}
              onPress={() => setCategory(cat)}
            >
              <Text
                style={[
                  styles.chipText,
                  category === cat && styles.chipTextActive,
                ]}
              >
                {cat}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.label}>Unit (e.g., 500g, 1kg, bundle)</Text>
        <TextInput style={styles.input} value={unit} onChangeText={setUnit} />

        <Text style={styles.label}>Price (₱)</Text>
        <TextInput
          style={styles.input}
          placeholder="195"
          keyboardType="numeric"
          value={price}
          onChangeText={setPrice}
        />

        <TouchableOpacity
          style={styles.saveBtn}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveText}>Publish Item</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.cancelBtn}
          onPress={onClose}
          disabled={saving}
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, backgroundColor: "#f8fafc", flexGrow: 1 },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 16,
  },
  photoBox: {
    height: 180,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    overflow: "hidden",
  },
  preview: { width: "100%", height: "100%" },
  photoText: { color: "#475569", fontWeight: "600" },
  label: { fontSize: 13, fontWeight: "600", color: "#334155", marginBottom: 6 },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: "#e2e8f0",
    marginRight: 8,
  },
  chipActive: { backgroundColor: "#16a34a" },
  chipText: { color: "#334155", fontSize: 13 },
  chipTextActive: { color: "#fff", fontWeight: "600" },
  saveBtn: {
    backgroundColor: "#16a34a",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 6,
  },
  saveText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  cancelBtn: { paddingVertical: 12, alignItems: "center", marginTop: 8 },
  cancelText: { color: "#64748b", fontWeight: "600" },
});
