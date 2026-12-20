import { supabase } from "../lib/supabase";

export interface OrderRecord {
  id: string;
  customer_id: string;
  store_id?: string | null;
  rider_id: string | null;
  status: "pending" | "accepted" | "on_the_way" | "delivered";
  total_amount: number;
  customer_note: string;
  barangay: string;
  store_name: string;
  buyer_lat: number;
  buyer_lng: number;
  store_lat: number;
  store_lng: number;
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

export async function placeOrder(params: {
  customerId: string;
  storeId?: string | null;
  barangay: string;
  storeName: string;
  totalAmount: number;
  customerNote: string;
  items: OrderItemInput[];
}): Promise<OrderRecord> {
  const { data: order, error } = await supabase
    .from("orders")
    .insert({
      customer_id: params.customerId,
      store_id: params.storeId ?? null,
      barangay: params.barangay,
      store_name: params.storeName,
      total_amount: params.totalAmount,
      customer_note: params.customerNote.trim(),
      status: "pending",
    })
    .select()
    .single();

  if (error || !order) {
    throw new Error(error?.message || "Could not place order.");
  }

  if (params.items.length > 0) {
    const productIds = params.items.map((i) => i.productId);
    const { data: productsData } = await supabase
      .from("products")
      .select("id, name, unit, estimated_price")
      .in("id", productIds);

    const productMeta = new Map<
      number,
      { name: string; unit: string; price: number }
    >();
    (productsData ?? []).forEach((p: any) => {
      productMeta.set(p.id, {
        name: p.name ?? "Item",
        unit: p.unit ?? "pc",
        price: Number(p.estimated_price) || 0,
      });
    });

    const orderItems = params.items.map((i) => {
      const meta = productMeta.get(i.productId);
      const unitPrice = i.price || meta?.price || 0;
      return {
        order_id: order.id,
        product_id: i.productId,
        item_name: i.itemName || meta?.name || "Item",
        quantity: i.quantity,
        unit: i.unit || meta?.unit || "pc",
        estimated_price: unitPrice,
        actual_price: unitPrice,
        notes: i.notes ?? null,
      };
    });

    const { error: itemsError } = await supabase
      .from("order_items")
      .insert(orderItems);
    if (itemsError) throw new Error(itemsError.message);
  }

  return order as OrderRecord;
}

export async function fetchPendingOrders(): Promise<OrderRecord[]> {
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .in("status", ["pending", "accepted", "on_the_way"])
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as OrderRecord[];
}

export async function acceptOrder(
  orderId: string,
  riderId: string,
): Promise<OrderRecord> {
  const { data, error } = await supabase
    .from("orders")
    .update({ status: "accepted", rider_id: riderId })
    .eq("id", orderId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not accept order.");
  }
  return data as OrderRecord;
}

export async function markOrderDelivered(
  orderId: string,
): Promise<OrderRecord> {
  const { data, error } = await supabase
    .from("orders")
    .update({
      status: "delivered",
      delivered_at: new Date().toISOString(),
    })
    .eq("id", orderId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not mark order as delivered.");
  }
  return data as OrderRecord;
}

export async function fetchCustomerActiveOrder(
  customerId: string,
): Promise<OrderRecord | null> {
  const { data } = await supabase
    .from("orders")
    .select("*")
    .eq("customer_id", customerId)
    .neq("status", "delivered")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as OrderRecord) ?? null;
}

export async function fetchOrderMessages(
  orderId: string,
): Promise<OrderMessage[]> {
  const { data } = await supabase
    .from("order_messages")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });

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
