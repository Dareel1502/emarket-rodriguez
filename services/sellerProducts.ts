import { decode } from "base64-arraybuffer";
import * as ImageManipulator from "expo-image-manipulator";
import { supabase } from "../lib/supabase";

export async function getMyStoreId(userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("stores")
    .select("id")
    .eq("owner_id", userId)
    .limit(1)
    .single();

  if (error) return null;

  return data?.id ?? null;
}

export async function uploadProductPhoto(
  localUri: string,
  storeId: string,
): Promise<string> {
  const compressed = await ImageManipulator.manipulateAsync(
    localUri,
    [{ resize: { width: 800 } }],
    {
      compress: 0.72,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    },
  );

  if (!compressed.base64) {
    throw new Error("Could not read image data.");
  }

  const filePath = `${storeId}/${Date.now()}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from("product-images")
    .upload(filePath, decode(compressed.base64), {
      contentType: "image/jpeg",
      upsert: false,
    });

  if (uploadError) throw new Error(uploadError.message);

  const { data } = supabase.storage
    .from("product-images")
    .getPublicUrl(filePath);

  return data.publicUrl;
}

async function writeInventoryLog(params: {
  storeId: string;
  productId: number;
  productName: string;
  changeQty: number;
  remainingQty: number;
  reason: string;
}) {
  if (params.changeQty === 0) return;

  const { error } = await supabase.from("inventory_logs").insert({
    store_id: params.storeId,
    product_id: params.productId,
    product_name: params.productName,
    change_qty: params.changeQty,
    remaining_qty: params.remainingQty,
    reason: params.reason,
  });

  if (error) {
    throw new Error(
      `Stock was updated, but inventory logging failed: ${error.message}`,
    );
  }
}

export async function createSellerProduct(params: {
  storeId: string;
  name: string;
  category: string;
  unit: string;
  estimatedPrice: number;
  stockQty?: number;
  imageUri?: string | null;
}) {
  const stockQty = Math.max(0, Math.floor(Number(params.stockQty) || 0));

  let imageUrl: string | null = null;

  if (params.imageUri) {
    imageUrl = await uploadProductPhoto(params.imageUri, params.storeId);
  }

  const { data, error } = await supabase
    .from("products")
    .insert({
      store_id: params.storeId,
      name: params.name.trim(),
      category: params.category,
      unit: params.unit.trim(),
      estimated_price: params.estimatedPrice,
      stock_qty: stockQty,
      in_stock: stockQty > 0,
      image_url: imageUrl,
      is_active: true,
    })
    .select("id, store_id, name, stock_qty")
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not create product.");
  }

  if (stockQty > 0) {
    await writeInventoryLog({
      storeId: params.storeId,
      productId: data.id,
      productName: data.name,
      changeQty: stockQty,
      remainingQty: stockQty,
      reason: "initial_stock",
    });
  }

  return data;
}

export async function updateSellerProduct(params: {
  productId: number;
  storeId: string;
  name: string;
  category: string;
  unit: string;
  estimatedPrice: number;
  stockQty: number;
  imageUri?: string | null;
}) {
  const { data: existing, error: existingError } = await supabase
    .from("products")
    .select("id, stock_qty, image_url")
    .eq("id", params.productId)
    .eq("store_id", params.storeId)
    .single();

  if (existingError || !existing) {
    throw new Error(existingError?.message || "Product not found.");
  }

  const nextStock = Math.max(0, Math.floor(Number(params.stockQty) || 0));

  let imageUrl = existing.image_url as string | null;

  if (params.imageUri) {
    imageUrl = await uploadProductPhoto(params.imageUri, params.storeId);
  }

  const { data, error } = await supabase
    .from("products")
    .update({
      name: params.name.trim(),
      category: params.category,
      unit: params.unit.trim(),
      estimated_price: params.estimatedPrice,
      stock_qty: nextStock,
      in_stock: nextStock > 0,
      image_url: imageUrl,
    })
    .eq("id", params.productId)
    .eq("store_id", params.storeId)
    .select(
      "id, store_id, name, category, unit, estimated_price, stock_qty, image_url, in_stock, is_active",
    )
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not update product.");
  }

  const oldStock = Number(existing.stock_qty) || 0;
  const change = nextStock - oldStock;

  if (change !== 0) {
    await writeInventoryLog({
      storeId: params.storeId,
      productId: params.productId,
      productName: params.name.trim(),
      changeQty: change,
      remainingQty: nextStock,
      reason: change > 0 ? "restock" : "manual_adjust",
    });
  }

  return data;
}

export async function adjustSellerProductStock(params: {
  productId: number;
  storeId: string;
  productName: string;
  currentStock: number;
  delta: number;
}) {
  const nextStock = Math.max(0, Math.floor(params.currentStock + params.delta));

  const actualChange = nextStock - params.currentStock;

  if (actualChange === 0) return null;

  const { data, error } = await supabase
    .from("products")
    .update({
      stock_qty: nextStock,
      in_stock: nextStock > 0,
    })
    .eq("id", params.productId)
    .eq("store_id", params.storeId)
    .select(
      "id, store_id, name, category, unit, estimated_price, stock_qty, image_url, in_stock, is_active",
    )
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not update stock.");
  }

  await writeInventoryLog({
    storeId: params.storeId,
    productId: params.productId,
    productName: params.productName,
    changeQty: actualChange,
    remainingQty: nextStock,
    reason: actualChange > 0 ? "restock" : "manual_adjust",
  });

  return data;
}

// Archive instead of permanently deleting.
// This keeps existing order history and inventory records intact.
export async function archiveSellerProduct(productId: number, storeId: string) {
  const { error } = await supabase
    .from("products")
    .update({
      is_active: false,
    })
    .eq("id", productId)
    .eq("store_id", storeId);

  if (error) throw new Error(error.message);
}
