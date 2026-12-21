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
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${count} unread`}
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
          icon={<BellIcon size={19} color={COLORS.primary} />}
          label="Alerts"
          count={unreadNotifications}
          onPress={onPressNotifications}
        />

        <IconAction
          icon={<ChatIcon size={19} color={COLORS.primary} />}
          label="Messages"
          count={unreadMessages}
          onPress={onPressMessages}
        />

        {showCart && (
          <TouchableOpacity
            style={styles.cartButton}
            onPress={onPressCart}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Shopping cart, ${cartCount} items`}
          >
            <CartIcon size={19} color={COLORS.white} />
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brandArea: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    flexShrink: 1,
  },
  logoMark: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  logoLetter: {
    color: COLORS.white,
    fontSize: 26,
    fontWeight: "900",
    fontStyle: "italic",
  },
  brandText: {
    justifyContent: "center",
  },
  brand: {
    fontSize: 19,
    fontWeight: "900",
    color: COLORS.primary,
    letterSpacing: -0.7,
  },
  subtitle: {
    fontSize: 8,
    color: COLORS.textSecondary,
    letterSpacing: 1.25,
    fontWeight: "800",
    marginTop: 2,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  iconAction: {
    minWidth: 36,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  iconWrap: {
    width: 31,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  iconLabel: {
    color: COLORS.textSecondary,
    fontSize: 9,
    fontWeight: "700",
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -8,
    minWidth: 17,
    height: 17,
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
    minWidth: 48,
    height: 42,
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
    fontSize: 12,
    fontWeight: "900",
  },
});
