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

  function handleClose() {
    if (saving) return;
    onClose();
  }

  async function pickPhoto() {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Photo permission needed",
          "Allow photo access in order to add a product image.",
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
    } catch (error: any) {
      Alert.alert(
        "Photo error",
        error?.message || "Could not open your photo library.",
      );
    }
  }

  async function handleSave() {
    const cleanName = name.trim();
    const cleanUnit = unit.trim();
    const parsedPrice = Number(price);
    const parsedStock = Number(stockQty);

    if (!cleanName || !cleanUnit) {
      Alert.alert(
        "Missing product details",
        "Enter a product name and its selling unit or package size.",
      );
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      Alert.alert("Invalid selling price", "Enter a price greater than ₱0.00.");
      return;
    }

    if (
      !Number.isFinite(parsedStock) ||
      !Number.isInteger(parsedStock) ||
      parsedStock < 0
    ) {
      Alert.alert(
        "Invalid stock quantity",
        "Stock must be a whole number greater than or equal to zero.",
      );
      return;
    }

    if (!category || !SELLER_CATEGORIES.includes(category as any)) {
      Alert.alert("Choose a category", "Select a product category.");
      return;
    }

    setSaving(true);

    try {
      await createSellerProduct({
        storeId,
        name: cleanName,
        category,
        unit: cleanUnit,
        estimatedPrice: parsedPrice,
        stockQty: parsedStock,
        imageUri,
      });

      resetForm();
      onCreated();
      onClose();

      Alert.alert(
        "Product published",
        "Your product has been added to your store.",
      );
    } catch (error: any) {
      Alert.alert(
        "Could not publish product",
        error?.message || "Please check your connection and try again.",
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
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={handleClose}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Close add product form"
          >
            <Text style={styles.backText}>‹</Text>
          </TouchableOpacity>

          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>SELLER CENTER</Text>
            <Text style={styles.title}>Add new product</Text>
          </View>

          <View style={styles.newBadge}>
            <Text style={styles.newBadgeText}>NEW</Text>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.description}>
            Add a clear product photo, complete the details, and set the
            quantity available for your customers.
          </Text>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Product photo</Text>
            <Text style={styles.optionalLabel}>Optional</Text>
          </View>

          <TouchableOpacity
            style={styles.photoBox}
            onPress={pickPhoto}
            disabled={saving}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Choose product photo"
          >
            {imageUri ? (
              <>
                <Image
                  source={{ uri: imageUri }}
                  style={styles.preview}
                  resizeMode="cover"
                />

                <View style={styles.photoOverlay}>
                  <Text style={styles.photoOverlayText}>Change photo</Text>
                </View>
              </>
            ) : (
              <>
                <View style={styles.photoIconCircle}>
                  <Text style={styles.photoIcon}>＋</Text>
                </View>

                <Text style={styles.photoText}>Upload a product photo</Text>

                <Text style={styles.photoHint}>
                  A square, well-lit image works best.
                </Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.formSection}>
            <Text style={styles.sectionTitle}>Product information</Text>

            <Text style={styles.label}>Product name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Fresh pork liempo"
              placeholderTextColor={COLORS.textMuted}
              value={name}
              onChangeText={setName}
              editable={!saving}
              returnKeyType="next"
              autoCapitalize="words"
            />

            <Text style={styles.label}>Category</Text>

            <View style={styles.categoryGrid}>
              {SELLER_CATEGORIES.map((item) => {
                const active = category === item;

                return (
                  <TouchableOpacity
                    key={item}
                    style={[
                      styles.categoryChip,
                      active && styles.categoryChipActive,
                    ]}
                    onPress={() => setCategory(item)}
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.categoryText,
                        active && styles.categoryTextActive,
                      ]}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Unit or packaging</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 500g, 1kg, bundle, pc"
              placeholderTextColor={COLORS.textMuted}
              value={unit}
              onChangeText={setUnit}
              editable={!saving}
              returnKeyType="next"
              autoCapitalize="none"
            />

            <Text style={styles.label}>Selling price (₱)</Text>
            <TextInput
              style={styles.input}
              placeholder="195.00"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="decimal-pad"
              value={price}
              onChangeText={setPrice}
              editable={!saving}
            />

            <Text style={styles.helperText}>
              Set the price for one complete unit or package. Customers will see
              this exact price in the marketplace.
            </Text>
          </View>

          <View style={styles.stockSection}>
            <View style={styles.stockHeader}>
              <View style={styles.stockIcon}>
                <Text style={styles.stockIconText}>▦</Text>
              </View>

              <View style={styles.stockHeaderCopy}>
                <Text style={styles.stockTitle}>Starting inventory</Text>
                <Text style={styles.stockDescription}>
                  How many units can customers order right now?
                </Text>
              </View>
            </View>

            <Text style={styles.label}>Available quantity</Text>

            <TextInput
              style={styles.stockInput}
              placeholder="0"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="number-pad"
              value={stockQty}
              onChangeText={setStockQty}
              editable={!saving}
            />

            <Text style={styles.stockHelper}>
              Enter 0 when the product is listed but not currently available.
            </Text>
          </View>

          <View style={styles.actionSection}>
            <TouchableOpacity
              style={[styles.publishButton, saving && styles.disabledButton]}
              onPress={handleSave}
              disabled={saving}
              activeOpacity={0.86}
            >
              {saving ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.publishText}>Publish product</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelButton}
              onPress={handleClose}
              disabled={saving}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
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

  header: {
    minHeight: 75,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 17,
    paddingTop: 7,
    paddingBottom: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 11,
  },

  backButton: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },

  backText: {
    color: COLORS.primary,
    fontSize: 31,
    lineHeight: 34,
  },

  headerCopy: {
    flex: 1,
  },

  eyebrow: {
    fontSize: 10,
    color: COLORS.green,
    fontWeight: "900",
    letterSpacing: 1.3,
  },

  title: {
    fontSize: 20,
    fontWeight: "900",
    color: COLORS.primary,
    marginTop: 3,
  },

  newBadge: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADII.sm,
  },

  newBadgeText: {
    color: COLORS.green,
    fontWeight: "900",
    fontSize: 10,
  },

  container: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 38,
  },

  description: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 22,
  },

  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 11,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "900",
  },

  optionalLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "700",
  },

  photoBox: {
    height: 205,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderStyle: "dashed",
    borderRadius: RADII.lg,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 24,
  },

  preview: {
    width: "100%",
    height: "100%",
  },

  photoOverlay: {
    position: "absolute",
    bottom: 10,
    alignSelf: "center",
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: "rgba(11,45,32,0.88)",
  },

  photoOverlayText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "900",
  },

  photoIconCircle: {
    width: 54,
    height: 54,
    backgroundColor: COLORS.primaryLight,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },

  photoIcon: {
    fontSize: 28,
    color: COLORS.green,
    fontWeight: "700",
  },

  photoText: {
    color: COLORS.primary,
    fontSize: 15,
    fontWeight: "900",
  },

  photoHint: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 6,
  },

  formSection: {
    padding: 15,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  label: {
    fontSize: 13,
    color: COLORS.text,
    fontWeight: "800",
    marginBottom: 7,
    marginTop: 15,
  },

  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.background,
    borderRadius: RADII.md,
    paddingHorizontal: 13,
    color: COLORS.text,
    fontSize: 14,
  },

  helperText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },

  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  categoryChip: {
    minHeight: 42,
    paddingHorizontal: 13,
    justifyContent: "center",
    borderRadius: RADII.pill,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  categoryChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },

  categoryText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.textSecondary,
  },

  categoryTextActive: {
    color: COLORS.white,
  },

  stockSection: {
    padding: 16,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: "#D6E9D9",
    marginTop: 15,
  },

  stockHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  stockIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#D7EBDD",
    alignItems: "center",
    justifyContent: "center",
  },

  stockIconText: {
    color: COLORS.primary,
    fontSize: 22,
    fontWeight: "900",
  },

  stockHeaderCopy: {
    flex: 1,
  },

  stockTitle: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "900",
  },

  stockDescription: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },

  stockInput: {
    minHeight: 50,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: "#C9DFCE",
    borderRadius: RADII.md,
    paddingHorizontal: 13,
    color: COLORS.primary,
    fontSize: 18,
    fontWeight: "900",
  },

  stockHelper: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 8,
  },

  actionSection: {
    marginTop: 22,
  },

  publishButton: {
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
  },

  disabledButton: {
    opacity: 0.6,
  },

  publishText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "900",
  },

  cancelButton: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 5,
  },

  cancelText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: "800",
  },
});
