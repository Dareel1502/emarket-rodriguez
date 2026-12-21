import React, { useState } from "react";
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
import * as ImagePicker from "expo-image-picker";
import { createSellerProduct } from "../services/sellerProducts";
import { CATEGORIES } from "../types";
import { COLORS, RADII } from "./theme";

type Props = {
  visible: boolean;
  storeId: string;
  onClose: () => void;
  onCreated: () => void;
};

const SELLER_CATEGORIES = CATEGORIES.filter((category) => category !== "All");

export function AddProductModal({
  visible,
  storeId,
  onClose,
  onCreated,
}: Props) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Meat");
  const [unit, setUnit] = useState("500g");
  const [price, setPrice] = useState("");
  const [stockQty, setStockQty] = useState("0");
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function resetForm() {
    setName("");
    setCategory("Meat");
    setUnit("500g");
    setPrice("");
    setStockQty("0");
    setImageUri(null);
  }

  async function pickPhoto() {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission Required",
          "Allow photo access to upload a product image.",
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
    } catch (err: any) {
      Alert.alert("Photo Error", err.message || "Could not access photos.");
    }
  }

  async function handleSave() {
    const parsedPrice = Number(price);
    const parsedStock = Number(stockQty);

    if (!name.trim() || !unit.trim()) {
      Alert.alert("Missing Information", "Enter a product name and unit.");
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      Alert.alert("Invalid Price", "Enter a valid price.");
      return;
    }

    if (
      !Number.isInteger(parsedStock) ||
      !Number.isFinite(parsedStock) ||
      parsedStock < 0
    ) {
      Alert.alert(
        "Invalid Stock",
        "Stock must be a whole number greater than or equal to zero.",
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
        stockQty: parsedStock,
        imageUri,
      });

      resetForm();
      onCreated();
      onClose();

      Alert.alert(
        "Product Published",
        "Your product has been added to your store.",
      );
    } catch (err: any) {
      Alert.alert(
        "Publishing Failed",
        err.message || "Could not publish product.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={saving ? undefined : onClose}
    >
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topRow}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={onClose}
              disabled={saving}
            >
              <Text style={styles.backText}>‹</Text>
            </TouchableOpacity>

            <View style={styles.topText}>
              <Text style={styles.eyebrow}>SELLER CENTER</Text>
              <Text style={styles.title}>Add new product</Text>
            </View>

            <View style={styles.stepBadge}>
              <Text style={styles.stepText}>NEW</Text>
            </View>
          </View>

          <Text style={styles.description}>
            List your product in the local marketplace. Add a clear photo,
            product details, pricing, and available stock.
          </Text>

          {/* PHOTO */}

          <Text style={styles.sectionTitle}>Product photo</Text>

          <TouchableOpacity
            style={styles.photoBox}
            onPress={pickPhoto}
            disabled={saving}
            activeOpacity={0.8}
          >
            {imageUri ? (
              <Image source={{ uri: imageUri }} style={styles.preview} />
            ) : (
              <>
                <View style={styles.photoIconCircle}>
                  <Text style={styles.photoIcon}>＋</Text>
                </View>
                <Text style={styles.photoText}>Upload a product photo</Text>
                <Text style={styles.photoHint}>Square images work best</Text>
              </>
            )}
          </TouchableOpacity>

          {/* DETAILS */}

          <Text style={styles.sectionTitle}>Product information</Text>

          <Text style={styles.label}>Product Name</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Fresh Pork Liempo"
            placeholderTextColor={COLORS.textMuted}
            value={name}
            onChangeText={setName}
            editable={!saving}
          />

          <Text style={styles.label}>Category</Text>

          <View style={styles.categoryGrid}>
            {SELLER_CATEGORIES.map((item) => (
              <TouchableOpacity
                key={item}
                style={[
                  styles.categoryChip,
                  category === item && styles.categoryChipActive,
                ]}
                onPress={() => setCategory(item)}
                disabled={saving}
              >
                <Text
                  style={[
                    styles.categoryText,
                    category === item && styles.categoryTextActive,
                  ]}
                >
                  {item}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Unit / Packaging</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 500g, 1kg, bundle, pc"
            placeholderTextColor={COLORS.textMuted}
            value={unit}
            onChangeText={setUnit}
            editable={!saving}
          />

          <Text style={styles.label}>Selling Price (₱)</Text>
          <TextInput
            style={styles.input}
            placeholder="195.00"
            placeholderTextColor={COLORS.textMuted}
            keyboardType="decimal-pad"
            value={price}
            onChangeText={setPrice}
            editable={!saving}
          />

          {/* INVENTORY */}

          <View style={styles.stockSection}>
            <Text style={styles.sectionTitle}>Starting inventory</Text>
            <Text style={styles.stockDescription}>
              Enter how many units are currently available for customers.
            </Text>

            <Text style={styles.label}>Available Quantity</Text>
            <TextInput
              style={styles.stockInput}
              placeholder="0"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="number-pad"
              value={stockQty}
              onChangeText={setStockQty}
              editable={!saving}
            />
          </View>

          {/* ACTIONS */}

          <TouchableOpacity
            style={[styles.publishButton, saving && styles.disabledButton]}
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.85}
          >
            {saving ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <Text style={styles.publishText}>Publish Product →</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.cancelButton}
            onPress={onClose}
            disabled={saving}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    padding: 20,
    paddingTop: 48,
    paddingBottom: 40,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  backText: {
    color: COLORS.primary,
    fontSize: 29,
    lineHeight: 32,
  },
  topText: {
    flex: 1,
  },
  eyebrow: {
    fontSize: 9,
    color: COLORS.green,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  title: {
    fontSize: 21,
    fontWeight: "900",
    color: COLORS.primary,
    marginTop: 3,
  },
  stepBadge: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADII.sm,
  },
  stepText: {
    color: COLORS.green,
    fontWeight: "900",
    fontSize: 9,
  },
  description: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 13,
    marginBottom: 23,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 11,
  },
  photoBox: {
    height: 190,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderStyle: "dashed",
    borderRadius: RADII.lg,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 23,
  },
  preview: {
    width: "100%",
    height: "100%",
  },
  photoIconCircle: {
    width: 49,
    height: 49,
    backgroundColor: COLORS.primaryLight,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 9,
  },
  photoIcon: {
    fontSize: 25,
    color: COLORS.green,
    fontWeight: "700",
  },
  photoText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "900",
  },
  photoHint: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 5,
  },
  label: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: "800",
    marginBottom: 6,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    paddingHorizontal: 13,
    color: COLORS.text,
    marginBottom: 17,
    fontSize: 13,
  },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18,
  },
  categoryChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  categoryChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  categoryText: {
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.textSecondary,
  },
  categoryTextActive: {
    color: COLORS.white,
  },
  stockSection: {
    padding: 14,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.primaryLight,
    marginTop: 2,
  },
  stockDescription: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: -6,
    marginBottom: 15,
  },
  stockInput: {
    height: 48,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: "#C9DFCE",
    borderRadius: RADII.md,
    paddingHorizontal: 13,
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "900",
  },
  publishButton: {
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    marginTop: 23,
  },
  disabledButton: {
    opacity: 0.6,
  },
  publishText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "900",
  },
  cancelButton: {
    alignItems: "center",
    paddingVertical: 14,
    marginTop: 4,
  },
  cancelText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "800",
  },
});
