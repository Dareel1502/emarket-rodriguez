import { supabase } from "../lib/supabase";
import { Product } from "../types";

export async function fetchInStockProducts(): Promise<Product[]> {
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, category, unit, estimated_price, image_url, in_stock, stores(name)",
    )
    .eq("in_stock", true)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data as unknown as Product[]) || [];
}
