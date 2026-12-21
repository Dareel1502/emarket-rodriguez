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
      <Text style={styles.heading}>Browse categories</Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.container}
      >
        {CATEGORIES.map((category) => {
          const active = selected === category;

          return (
            <TouchableOpacity
              key={category}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onSelect(category)}
              activeOpacity={0.75}
            >
              <Text style={styles.icon}>{CATEGORY_ICONS[category]}</Text>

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
    paddingTop: 12,
    backgroundColor: COLORS.background,
  },
  heading: {
    paddingHorizontal: 16,
    marginBottom: 9,
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.text,
  },
  container: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  chip: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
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
    fontSize: 13,
  },
  text: {
    color: COLORS.textSecondary,
    fontWeight: "700",
    fontSize: 12,
  },
  textActive: {
    color: COLORS.white,
  },
});
