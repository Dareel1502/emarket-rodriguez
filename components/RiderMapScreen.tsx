import React, { useEffect, useState } from "react";
import {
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
  fetchPendingOrders,
  markOrderDelivered,
  OrderRecord,
} from "../services/orders";

interface RiderMapScreenProps {
  riderId: string;
  onOpenChat: (orderId: string) => void;
}

export function RiderMapScreen({ riderId, onOpenChat }: RiderMapScreenProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [submittingDelivered, setSubmittingDelivered] = useState(false);

  useEffect(() => {
    loadOrders();
    const channel = supabase
      .channel("rider-orders")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => loadOrders(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function loadOrders() {
    try {
      const list = await fetchPendingOrders();
      setOrders(list);
      const mine = list.find(
        (o) =>
          o.rider_id === riderId &&
          (o.status === "accepted" || o.status === "on_the_way"),
      );
      setActiveOrder(mine ?? null);
    } catch (err: any) {
      console.error(err.message);
    }
  }

  async function handleAccept(order: OrderRecord) {
    try {
      const updated = await acceptOrder(order.id, riderId);
      setActiveOrder(updated);
      Alert.alert(
        "Delivery Accepted",
        "Route loaded on the map. You can now message the buyer.",
      );
    } catch (err: any) {
      Alert.alert("Error", err.message);
    }
  }

  async function handleDelivered(order: OrderRecord) {
    setSubmittingDelivered(true);
    try {
      await markOrderDelivered(order.id);
      setActiveOrder(null);
      await loadOrders();
      Alert.alert(
        "Delivered",
        "Order marked as delivered. The seller and customer have been notified.",
      );
    } catch (err: any) {
      Alert.alert("Error", err.message);
    } finally {
      setSubmittingDelivered(false);
    }
  }

  const buyerLat = activeOrder?.buyer_lat ?? 14.7566;
  const buyerLng = activeOrder?.buyer_lng ?? 121.1489;
  const storeLat = activeOrder?.store_lat ?? 14.7515;
  const storeLng = activeOrder?.store_lng ?? 121.1435;

  const mapHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <style>html, body, #map { height: 100%; margin: 0; padding: 0; }</style>
      </head>
      <body>
        <div id="map"></div>
        <script>
          const store = [${storeLat}, ${storeLng}];
          const buyer = [${buyerLat}, ${buyerLng}];
          const map = L.map('map').setView(buyer, 15);
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap'
          }).addTo(map);

          L.marker(store).addTo(map).bindPopup('Pickup Store');
          L.marker(buyer).addTo(map).bindPopup('Buyer House').openPopup();

          // Draw real road route using free OSRM API
          fetch('https://router.project-osrm.org/route/v1/driving/' + store[1] + ',' + store[0] + ';' + buyer[1] + ',' + buyer[0] + '?overview=full&geometries=geojson')
            .then(r => r.json())
            .then(data => {
              if (data.routes && data.routes[0]) {
                const coords = data.routes[0].geometry.coordinates.map(c => [c[1], c[0]]);
                const line = L.polyline(coords, { color: '#16a34a', weight: 5 }).addTo(map);
                map.fitBounds(line.getBounds(), { padding: [30, 30] });
              } else {
                L.polyline([store, buyer], { color: '#16a34a', weight: 4, dashArray: '6,6' }).addTo(map);
              }
            })
            .catch(() => {
              L.polyline([store, buyer], { color: '#16a34a', weight: 4, dashArray: '6,6' }).addTo(map);
            });
        </script>
      </body>
    </html>
  `;

  if (activeOrder) {
    return (
      <View style={styles.flex}>
        <View style={styles.activeBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.activeTitle}>
              Delivering • {activeOrder.barangay}
            </Text>
            <Text style={styles.note}>
              Note: {activeOrder.customer_note || "No special note"}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.chatBtn}
            onPress={() => onOpenChat(activeOrder.id)}
          >
            <Text style={styles.chatText}>Message</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.deliveredBtn}
            onPress={() => handleDelivered(activeOrder)}
            disabled={submittingDelivered}
          >
            <Text style={styles.chatText}>
              {submittingDelivered ? "Saving..." : "Delivered"}
            </Text>
          </TouchableOpacity>
        </View>
        <WebView
          originWhitelist={["*"]}
          source={{ html: mapHtml }}
          style={styles.flex}
        />
      </View>
    );
  }

  return (
    <FlatList
      data={orders.filter((o) => o.status === "pending")}
      keyExtractor={(o) => o.id}
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        <Text style={styles.empty}>
          Waiting for new delivery orders in the queue...
        </Text>
      }
      renderItem={({ item }) => (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            New Delivery • ₱{item.total_amount.toFixed(2)} ({item.barangay})
          </Text>
          <Text style={styles.meta}>
            Store: {item.store_name || "Local Market Store"}
          </Text>
          <Text style={styles.note}>
            Customer Note: {item.customer_note || "None"}
          </Text>
          <TouchableOpacity
            style={styles.acceptBtn}
            onPress={() => handleAccept(item)}
          >
            <Text style={styles.acceptText}>Accept Delivery & Open Map</Text>
          </TouchableOpacity>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { padding: 16, gap: 12 },
  empty: { textAlign: "center", color: "#64748b", marginTop: 40, fontSize: 14 },
  card: {
    backgroundColor: "#ffffff",
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 6,
  },
  cardTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  meta: { fontSize: 13, color: "#475569" },
  note: { fontSize: 13, color: "#b45309", fontWeight: "600" },
  acceptBtn: {
    backgroundColor: "#16a34a",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 6,
  },
  acceptText: { color: "#ffffff", fontWeight: "700" },
  activeBar: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    backgroundColor: "#0f172a",
    gap: 8,
  },
  activeTitle: { color: "#ffffff", fontWeight: "800", fontSize: 14 },
  chatBtn: {
    backgroundColor: "#16a34a",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  deliveredBtn: {
    backgroundColor: "#0284c7",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  chatText: { color: "#ffffff", fontWeight: "700", fontSize: 12 },
});
