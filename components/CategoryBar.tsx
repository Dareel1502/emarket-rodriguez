import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { CATEGORIES } from "../types";
import { COLORS, RADII } from "./theme";

type CategoryBarProps = {
  selected: string;
  onSelect: (category: string) => void;
};

const CATEGORY_ICONS: Record<string, string> = {
  All: "✦",
  Meat: "🥩",
  Seafood: "🐟",
  Vegetables: "🥬",
  Spices: "🌶",
  "Dry Goods": "🌾",
};

export function CategoryBar({ selected, onSelect }: CategoryBarProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.headingRow}>
        <Text style={styles.heading}>Browse categories</Text>
        <Text style={styles.hint}>Swipe to explore</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.container}
      >
        {CATEGORIES.map((category) => {
          const active = selected === category;

          return (
            <TouchableOpacity
              key={category}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onSelect(category)}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${category} category`}
            >
              <Text style={styles.icon}>{CATEGORY_ICONS[category] || "•"}</Text>

              <Text style={[styles.text, active && styles.textActive]}>
                {category}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingTop: 13,
    backgroundColor: COLORS.background,
  },

  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 10,
  },

  heading: {
    fontSize: 15,
    fontWeight: "900",
    color: COLORS.text,
  },

  hint: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: "600",
  },

  container: {
    paddingHorizontal: 16,
    paddingBottom: 13,
    gap: 9,
  },

  chip: {
    minHeight: 45,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },

  chipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },

  icon: {
    fontSize: 15,
  },

  text: {
    color: COLORS.textSecondary,
    fontWeight: "800",
    fontSize: 13,
  },

  textActive: {
    color: COLORS.white,
  },
});
