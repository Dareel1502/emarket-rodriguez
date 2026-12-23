import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { BellIcon, CartIcon, ChatIcon } from "./Icons";
import { COLORS, RADII } from "./theme";

interface HeaderProps {
  cartCount: number;
  showCart: boolean;
  onPressCart: () => void;
  unreadNotifications?: number;
  unreadMessages?: number;
  onPressNotifications?: () => void;
  onPressMessages?: () => void;
}

function IconAction({
  icon,
  label,
  count,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  onPress?: () => void;
}) {
  if (!onPress) return null;

  return (
    <TouchableOpacity
      style={styles.iconAction}
      onPress={onPress}
      activeOpacity={0.72}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label}, ${count} unread` : label}
    >
      <View style={styles.iconWrap}>
        {icon}

        {count > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{count > 99 ? "99+" : count}</Text>
          </View>
        )}
      </View>

      <Text style={styles.iconLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

export function Header({
  cartCount,
  showCart,
  onPressCart,
  unreadNotifications = 0,
  unreadMessages = 0,
  onPressNotifications,
  onPressMessages,
}: HeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.brandArea}>
        <View style={styles.logoMark}>
          <Text style={styles.logoLetter}>e</Text>
        </View>

        <View style={styles.brandText}>
          <Text style={styles.brand}>eMarket</Text>
          <Text style={styles.subtitle}>RODRIGUEZ, RIZAL</Text>
        </View>
      </View>

      <View style={styles.actions}>
        <IconAction
          icon={<BellIcon size={21} color={COLORS.primary} />}
          label="Alerts"
          count={unreadNotifications}
          onPress={onPressNotifications}
        />

        <IconAction
          icon={<ChatIcon size={21} color={COLORS.primary} />}
          label="Messages"
          count={unreadMessages}
          onPress={onPressMessages}
        />

        {showCart && (
          <TouchableOpacity
            style={styles.cartButton}
            onPress={onPressCart}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel={`Shopping cart, ${cartCount} items`}
          >
            <CartIcon size={20} color={COLORS.white} />

            <Text style={styles.cartCount}>
              {cartCount > 99 ? "99+" : cartCount}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 76,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 15,
    paddingVertical: 10,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  brandArea: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    flexShrink: 1,
    minWidth: 0,
  },

  logoMark: {
    width: 43,
    height: 43,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  logoLetter: {
    color: COLORS.white,
    fontSize: 27,
    fontWeight: "900",
    fontStyle: "italic",
  },

  brandText: {
    justifyContent: "center",
  },

  brand: {
    fontSize: 20,
    fontWeight: "900",
    color: COLORS.primary,
    letterSpacing: -0.7,
  },

  subtitle: {
    fontSize: 10,
    color: COLORS.textSecondary,
    letterSpacing: 1,
    fontWeight: "800",
    marginTop: 3,
  },

  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginLeft: 7,
  },

  iconAction: {
    minWidth: 43,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 2,
  },

  iconWrap: {
    width: 34,
    height: 29,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },

  iconLabel: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: "700",
  },

  badge: {
    position: "absolute",
    top: -5,
    right: -7,
    minWidth: 18,
    height: 18,
    borderRadius: RADII.pill,
    paddingHorizontal: 4,
    backgroundColor: COLORS.danger,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: COLORS.surface,
  },

  badgeText: {
    color: COLORS.white,
    fontSize: 9,
    fontWeight: "900",
  },

  cartButton: {
    minWidth: 52,
    minHeight: 45,
    paddingHorizontal: 10,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },

  cartCount: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "900",
  },
});
