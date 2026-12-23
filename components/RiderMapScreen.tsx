import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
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
      overflow: hidden;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const originPt = [${originLat}, ${originLng}];
    const destPt = [${destLat}, ${destLng}];

    const map = L.map('map', {
      zoomControl: true,
      scrollWheelZoom: false
    }).setView(originPt, 14);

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
      dashArray: '7, 7'
    }).addTo(map);

    const url = \`https://router.project-osrm.org/route/v1/driving/\${originPt[1]},\${originPt[0]};\${destPt[1]},\${destPt[0]}?overview=full&geometries=geojson\`;

    fetch(url)
      .then(response => {
        if (!response.ok) throw new Error('Route service unavailable');
        return response.json();
      })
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
            padding: [35, 35]
          });
        } else {
          map.fitBounds(fallbackLine.getBounds(), {
            padding: [35, 35]
          });
        }
      })
      .catch(() => {
        map.fitBounds(fallbackLine.getBounds(), {
          padding: [35, 35]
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
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadQueue = useCallback(
    async (showLoader = true) => {
      if (showLoader) setLoading(true);
      else setRefreshing(true);

      try {
        const list = dedupeOrders(await fetchPendingOrders());

        const mine = list.find(
          (order) =>
            order.rider_id === riderId &&
            (order.status === "accepted" || order.status === "on_the_way"),
        );

        const queue = list.filter(
          (order) =>
            order.id !== mine?.id &&
            !order.rider_id &&
            ["pending", "preparing", "ready_for_pickup"].includes(order.status),
        );

        setActiveOrder(mine ?? null);
        setOrders(queue);
      } catch (error: any) {
        Alert.alert(
          "Delivery queue error",
          error?.message || "Could not load deliveries.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [riderId],
  );

  useEffect(() => {
    void loadQueue();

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
          void loadQueue(false);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadQueue, riderId]);

  const isPickingUp = activeOrder?.status === "accepted";

  const hasStoreCoordinates = Boolean(
    activeOrder?.store_lat && activeOrder?.store_lng,
  );

  const hasBuyerCoordinates = Boolean(
    activeOrder?.buyer_lat && activeOrder?.buyer_lng,
  );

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
        originLabel: "Estimated rider start",
        destLabel: `Pickup store: ${activeOrder.store_name}`,
        routeColor: COLORS.accent,
      });
    }

    return buildLeafletHtml({
      originLat: storeLat,
      originLng: storeLng,
      destLat: buyerLat,
      destLng: buyerLng,
      originLabel: `Pickup: ${activeOrder.store_name}`,
      destLabel: `Deliver to: ${activeOrder.barangay}`,
      routeColor: COLORS.green,
    });
  }, [activeOrder, isPickingUp]);

  async function handleAccept(order: OrderRecord) {
    if (busyId) return;

    if (order.status !== "ready_for_pickup" || order.rider_id) {
      Alert.alert(
        "Order no longer available",
        "This delivery may already have been accepted. Refresh the queue to see the latest orders.",
      );
      await loadQueue(false);
      return;
    }

    setBusyId(order.id);

    try {
      const updated = await acceptOrder(order.id, riderId);

      setActiveOrder(updated);
      setOrders((previous) => previous.filter((item) => item.id !== order.id));
    } catch (error: any) {
      Alert.alert(
        "Could not accept delivery",
        error?.message || "This delivery may already have been accepted.",
      );
      await loadQueue(false);
    } finally {
      setBusyId(null);
    }
  }

  async function handlePickedUp() {
    if (!activeOrder || busyId) return;

    setBusyId(activeOrder.id);

    try {
      const updated = await updateOrderStatus(activeOrder.id, "on_the_way");

      setActiveOrder({
        ...activeOrder,
        ...updated,
        status: "on_the_way",
      });
    } catch (error: any) {
      Alert.alert(
        "Pickup update failed",
        error?.message || "Could not update delivery status.",
      );
    } finally {
      setBusyId(null);
    }
  }

  function handleDelivered() {
    if (!activeOrder || busyId) return;

    Alert.alert(
      "Complete delivery?",
      "Confirm only after the order has been successfully handed to the customer.",
      [
        {
          text: "Not yet",
          style: "cancel",
        },
        {
          text: "Confirm delivered",
          onPress: async () => {
            const orderId = activeOrder.id;
            setBusyId(orderId);

            try {
              await markOrderDelivered(orderId);

              setActiveOrder(null);

              Alert.alert(
                "Delivery completed",
                "The order has been marked as delivered.",
              );

              await loadQueue(false);
            } catch (error: any) {
              Alert.alert(
                "Delivery update failed",
                error?.message || "Could not complete delivery.",
              );
            } finally {
              setBusyId(null);
            }
          },
        },
      ],
    );
  }

  const readyCount = orders.filter(
    (order) => order.status === "ready_for_pickup",
  ).length;

  const preparingCount = orders.filter(
    (order) => order.status === "pending" || order.status === "preparing",
  ).length;

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.green} />
        <Text style={styles.loadingTitle}>Loading deliveries</Text>
        <Text style={styles.loadingText}>Checking for available orders...</Text>
      </View>
    );
  }

  if (activeOrder) {
    const isBusy = busyId === activeOrder.id;

    return (
      <ScrollView
        style={styles.activeScreen}
        contentContainerStyle={styles.activeContent}
        showsVerticalScrollIndicator={false}
      >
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
              {isPickingUp ? "Head to the store" : "Deliver to the customer"}
            </Text>

            <Text style={styles.statusBannerSubtitle}>
              {isPickingUp
                ? "Collect and verify the order before confirming pickup."
                : "Follow the delivery instructions and confirm once the order is handed over."}
            </Text>
          </View>
        </View>

        <View style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <Text style={styles.progressTitle}>Delivery progress</Text>
            <Text style={styles.progressStage}>
              {isPickingUp ? "STEP 1 OF 2" : "STEP 2 OF 2"}
            </Text>
          </View>

          <View style={styles.progressTrack}>
            <View style={styles.progressTrackLine} />

            <View style={styles.progressStep}>
              <View style={[styles.progressDot, styles.progressDotDone]}>
                <Text style={styles.progressCheck}>✓</Text>
              </View>
              <Text style={styles.progressLabel}>Accepted</Text>
            </View>

            <View style={styles.progressStep}>
              <View
                style={[
                  styles.progressDot,
                  !isPickingUp && styles.progressDotDone,
                  isPickingUp && styles.progressDotActive,
                ]}
              >
                {!isPickingUp && <Text style={styles.progressCheck}>✓</Text>}
              </View>

              <Text style={styles.progressLabel}>Pickup</Text>
            </View>

            <View style={styles.progressStep}>
              <View
                style={[
                  styles.progressDot,
                  !isPickingUp && styles.progressDotActive,
                ]}
              />
              <Text style={styles.progressLabel}>Customer</Text>
            </View>
          </View>
        </View>

        <View style={styles.mapCard}>
          <View style={styles.mapHeader}>
            <View>
              <Text style={styles.mapTitle}>Delivery route</Text>
              <Text style={styles.mapSubtitle}>
                {isPickingUp
                  ? "Your route to the pickup store"
                  : "Your route to the customer"}
              </Text>
            </View>

            <View style={styles.routeBadge}>
              <View style={styles.routeBadgeDot} />
              <Text style={styles.routeBadgeText}>ROUTE PREVIEW</Text>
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

          {(!hasStoreCoordinates || !hasBuyerCoordinates) && (
            <Text style={styles.mapDisclaimer}>
              Some route points are using approximate default coordinates
              because complete order coordinates are unavailable.
            </Text>
          )}

          <Text style={styles.mapAttribution}>
            Map data © OpenStreetMap · Route preview by OSRM
          </Text>
        </View>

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

          <View style={styles.informationRow}>
            <Text style={styles.informationLabel}>Order status</Text>
            <Text style={styles.informationValue}>
              {isPickingUp ? "Accepted · Pickup pending" : "On the way"}
            </Text>
          </View>

          {activeOrder.rider_note ? (
            <View style={styles.noteBox}>
              <Text style={styles.noteLabel}>
                CUSTOMER DELIVERY INSTRUCTIONS
              </Text>

              <Text style={styles.noteText}>{activeOrder.rider_note}</Text>
            </View>
          ) : (
            <View style={styles.noteEmpty}>
              <Text style={styles.noteEmptyText}>
                No additional delivery instructions were provided.
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={styles.chatButton}
            onPress={() => onOpenChat(activeOrder.id)}
            activeOpacity={0.82}
          >
            <Text style={styles.chatButtonIcon}>✉</Text>
            <Text style={styles.chatButtonText}>Message customer</Text>
          </TouchableOpacity>

          {isPickingUp ? (
            <TouchableOpacity
              style={styles.pickupButton}
              disabled={isBusy}
              onPress={handlePickedUp}
              activeOpacity={0.85}
            >
              {isBusy ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.actionButtonText}>Confirm pickup</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.deliveredButton}
              disabled={isBusy}
              onPress={handleDelivered}
              activeOpacity={0.85}
            >
              {isBusy ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.actionButtonText}>Complete delivery</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    );
  }

  return (
    <FlatList
      data={orders}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.queueList}
      showsVerticalScrollIndicator={false}
      refreshing={refreshing}
      onRefresh={() => loadQueue(false)}
      ListHeaderComponent={
        <View style={styles.queueHeader}>
          <View style={styles.queueHero}>
            <Text style={styles.queueEyebrow}>RIDER CENTER</Text>

            <Text style={styles.queueTitle}>Available deliveries</Text>

            <Text style={styles.queueDescription}>
              Review pickup details and accept an order when it is ready.
            </Text>

            <View style={styles.queueStats}>
              <View style={styles.queueStat}>
                <Text style={styles.queueStatNumber}>{orders.length}</Text>
                <Text style={styles.queueStatLabel}>Available orders</Text>
              </View>

              <View style={styles.queueDivider} />

              <View style={styles.queueStat}>
                <Text style={styles.queueStatNumber}>{readyCount}</Text>
                <Text style={styles.queueStatLabel}>Ready to collect</Text>
              </View>
            </View>
          </View>

          <View style={styles.queueSectionHeader}>
            <View style={styles.queueHeadingCopy}>
              <Text style={styles.queueSectionTitle}>Delivery queue</Text>

              <Text style={styles.queueSectionSubtitle}>
                {preparingCount} waiting · {readyCount} ready
              </Text>
            </View>

            <TouchableOpacity
              style={styles.refreshButton}
              onPress={() => loadQueue(false)}
              disabled={refreshing}
            >
              {refreshing ? (
                <ActivityIndicator size="small" color={COLORS.green} />
              ) : (
                <Text style={styles.refreshButtonText}>↻ Refresh</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.queueHint}>
            <Text style={styles.queueHintIcon}>ⓘ</Text>
            <Text style={styles.queueHintText}>
              You can accept an order only after the seller marks it ready for
              pickup.
            </Text>
          </View>
        </View>
      }
      ListEmptyComponent={
        <View style={styles.emptyQueue}>
          <View style={styles.emptyQueueIcon}>
            <Text style={styles.emptyIcon}>🛵</Text>
          </View>

          <Text style={styles.emptyTitle}>No deliveries available</Text>

          <Text style={styles.emptyDescription}>
            New orders will appear here when sellers prepare them for pickup.
            Pull down to refresh the queue.
          </Text>

          <TouchableOpacity
            style={styles.emptyRefreshButton}
            onPress={() => loadQueue(false)}
            disabled={refreshing}
          >
            <Text style={styles.emptyRefreshText}>Refresh delivery queue</Text>
          </TouchableOpacity>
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
                <Text
                  style={[
                    styles.orderStatusText,
                    isReady && styles.orderReadyText,
                  ]}
                >
                  {isReady ? "READY" : "WAITING"}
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
              <View style={styles.queueNoteBox}>
                <Text style={styles.queueNoteLabel}>DELIVERY INSTRUCTIONS</Text>

                <Text style={styles.queueNote} numberOfLines={3}>
                  {item.rider_note}
                </Text>
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.acceptButton, !isReady && styles.acceptDisabled]}
              disabled={!isReady || accepting || Boolean(busyId)}
              onPress={() => handleAccept(item)}
              activeOpacity={0.84}
            >
              {accepting ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text
                  style={[
                    styles.acceptText,
                    !isReady && styles.acceptTextDisabled,
                  ]}
                >
                  {isReady ? "Accept delivery" : "Waiting for seller"}
                </Text>
              )}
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

  loadingTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: COLORS.text,
    marginTop: 13,
  },

  loadingText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 5,
  },

  activeScreen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  activeContent: {
    padding: 15,
    paddingBottom: 28,
    gap: 13,
  },

  statusBanner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderRadius: RADII.xl,
    gap: 12,
  },

  pickupBanner: {
    backgroundColor: "#FFF2DF",
  },

  deliveryBanner: {
    backgroundColor: COLORS.primaryLight,
  },

  statusBannerIcon: {
    width: 51,
    height: 51,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },

  statusBannerEmoji: {
    fontSize: 25,
  },

  statusBannerBody: {
    flex: 1,
    minWidth: 0,
  },

  statusBannerEyebrow: {
    color: COLORS.textSecondary,
    fontSize: 10,
    letterSpacing: 1.1,
    fontWeight: "900",
  },

  statusBannerTitle: {
    color: COLORS.primary,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: "900",
    marginTop: 4,
  },

  statusBannerSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  progressCard: {
    padding: 15,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  progressTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
  },

  progressStage: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
  },

  progressTrack: {
    flexDirection: "row",
    justifyContent: "space-between",
    position: "relative",
    marginTop: 17,
  },

  progressTrackLine: {
    position: "absolute",
    top: 12,
    left: "12%",
    right: "12%",
    height: 2,
    backgroundColor: COLORS.borderDark,
  },

  progressStep: {
    flex: 1,
    alignItems: "center",
  },

  progressDot: {
    width: 25,
    height: 25,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },

  progressDotDone: {
    backgroundColor: COLORS.green,
    borderColor: COLORS.green,
  },

  progressDotActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.green,
  },

  progressCheck: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "900",
  },

  progressLabel: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 7,
  },

  mapCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
    overflow: "hidden",
  },

  mapHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 3,
    paddingVertical: 5,
    marginBottom: 9,
  },

  mapTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "900",
  },

  mapSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 3,
  },

  routeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.primaryLight,
  },

  routeBadgeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.green,
  },

  routeBadgeText: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
  },

  mapBox: {
    height: 285,
    borderRadius: RADII.md,
    overflow: "hidden",
    backgroundColor: COLORS.surfaceSoft,
  },

  webview: {
    flex: 1,
    backgroundColor: COLORS.surfaceSoft,
  },

  mapDisclaimer: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 8,
  },

  mapAttribution: {
    color: COLORS.textMuted,
    fontSize: 9,
    textAlign: "right",
    marginTop: 6,
  },

  deliveryCard: {
    backgroundColor: COLORS.surface,
    padding: 15,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.card,
  },

  deliveryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  deliveryIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: COLORS.primaryLight,
    justifyContent: "center",
    alignItems: "center",
  },

  deliveryIconText: {
    fontSize: 22,
  },

  deliveryDetails: {
    flex: 1,
    minWidth: 0,
  },

  deliveryStore: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "900",
  },

  deliveryDestination: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },

  deliveryAmount: {
    color: COLORS.primary,
    fontSize: 16,
    fontWeight: "900",
  },

  routeSeparator: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 14,
  },

  informationRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },

  informationLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },

  informationValue: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "900",
  },

  noteBox: {
    backgroundColor: COLORS.accentSoft,
    borderRadius: RADII.md,
    padding: 12,
    marginTop: 13,
  },

  noteLabel: {
    color: "#885A16",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.5,
  },

  noteText: {
    color: "#765625",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },

  noteEmpty: {
    padding: 12,
    marginTop: 13,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceSoft,
  },

  noteEmptyText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },

  chatButton: {
    minHeight: 49,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: COLORS.primaryLight,
    borderRadius: RADII.md,
    marginTop: 15,
  },

  chatButtonIcon: {
    color: COLORS.primary,
    fontSize: 16,
  },

  chatButtonText: {
    color: COLORS.primary,
    fontSize: 14,
    fontWeight: "900",
  },

  pickupButton: {
    minHeight: 53,
    backgroundColor: COLORS.accent,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 9,
  },

  deliveredButton: {
    minHeight: 53,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 9,
  },

  actionButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "900",
  },

  queueList: {
    padding: 16,
    paddingBottom: 35,
  },

  queueHeader: {
    gap: 16,
  },

  queueHero: {
    padding: 20,
    borderRadius: RADII.xl,
    backgroundColor: COLORS.primary,
  },

  queueEyebrow: {
    fontSize: 10,
    letterSpacing: 1.4,
    fontWeight: "900",
    color: "#B9DCC3",
  },

  queueTitle: {
    color: COLORS.white,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: "900",
    marginTop: 9,
  },

  queueDescription: {
    color: "#D8E7DC",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 7,
  },

  queueStats: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: RADII.md,
    padding: 14,
    marginTop: 19,
  },

  queueStat: {
    flex: 1,
  },

  queueStatNumber: {
    color: COLORS.white,
    fontSize: 24,
    fontWeight: "900",
  },

  queueStatLabel: {
    color: "#D8E7DC",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },

  queueDivider: {
    width: 1,
    height: 38,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginHorizontal: 15,
  },

  queueSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  queueHeadingCopy: {
    flex: 1,
  },

  queueSectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "900",
  },

  queueSectionSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },

  refreshButton: {
    minWidth: 90,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 11,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.primaryLight,
  },

  refreshButtonText: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: "900",
  },

  queueHint: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
    borderRadius: RADII.md,
    backgroundColor: COLORS.blueSoft,
  },

  queueHintIcon: {
    color: COLORS.blue,
    fontSize: 16,
    fontWeight: "900",
  },

  queueHintText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },

  queueCard: {
    backgroundColor: COLORS.surface,
    padding: 15,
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
    width: 47,
    height: 47,
    borderRadius: 14,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  orderIconText: {
    fontSize: 22,
  },

  orderMain: {
    flex: 1,
    minWidth: 0,
  },

  queueStoreName: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
  },

  queueLocation: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },

  orderStatus: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: RADII.sm,
  },

  orderReady: {
    backgroundColor: COLORS.greenSoft,
  },

  orderPreparing: {
    backgroundColor: COLORS.accentSoft,
  },

  orderStatusText: {
    color: "#8B651E",
    fontSize: 10,
    fontWeight: "900",
  },

  orderReadyText: {
    color: COLORS.green,
  },

  queueCardDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 13,
  },

  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  amountLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },

  amountValue: {
    color: COLORS.primary,
    fontSize: 17,
    fontWeight: "900",
  },

  queueNoteBox: {
    padding: 11,
    marginTop: 12,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.accentSoft,
  },

  queueNoteLabel: {
    color: "#885A16",
    fontSize: 10,
    fontWeight: "900",
    marginBottom: 4,
  },

  queueNote: {
    color: "#765625",
    fontSize: 12,
    lineHeight: 18,
  },

  acceptButton: {
    minHeight: 50,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 13,
  },

  acceptDisabled: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  acceptText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "900",
  },

  acceptTextDisabled: {
    color: COLORS.textSecondary,
  },

  emptyQueue: {
    alignItems: "center",
    paddingTop: 29,
    paddingHorizontal: 24,
  },

  emptyQueueIcon: {
    width: 70,
    height: 70,
    borderRadius: 22,
    backgroundColor: COLORS.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyIcon: {
    fontSize: 32,
  },

  emptyTitle: {
    fontSize: 18,
    color: COLORS.text,
    fontWeight: "900",
    marginTop: 14,
    textAlign: "center",
  },

  emptyDescription: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
    textAlign: "center",
  },

  emptyRefreshButton: {
    minHeight: 46,
    paddingHorizontal: 17,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },

  emptyRefreshText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "900",
  },
});
