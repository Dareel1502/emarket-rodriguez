import { supabase } from "../lib/supabase";

export type OrderStatus =
  | "pending"
  | "preparing"
  | "ready_for_pickup"
  | "accepted"
  | "on_the_way"
  | "delivered";

export interface OrderRecord {
  id: string;
  customer_id: string;
  store_id?: string | null;
  rider_id: string | null;
  status: OrderStatus;
  total_amount: number;
  customer_note?: string;
  seller_note?: string;
  rider_note?: string;
  barangay: string;
  store_name: string;
  buyer_lat?: number;
  buyer_lng?: number;
  store_lat?: number;
  store_lng?: number;
  created_at: string;
  delivered_at?: string | null;
}

export interface OrderMessage {
  id: string;
  order_id: string;
  sender_id: string;
  sender_role: string;
  body: string;
  created_at: string;
}

export interface OrderItemInput {
  productId: number;
  itemName?: string;
  unit?: string;
  quantity: number;
  price: number;
  notes?: string;
}

export function dedupeOrders(list: OrderRecord[]): OrderRecord[] {
  const map = new Map<string, OrderRecord>();

  for (const item of list) {
    if (!item?.id) continue;
    map.set(item.id, item);
  }

  return Array.from(map.values());
}

export async function placeOrder(params: {
  customerId: string;
  storeId?: string | null;
  barangay: string;
  storeName: string;
  totalAmount: number;
  sellerNote: string;
  riderNote: string;
  items: OrderItemInput[];
}): Promise<OrderRecord> {
  const cleanSellerNote = params.sellerNote.trim();
  const cleanRiderNote = params.riderNote.trim();

  if (params.items.length === 0) {
    throw new Error("Your cart is empty.");
  }

  const productIds = params.items.map((item) => item.productId);

  const { data: productsData, error: productsError } = await supabase
    .from("products")
    .select(
      "id, store_id, name, unit, estimated_price, stock_qty, in_stock, is_active",
    )
    .in("id", productIds);

  if (productsError) {
    throw new Error(productsError.message);
  }

  const productMap = new Map<number, any>();

  (productsData ?? []).forEach((product: any) => {
    productMap.set(product.id, product);
  });

  let resolvedStoreId: string | null = params.storeId ?? null;

  for (const item of params.items) {
    const product = productMap.get(item.productId);

    if (!product || product.is_active === false) {
      throw new Error(
        "One of the products in your cart is no longer available.",
      );
    }

    const quantity = Math.floor(Number(item.quantity));

    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(`Invalid quantity for ${product.name}.`);
    }

    const availableStock = Number(product.stock_qty) || 0;

    if (availableStock < quantity || !product.in_stock) {
      throw new Error(
        `Not enough stock for ${product.name}. Only ${availableStock} available.`,
      );
    }

    if (!product.store_id) {
      throw new Error(`The store for ${product.name} could not be found.`);
    }

    if (!resolvedStoreId) {
      resolvedStoreId = product.store_id;
    }

    if (resolvedStoreId !== product.store_id) {
      throw new Error(
        "Please order from one store at a time. Remove products from other stores before checkout.",
      );
    }
  }

  if (!resolvedStoreId) {
    throw new Error("Could not determine the store for this order.");
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      customer_id: params.customerId,
      store_id: resolvedStoreId,
      barangay: params.barangay,
      store_name: params.storeName,
      total_amount: params.totalAmount,
      customer_note: cleanRiderNote,
      seller_note: cleanSellerNote,
      rider_note: cleanRiderNote,
      status: "pending",
    })
    .select(
      "id, customer_id, store_id, rider_id, status, total_amount, barangay, store_name, created_at, delivered_at",
    )
    .single();

  if (orderError || !order) {
    throw new Error(orderError?.message || "Could not place order.");
  }

  const orderItems = params.items.map((item) => {
    const product = productMap.get(item.productId);

    const unitPrice =
      Number(item.price) > 0
        ? Number(item.price)
        : Number(product.estimated_price) || 0;

    return {
      order_id: order.id,
      product_id: item.productId,
      item_name: item.itemName || product.name || "Item",
      quantity: Math.floor(item.quantity),
      unit: item.unit || product.unit || "pc",
      estimated_price: unitPrice,
      actual_price: unitPrice,
      notes: item.notes ?? (cleanSellerNote || null),
    };
  });

  const { error: itemsError } = await supabase
    .from("order_items")
    .insert(orderItems);

  if (itemsError) {
    // Remove the incomplete order. Its notification is also deleted
    // through the notification table's ON DELETE CASCADE relationship.
    await supabase.from("orders").delete().eq("id", order.id);

    throw new Error(itemsError.message || "Could not save order items.");
  }

  return order as OrderRecord;
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
): Promise<OrderRecord> {
  const payload: Record<string, any> = { status };

  if (status === "delivered") {
    payload.delivered_at = new Date().toISOString();
  }

  const { data, error } = await supabase
    .from("orders")
    .update(payload)
    .eq("id", orderId)
    .select(
      "id, customer_id, store_id, rider_id, status, total_amount, barangay, store_name, created_at, delivered_at",
    )
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not update order status.");
  }

  return data as OrderRecord;
}

// SELLER: only receives seller_note.
export async function fetchStoreOrders(
  storeId: string,
): Promise<OrderRecord[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, customer_id, store_id, rider_id, status, total_amount, seller_note, barangay, store_name, created_at, delivered_at",
    )
    .eq("store_id", storeId)
    .neq("status", "delivered")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return dedupeOrders((data ?? []) as OrderRecord[]);
}

// RIDER: receives rider_note and map coordinates.
export async function fetchPendingOrders(): Promise<OrderRecord[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, customer_id, store_id, rider_id, status, total_amount, rider_note, barangay, store_name, buyer_lat, buyer_lng, store_lat, store_lng, created_at, delivered_at",
    )
    .in("status", [
      "pending",
      "preparing",
      "ready_for_pickup",
      "accepted",
      "on_the_way",
    ])
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return dedupeOrders((data ?? []) as OrderRecord[]);
}

export async function acceptOrder(
  orderId: string,
  riderId: string,
): Promise<OrderRecord> {
  const { data, error } = await supabase
    .from("orders")
    .update({
      status: "accepted",
      rider_id: riderId,
    })
    .eq("id", orderId)
    .select(
      "id, customer_id, store_id, rider_id, status, total_amount, rider_note, barangay, store_name, buyer_lat, buyer_lng, store_lat, store_lng, created_at, delivered_at",
    )
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not accept order.");
  }

  return data as OrderRecord;
}

export async function markOrderDelivered(
  orderId: string,
): Promise<OrderRecord> {
  return updateOrderStatus(orderId, "delivered");
}

// CUSTOMER: active orders only.
// Completed orders remain available in order history and notifications.
export async function fetchCustomerOrders(
  customerId: string,
): Promise<OrderRecord[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, customer_id, store_id, rider_id, status, total_amount, seller_note, rider_note, barangay, store_name, created_at, delivered_at",
    )
    .eq("customer_id", customerId)
    .neq("status", "delivered")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return dedupeOrders((data ?? []) as OrderRecord[]);
}

export async function fetchOrderMessages(
  orderId: string,
): Promise<OrderMessage[]> {
  const { data, error } = await supabase
    .from("order_messages")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });

  if (error) throw new Error(error.message);

  return (data ?? []) as OrderMessage[];
}

export async function sendOrderMessage(params: {
  orderId: string;
  senderId: string;
  senderRole: string;
  body: string;
}) {
  const { error } = await supabase.from("order_messages").insert({
    order_id: params.orderId,
    sender_id: params.senderId,
    sender_role: params.senderRole,
    body: params.body.trim(),
  });

  if (error) throw new Error(error.message);
}
