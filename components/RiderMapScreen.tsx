import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { WebView } from "react-native-webview";
import { supabase } from "../lib/supabase";
import {
  acceptOrder,
  dedupeOrders,
  fetchPendingOrders,
  markOrderDelivered,
  OrderRecord,
  updateOrderStatus,
} from "../services/orders";
import { COLORS, RADII, SHADOWS } from "./theme";

interface RiderMapScreenProps {
  riderId: string;
  onOpenChat: (orderId: string) => void;
}

const DEFAULT_RIDER = { lat: 14.7535, lng: 121.145 };
const DEFAULT_STORE = { lat: 14.7568, lng: 121.1486 };
const DEFAULT_BUYER = { lat: 14.7635, lng: 121.1562 };

function buildLeafletHtml(params: {
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  originLabel: string;
  destLabel: string;
  routeColor: string;
}) {
  const {
    originLat,
    originLng,
    destLat,
    destLng,
    originLabel,
    destLabel,
    routeColor,
  } = params;

  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const originPt = [${originLat}, ${originLng}];
    const destPt = [${destLat}, ${destLng}];

    const map = L.map('map').setView(originPt, 14);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    L.marker(originPt).addTo(map)
      .bindPopup(${JSON.stringify(originLabel)});

    L.marker(destPt).addTo(map)
      .bindPopup(${JSON.stringify(destLabel)});

    const fallbackLine = L.polyline([originPt, destPt], {
      color: '${routeColor}',
      weight: 4,
      dashArray: '6, 6'
    }).addTo(map);

    const url = \`https://router.project-osrm.org/route/v1/driving/\${originPt[1]},\${originPt[0]};\${destPt[1]},\${destPt[0]}?overview=full&geometries=geojson\`;

    fetch(url)
      .then(r => r.json())
      .then(data => {
        const coords = data?.routes?.[0]?.geometry?.coordinates;

        if (Array.isArray(coords) && coords.length > 0) {
          map.removeLayer(fallbackLine);

          const latLngs = coords.map(([lng, lat]) => [lat, lng]);

          const routeLine = L.polyline(latLngs, {
            color: '${routeColor}',
            weight: 5
          }).addTo(map);

          map.fitBounds(routeLine.getBounds(), {
            padding: [30, 30]
          });
        } else {
          map.fitBounds(fallbackLine.getBounds(), {
            padding: [30, 30]
          });
        }
      })
      .catch(() => {
        map.fitBounds(fallbackLine.getBounds(), {
          padding: [30, 30]
        });
      });
  </script>
</body>
</html>`;
}

export function RiderMapScreen({ riderId, onOpenChat }: RiderMapScreenProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // ======================================
  // LOAD DELIVERY QUEUE
  // ======================================

  const loadQueue = useCallback(async () => {
    setLoading(true);

    try {
      const list = dedupeOrders(await fetchPendingOrders());

      const mine = list.find(
        (order) =>
          order.rider_id === riderId &&
          (order.status === "accepted" || order.status === "on_the_way"),
      );

      setActiveOrder(mine ?? null);

      setOrders(dedupeOrders(list.filter((order) => order.id !== mine?.id)));
    } catch (err: any) {
      Alert.alert(
        "Delivery Queue Error",
        err.message || "Could not load deliveries.",
      );
    } finally {
      setLoading(false);
    }
  }, [riderId]);

  useEffect(() => {
    loadQueue();

    const channel = supabase
      .channel(`rider-queue-${riderId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
        },
        () => {
          loadQueue();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadQueue, riderId]);

  const isPickingUp = activeOrder?.status === "accepted";

  // ======================================
  // MAP ROUTE
  // ======================================

  const mapHtml = useMemo(() => {
    if (!activeOrder) return "";

    const storeLat = Number(activeOrder.store_lat) || DEFAULT_STORE.lat;

    const storeLng = Number(activeOrder.store_lng) || DEFAULT_STORE.lng;

    const buyerLat = Number(activeOrder.buyer_lat) || DEFAULT_BUYER.lat;

    const buyerLng = Number(activeOrder.buyer_lng) || DEFAULT_BUYER.lng;

    if (isPickingUp) {
      return buildLeafletHtml({
        originLat: DEFAULT_RIDER.lat,
        originLng: DEFAULT_RIDER.lng,
        destLat: storeLat,
        destLng: storeLng,
        originLabel: "Your Location",
        destLabel: `Pickup Store: ${activeOrder.store_name}`,
        routeColor: "#D99A43",
      });
    }

    return buildLeafletHtml({
      originLat: storeLat,
      originLng: storeLng,
      destLat: buyerLat,
      destLng: buyerLng,
      originLabel: `Picked up: ${activeOrder.store_name}`,
      destLabel: `Deliver to: ${activeOrder.barangay}`,
      routeColor: "#267447",
    });
  }, [activeOrder, isPickingUp]);

  // ======================================
  // ACCEPT ORDER
  // ======================================

  async function handleAccept(order: OrderRecord) {
    setBusyId(order.id);

    try {
      const updated = await acceptOrder(order.id, riderId);

      setActiveOrder(updated);

      setOrders((previous) =>
        dedupeOrders(previous.filter((item) => item.id !== order.id)),
      );
    } catch (err: any) {
      Alert.alert(
        "Could Not Accept",
        err.message || "Could not accept this delivery.",
      );
      await loadQueue();
    } finally {
      setBusyId(null);
    }
  }

  // ======================================
  // CONFIRM PICKUP
  // ======================================

  async function handlePickedUp() {
    if (!activeOrder) return;

    setBusyId(activeOrder.id);

    try {
      const updated = await updateOrderStatus(activeOrder.id, "on_the_way");

      setActiveOrder({
        ...activeOrder,
        ...updated,
        status: "on_the_way",
      });

      Alert.alert(
        "Pickup Confirmed",
        "The delivery route has changed to the customer location.",
      );
    } catch (err: any) {
      Alert.alert(
        "Pickup Error",
        err.message || "Could not update delivery status.",
      );
    } finally {
      setBusyId(null);
    }
  }

  // ======================================
  // COMPLETE DELIVERY
  // ======================================

  async function handleDelivered() {
    if (!activeOrder) return;

    Alert.alert(
      "Complete Delivery",
      "Have you successfully delivered this order to the customer?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm Delivered",
          onPress: async () => {
            setBusyId(activeOrder.id);

            try {
              await markOrderDelivered(activeOrder.id);

              setActiveOrder(null);

              Alert.alert(
                "Delivery Completed",
                "The order has been marked as delivered. The customer has received an update.",
              );

              await loadQueue();
            } catch (err: any) {
              Alert.alert(
                "Delivery Error",
                err.message || "Could not complete delivery.",
              );
            } finally {
              setBusyId(null);
            }
          },
        },
      ],
    );
  }

  // ======================================
  // LOADING
  // ======================================

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.green} />
        <Text style={styles.loadingText}>Loading your deliveries...</Text>
      </View>
    );
  }

  // ======================================
  // ACTIVE DELIVERY
  // ======================================

  if (activeOrder) {
    return (
      <View style={styles.activeContainer}>
        <View
          style={[
            styles.statusBanner,
            isPickingUp ? styles.pickupBanner : styles.deliveryBanner,
          ]}
        >
          <View style={styles.statusBannerIcon}>
            <Text style={styles.statusBannerEmoji}>
              {isPickingUp ? "📦" : "🛵"}
            </Text>
          </View>

          <View style={styles.statusBannerBody}>
            <Text style={styles.statusBannerEyebrow}>ACTIVE DELIVERY</Text>
            <Text style={styles.statusBannerTitle}>
              {isPickingUp ? "Heading to store" : "On the way to customer"}
            </Text>
            <Text style={styles.statusBannerSubtitle}>
              {isPickingUp
                ? "Collect the order from the seller."
                : "Deliver the order to the customer's address."}
            </Text>
          </View>
        </View>

        {/* MAP */}

        <View style={styles.mapCard}>
          <View style={styles.mapHeader}>
            <Text style={styles.mapTitle}>Delivery route</Text>
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>ROUTE</Text>
            </View>
          </View>

          <View style={styles.mapBox}>
            <WebView
              key={`${activeOrder.id}-${activeOrder.status}`}
              originWhitelist={["*"]}
              source={{ html: mapHtml }}
              javaScriptEnabled
              domStorageEnabled
              style={styles.webview}
            />
          </View>
        </View>

        {/* ORDER INFORMATION */}

        <View style={styles.deliveryCard}>
          <View style={styles.deliveryHeader}>
            <View style={styles.deliveryIcon}>
              <Text style={styles.deliveryIconText}>🏪</Text>
            </View>

            <View style={styles.deliveryDetails}>
              <Text style={styles.deliveryStore}>{activeOrder.store_name}</Text>
              <Text style={styles.deliveryDestination}>
                {isPickingUp
                  ? "Pickup location"
                  : `Deliver to ${activeOrder.barangay}`}
              </Text>
            </View>

            <Text style={styles.deliveryAmount}>
              ₱{Number(activeOrder.total_amount).toFixed(2)}
            </Text>
          </View>

          <View style={styles.routeSeparator} />

          {activeOrder.rider_note ? (
            <View style={styles.noteBox}>
              <Text style={styles.noteLabel}>CUSTOMER INSTRUCTIONS</Text>
              <Text style={styles.noteText}>{activeOrder.rider_note}</Text>
            </View>
          ) : null}

          {/* ACTIONS */}

          <TouchableOpacity
            style={styles.chatButton}
            onPress={() => onOpenChat(activeOrder.id)}
            activeOpacity={0.8}
          >
            <Text style={styles.chatButtonText}>Message Customer</Text>
          </TouchableOpacity>

          {isPickingUp ? (
            <TouchableOpacity
              style={styles.pickupButton}
              disabled={busyId === activeOrder.id}
              onPress={handlePickedUp}
            >
              <Text style={styles.actionButtonText}>
                {busyId === activeOrder.id
                  ? "Updating..."
                  : "Confirm Pickup  →"}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.deliveredButton}
              disabled={busyId === activeOrder.id}
              onPress={handleDelivered}
            >
              <Text style={styles.actionButtonText}>
                {busyId === activeOrder.id
                  ? "Saving..."
                  : "Complete Delivery  ✓"}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  // ======================================
  // DELIVERY QUEUE
  // ======================================

  const readyCount = orders.filter(
    (order) => order.status === "ready_for_pickup",
  ).length;

  return (
    <FlatList
      data={dedupeOrders(orders)}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.queueList}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <View style={styles.queueHeader}>
          <View style={styles.queueHero}>
            <Text style={styles.queueEyebrow}>RIDER CENTER</Text>
            <Text style={styles.queueTitle}>Available deliveries</Text>
            <Text style={styles.queueDescription}>
              Accept a ready order and start your next delivery.
            </Text>

            <View style={styles.queueStats}>
              <View style={styles.queueStat}>
                <Text style={styles.queueStatNumber}>{orders.length}</Text>
                <Text style={styles.queueStatLabel}>Total orders</Text>
              </View>

              <View style={styles.queueDivider} />

              <View style={styles.queueStat}>
                <Text style={styles.queueStatNumber}>{readyCount}</Text>
                <Text style={styles.queueStatLabel}>Ready to collect</Text>
              </View>
            </View>
          </View>

          <View style={styles.queueSectionHeader}>
            <Text style={styles.queueSectionTitle}>Delivery queue</Text>

            <TouchableOpacity style={styles.refreshButton} onPress={loadQueue}>
              <Text style={styles.refreshButtonText}>↻ Refresh</Text>
            </TouchableOpacity>
          </View>
        </View>
      }
      ListEmptyComponent={
        <View style={styles.emptyQueue}>
          <Text style={styles.emptyIcon}>🛵</Text>
          <Text style={styles.emptyTitle}>No deliveries yet</Text>
          <Text style={styles.emptyDescription}>
            New orders will appear here when sellers mark them ready for pickup.
          </Text>
        </View>
      }
      renderItem={({ item }) => {
        const isReady = item.status === "ready_for_pickup";
        const accepting = busyId === item.id;

        return (
          <View style={styles.queueCard}>
            <View style={styles.queueCardTop}>
              <View style={styles.orderIcon}>
                <Text style={styles.orderIconText}>📦</Text>
              </View>

              <View style={styles.orderMain}>
                <Text style={styles.queueStoreName}>{item.store_name}</Text>
                <Text style={styles.queueLocation}>
                  Delivery to {item.barangay}
                </Text>
              </View>

              <View
                style={[
                  styles.orderStatus,
                  isReady ? styles.orderReady : styles.orderPreparing,
                ]}
              >
                <Text style={styles.orderStatusText}>
                  {isReady ? "READY" : "PREPARING"}
                </Text>
              </View>
            </View>

            <View style={styles.queueCardDivider} />

            <View style={styles.amountRow}>
              <Text style={styles.amountLabel}>Order amount</Text>
              <Text style={styles.amountValue}>
                ₱{Number(item.total_amount).toFixed(2)}
              </Text>
            </View>

            {item.rider_note ? (
              <Text style={styles.queueNote} numberOfLines={2}>
                Delivery note: {item.rider_note}
              </Text>
            ) : null}

            <TouchableOpacity
              style={[styles.acceptButton, !isReady && styles.acceptDisabled]}
              disabled={!isReady || accepting}
              onPress={() => handleAccept(item)}
              activeOpacity={0.8}
            >
              <Text style={styles.acceptText}>
                {accepting
                  ? "Accepting..."
                  : isReady
                    ? "Accept Delivery  →"
                    : "Waiting for Seller"}
              </Text>
            </TouchableOpacity>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.background,
  },
  loadingText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 11,
  },
  queueList: {
    padding: 16,
    paddingBottom: 35,
  },
  queueHeader: {
    gap: 18,
  },
  queueHero: {
    padding: 20,
    borderRadius: RADII.xl,
    backgroundColor: COLORS.primary,
  },
  queueEyebrow: {
    fontSize: 9,
    letterSpacing: 1.5,
    fontWeight: "900",
    color: "#ACD2B5",
  },
  queueTitle: {
    color: COLORS.white,
    fontSize: 23,
    fontWeight: "900",
    marginTop: 8,
  },
  queueDescription: {
    color: "#D8E7DC",
    fontSize: 11,
    lineHeight: 17,
    marginTop: 6,
  },
  queueStats: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: RADII.md,
    padding: 13,
    marginTop: 19,
  },
  queueStat: {
    flex: 1,
  },
  queueStatNumber: {
    color: COLORS.white,
    fontSize: 22,
    fontWeight: "900",
  },
  queueStatLabel: {
    color: "#D8E7DC",
    fontSize: 9,
    marginTop: 3,
  },
  queueDivider: {
    width: 1,
    height: 32,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginHorizontal: 15,
  },
  queueSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  queueSectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "900",
  },
  refreshButton: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
  },
  refreshButtonText: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
  },
  queueCard: {
    backgroundColor: COLORS.surface,
    padding: 14,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 12,
    ...SHADOWS.card,
  },
  queueCardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  orderIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  orderIconText: {
    fontSize: 20,
  },
  orderMain: {
    flex: 1,
  },
  queueStoreName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "900",
  },
  queueLocation: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 4,
  },
  orderStatus: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  orderReady: {
    backgroundColor: COLORS.greenSoft,
  },
  orderPreparing: {
    backgroundColor: COLORS.accentSoft,
  },
  orderStatusText: {
    color: COLORS.text,
    fontSize: 8,
    fontWeight: "900",
  },
  queueCardDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 12,
  },
  amountRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  amountLabel: {
    color: COLORS.textSecondary,
    fontSize: 10,
  },
  amountValue: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "900",
  },
  queueNote: {
    color: COLORS.textSecondary,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 9,
  },
  acceptButton: {
    minHeight: 44,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 13,
  },
  acceptDisabled: {
    backgroundColor: "#A9B4AB",
  },
  acceptText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: "900",
  },
  emptyQueue: {
    alignItems: "center",
    padding: 30,
    backgroundColor: COLORS.surface,
    marginTop: 15,
    borderRadius: RADII.lg,
  },
  emptyIcon: {
    fontSize: 40,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
    marginTop: 10,
  },
  emptyDescription: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
    marginTop: 6,
  },
  activeContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
    padding: 12,
    gap: 10,
  },
  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    padding: 12,
    borderRadius: RADII.md,
  },
  pickupBanner: {
    backgroundColor: COLORS.accentSoft,
  },
  deliveryBanner: {
    backgroundColor: COLORS.greenSoft,
  },
  statusBannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  statusBannerEmoji: {
    fontSize: 21,
  },
  statusBannerBody: {
    flex: 1,
  },
  statusBannerEyebrow: {
    fontSize: 8,
    fontWeight: "900",
    color: COLORS.textSecondary,
    letterSpacing: 1,
  },
  statusBannerTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: COLORS.text,
    marginTop: 3,
  },
  statusBannerSubtitle: {
    fontSize: 9,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  mapCard: {
    flex: 1,
    minHeight: 250,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 9,
  },
  mapHeader: {
    height: 33,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 5,
  },
  mapTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "900",
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.green,
  },
  liveText: {
    color: COLORS.green,
    fontSize: 8,
    fontWeight: "900",
  },
  mapBox: {
    flex: 1,
    minHeight: 220,
    borderRadius: RADII.md,
    overflow: "hidden",
    backgroundColor: "#E5ECE7",
  },
  webview: {
    flex: 1,
  },
  deliveryCard: {
    backgroundColor: COLORS.surface,
    padding: 13,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  deliveryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  deliveryIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  deliveryIconText: {
    fontSize: 19,
  },
  deliveryDetails: {
    flex: 1,
  },
  deliveryStore: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "900",
  },
  deliveryDestination: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 3,
  },
  deliveryAmount: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "900",
  },
  routeSeparator: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 5,
  },
  noteBox: {
    backgroundColor: COLORS.accentSoft,
    padding: 9,
    borderRadius: RADII.sm,
  },
  noteLabel: {
    fontSize: 8,
    fontWeight: "900",
    color: "#98622A",
    letterSpacing: 1,
  },
  noteText: {
    color: COLORS.text,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
  chatButton: {
    height: 40,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.blueSoft,
    justifyContent: "center",
    alignItems: "center",
  },
  chatButtonText: {
    color: COLORS.blue,
    fontSize: 11,
    fontWeight: "900",
  },
  pickupButton: {
    height: 45,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.accent,
    justifyContent: "center",
    alignItems: "center",
  },
  deliveredButton: {
    height: 45,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  actionButtonText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "900",
  },
});
