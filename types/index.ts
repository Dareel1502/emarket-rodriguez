export type UserRole = "customer" | "seller" | "rider";

export type ManualStoreStatus = "auto" | "open" | "closed";

export type BusinessDayKey =
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"
  | "sunday";

export interface DayBusinessHours {
  isOpen: boolean;
  open: string;
  close: string;
}

export type BusinessHours = Record<BusinessDayKey, DayBusinessHours>;

export const BUSINESS_DAYS: {
  key: BusinessDayKey;
  label: string;
}[] = [
  { key: "monday", label: "Monday" },
  { key: "tuesday", label: "Tuesday" },
  { key: "wednesday", label: "Wednesday" },
  { key: "thursday", label: "Thursday" },
  { key: "friday", label: "Friday" },
  { key: "saturday", label: "Saturday" },
  { key: "sunday", label: "Sunday" },
];

export const DEFAULT_BUSINESS_HOURS: BusinessHours = {
  monday: { isOpen: false, open: "08:00", close: "17:00" },
  tuesday: { isOpen: false, open: "08:00", close: "17:00" },
  wednesday: { isOpen: false, open: "08:00", close: "17:00" },
  thursday: { isOpen: false, open: "08:00", close: "17:00" },
  friday: { isOpen: false, open: "08:00", close: "17:00" },
  saturday: { isOpen: false, open: "08:00", close: "17:00" },
  sunday: { isOpen: false, open: "08:00", close: "17:00" },
};

export type Store = {
  id: string;
  owner_id: string;
  name: string;
  barangay: string;
  is_open: boolean;
  open_hours: string;
  business_hours?: BusinessHours | null;
  manual_status?: ManualStoreStatus | null;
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
  stock_qty: number;
  image_url: string | null;
  in_stock: boolean;
  is_active?: boolean;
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
