export type UserRole = "customer" | "seller" | "rider";

export type Store = {
  id: string;
  owner_id: string;
  name: string;
  barangay: string;
  is_open: boolean;
  open_hours: string;
  latitude?: number | null;
  longitude?: number | null;
};

export type Product = {
  id: number;
  store_id?: string;
  name: string;
  category: string;
  unit: string;
  estimated_price: number;
  stock_qty?: number;
  image_url: string | null;
  in_stock: boolean;
  stores?: {
    id?: string;
    name: string;
    barangay?: string;
    is_open?: boolean;
    open_hours?: string;
  } | null;
};

export const CATEGORIES = [
  "All",
  "Meat",
  "Seafood",
  "Vegetables",
  "Spices",
  "Dry Goods",
] as const;
