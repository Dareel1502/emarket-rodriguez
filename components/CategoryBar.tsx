import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { CATEGORIES } from "../types";

type CategoryBarProps = {
  selected: string;
  onSelect: (category: string) => void;
};

export function CategoryBar({ selected, onSelect }: CategoryBarProps) {
  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.container}
      >
        {CATEGORIES.map((cat) => {
          const active = selected === cat;
          return (
            <TouchableOpacity
              key={cat}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onSelect(cat)}
            >
              <Text style={[styles.text, active && styles.textActive]}>
                {cat}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingVertical: 12 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#e2e8f0",
    marginRight: 8,
  },
  chipActive: { backgroundColor: "#16a34a" },
  text: { color: "#334155", fontWeight: "500", fontSize: 13 },
  textActive: { color: "#ffffff" },
});
