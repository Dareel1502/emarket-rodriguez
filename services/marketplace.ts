import { supabase } from "../lib/supabase";
import { Product, Store } from "../types";

export const BARANGAYS = [
  "San Jose",
  "Kasiglahan Village",
  "Manggahan",
  "Burgos",
  "Balite",
  "San Rafael",
];

export async function fetchStoresByBarangay(
  barangay: string,
): Promise<Store[]> {
  const { data, error } = await supabase
    .from("stores")
    .select(
      "id, owner_id, name, barangay, is_open, open_hours, latitude, longitude",
    )
    .eq("barangay", barangay)
    .order("name", { ascending: true });

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function fetchStoreProducts(storeId: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, store_id, name, category, unit, estimated_price, stock_qty, in_stock, image_url",
    )
    .eq("store_id", storeId)
    .order("name", { ascending: true });

  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function fetchSellerStore(ownerId: string): Promise<Store | null> {
  const { data, error } = await supabase
    .from("stores")
    .select(
      "id, owner_id, name, barangay, is_open, open_hours, latitude, longitude",
    )
    .eq("owner_id", ownerId)
    .limit(1)
    .single();

  if (error) return null;
  return data;
}

export async function updateStoreSettings(
  storeId: string,
  updates: { is_open: boolean; open_hours: string; barangay: string },
) {
  const { error } = await supabase
    .from("stores")
    .update(updates)
    .eq("id", storeId);
  if (error) throw new Error(error.message);
}

export async function updateProductStock(productId: number, stockQty: number) {
  const clamped = Math.max(0, stockQty);
  const { error } = await supabase
    .from("products")
    .update({ stock_qty: clamped, in_stock: clamped > 0 })
    .eq("id", productId);

  if (error) throw new Error(error.message);
}

export async function fetchSukiStoreIds(customerId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("suki_stores")
    .select("store_id")
    .eq("customer_id", customerId);

  if (error) return [];
  return (data ?? []).map((row) => row.store_id);
}

export async function toggleSukiStore(
  customerId: string,
  storeId: string,
  currentlySuki: boolean,
) {
  if (currentlySuki) {
    const { error } = await supabase
      .from("suki_stores")
      .delete()
      .eq("customer_id", customerId)
      .eq("store_id", storeId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from("suki_stores")
      .insert({ customer_id: customerId, store_id: storeId });
    if (error) throw new Error(error.message);
  }
}
