import { supabase } from "../lib/supabase";
import {
  BusinessHours,
  BusinessDayKey,
  DEFAULT_BUSINESS_HOURS,
  ManualStoreStatus,
  Product,
  Store,
} from "../types";

export const BARANGAYS = [
  "San Jose",
  "Kasiglahan Village",
  "Manggahan",
  "Burgos",
  "Balite",
  "San Rafael",
];

const STORE_SELECT =
  "id, owner_id, name, barangay, is_open, open_hours, business_hours, manual_status, latitude, longitude";

const DAY_KEYS: BusinessDayKey[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

export function normalizeBusinessHours(value: any): BusinessHours {
  const result = { ...DEFAULT_BUSINESS_HOURS };

  if (!value || typeof value !== "object") {
    return result;
  }

  for (const key of Object.keys(result) as BusinessDayKey[]) {
    const day = value[key];

    if (day && typeof day === "object") {
      result[key] = {
        isOpen: Boolean(day.isOpen),
        open:
          typeof day.open === "string" && /^\d{2}:\d{2}$/.test(day.open)
            ? day.open
            : "08:00",
        close:
          typeof day.close === "string" && /^\d{2}:\d{2}$/.test(day.close)
            ? day.close
            : "17:00",
      };
    }
  }

  return result;
}

function timeToMinutes(time: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null;

  const [hours, minutes] = time.split(":").map(Number);

  if (hours > 23 || minutes > 59) return null;

  return hours * 60 + minutes;
}

function isInsideDaySchedule(
  start: string,
  end: string,
  currentMinutes: number,
  isPreviousDay = false,
): boolean {
  const open = timeToMinutes(start);
  const close = timeToMinutes(end);

  if (open === null || close === null) return false;

  // Equal opening and closing times are treated as closed.
  if (open === close) return false;

  // Normal schedule, for example 08:00 - 17:00.
  if (close > open) {
    return !isPreviousDay && currentMinutes >= open && currentMinutes < close;
  }

  // Overnight schedule, for example 18:00 - 02:00.
  if (isPreviousDay) {
    return currentMinutes < close;
  }

  return currentMinutes >= open;
}

export function isStoreCurrentlyOpen(
  store: Partial<Store>,
  now: Date = new Date(),
): boolean {
  const manualStatus: ManualStoreStatus =
    store.manual_status === "open" || store.manual_status === "closed"
      ? store.manual_status
      : "auto";

  if (manualStatus === "open") return true;
  if (manualStatus === "closed") return false;

  if (!store.business_hours) {
    return Boolean(store.is_open);
  }

  const schedule = normalizeBusinessHours(store.business_hours);
  const currentDayIndex = now.getDay();
  const currentDayKey = DAY_KEYS[currentDayIndex];
  const previousDayKey = DAY_KEYS[(currentDayIndex + 6) % 7];

  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const currentDay = schedule[currentDayKey];

  if (
    currentDay?.isOpen &&
    isInsideDaySchedule(currentDay.open, currentDay.close, currentMinutes)
  ) {
    return true;
  }

  // Also check if yesterday's overnight schedule is still active.
  const previousDay = schedule[previousDayKey];

  if (
    previousDay?.isOpen &&
    isInsideDaySchedule(
      previousDay.open,
      previousDay.close,
      currentMinutes,
      true,
    )
  ) {
    const previousOpen = timeToMinutes(previousDay.open);
    const previousClose = timeToMinutes(previousDay.close);

    if (
      previousOpen !== null &&
      previousClose !== null &&
      previousClose < previousOpen
    ) {
      return true;
    }
  }

  return false;
}

export function formatBusinessHours(businessHours: BusinessHours): string {
  return DAY_KEYS.map((key) => {
    const day = businessHours[key];
    const label = key.charAt(0).toUpperCase() + key.slice(1);

    return day.isOpen
      ? `${label}: ${day.open}-${day.close}`
      : `${label}: Closed`;
  }).join(" | ");
}

function mapStore(row: any): Store {
  const store = {
    ...row,
    business_hours: normalizeBusinessHours(row.business_hours),
  } as Store;

  return {
    ...store,
    is_open: isStoreCurrentlyOpen(store),
  };
}

export async function fetchStoresByBarangay(
  barangay: string,
): Promise<Store[]> {
  const { data, error } = await supabase
    .from("stores")
    .select(STORE_SELECT)
    .eq("barangay", barangay)
    .order("name", { ascending: true });

  if (error) throw new Error(error.message);

  return (data ?? []).map(mapStore);
}

export async function fetchStoreProducts(storeId: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, store_id, name, category, unit, estimated_price, stock_qty, in_stock, image_url, is_active",
    )
    .eq("store_id", storeId)
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) throw new Error(error.message);

  return (data ?? []).map((product: any) => ({
    ...product,
    stock_qty: Number(product.stock_qty) || 0,
    in_stock: Boolean(product.in_stock) && Number(product.stock_qty) > 0,
  })) as Product[];
}

export async function fetchSellerStore(ownerId: string): Promise<Store | null> {
  const { data, error } = await supabase
    .from("stores")
    .select(STORE_SELECT)
    .eq("owner_id", ownerId)
    .limit(1)
    .single();

  if (error) return null;

  return mapStore(data);
}

export async function updateStoreSettings(
  storeId: string,
  updates: {
    name: string;
    barangay: string;
    business_hours: BusinessHours;
    manual_status: ManualStoreStatus;
    open_hours: string;
  },
): Promise<Store> {
  const { data, error } = await supabase
    .from("stores")
    .update({
      name: updates.name,
      barangay: updates.barangay,
      business_hours: updates.business_hours,
      manual_status: updates.manual_status,
      open_hours: updates.open_hours,
    })
    .eq("id", storeId)
    .select(STORE_SELECT)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Could not update store.");
  }

  return mapStore(data);
}

export async function updateProductStock(productId: number, stockQty: number) {
  const clamped = Math.max(0, Math.floor(stockQty));

  const { error } = await supabase
    .from("products")
    .update({
      stock_qty: clamped,
      in_stock: clamped > 0,
    })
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
    const { error } = await supabase.from("suki_stores").insert({
      customer_id: customerId,
      store_id: storeId,
    });

    if (error) throw new Error(error.message);
  }
}
