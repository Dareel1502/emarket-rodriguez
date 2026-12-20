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

export async function createSellerProduct(params: {
  storeId: string;
  name: string;
  category: string;
  unit: string;
  estimatedPrice: number;
  imageUri?: string | null;
}) {
  let imageUrl: string | null = null;
  if (params.imageUri) {
    imageUrl = await uploadProductPhoto(params.imageUri, params.storeId);
  }

  const { error } = await supabase.from("products").insert({
    store_id: params.storeId,
    name: params.name.trim(),
    category: params.category,
    unit: params.unit.trim(),
    estimated_price: params.estimatedPrice,
    image_url: imageUrl,
    in_stock: true,
  });

  if (error) throw new Error(error.message);
}
