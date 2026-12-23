import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from "@supabase/supabase-js";

import { supabase } from "../lib/supabase";

export type KusinaMode = "suggest" | "budget" | "chat";

export type KusinaMealDay = "Today" | "Tomorrow";

export interface KusinaRequest {
  barangay: string;
  mode: KusinaMode;
  message?: string;
  mealType?: string;
  mealDay?: KusinaMealDay;
  budget?: number;
  people?: number;
  meatPreference?: string;
  vegetables?: string;
}

export interface KusinaShoppingItem {
  ingredientName: string;
  quantity: string;

  productId: number | null;
  productName: string | null;

  /**
   * Actual seller listing unit.
   *
   * Examples:
   * 100g
   * 250g
   * 500g
   * 1kg
   */
  unit: string | null;

  imageUrl: string | null;

  /**
   * Price for one seller-listed unit.
   */
  unitPrice: number | null;

  /**
   * Current inventory count.
   * Each count represents one seller-listed unit.
   */
  stockQty: number;

  /**
   * Number of whole seller-listed units the customer must buy.
   *
   * Example:
   * Required: 500g
   * Seller unit: 100g
   * packagesRequired: 5
   */
  packagesRequired: number;

  /**
   * Actual total quantity represented by the purchase.
   *
   * Example:
   * 5 × 100g = 500g
   * 2 × 250g = 500g
   * 1 × 1kg = 1kg
   */
  purchaseQuantity: string;

  /**
   * Actual estimated price of all required seller-listed units.
   */
  lineTotal: number;

  isAvailable: boolean;
  note: string;
}

export interface KusinaShoppingOption {
  storeId: string;
  storeName: string;
  barangay: string;

  isOpen: boolean;

  totalIngredients: number;
  matchedCount: number;
  availableCount: number;

  totalEstimatedCost: number;

  isComplete: boolean;
  isWithinBudget: boolean | null;

  items: KusinaShoppingItem[];
}

export interface KusinaIngredient {
  name: string;
  quantity: string;
  note?: string;
}

export interface KusinaRecipe {
  id: string;
  title: string;
  summary: string;
  mealType: string;

  prepMinutes: number;
  cookMinutes: number;
  servings: number;

  ingredients: KusinaIngredient[];
  instructions: string[];
  tips: string[];

  shoppingOptions: KusinaShoppingOption[];

  /**
   * True when the server adjusted measurable ingredient portions
   * to find a complete shopping option within the requested budget.
   */
  budgetAdjusted?: boolean;

  /**
   * Explains whether the portions were adjusted successfully.
   */
  budgetNote?: string;
}

export interface KusinaResponse {
  reply: string;
  recipes: KusinaRecipe[];
  inventoryCount: number;
}

async function getFunctionErrorMessage(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const status = error.context.status;

    try {
      const response = error.context.clone();
      const contentType = response.headers.get("content-type") ?? "";

      let serverMessage = "";

      if (contentType.includes("application/json")) {
        const body = await response.json();

        serverMessage = body?.error || body?.message || body?.msg || "";
      } else {
        serverMessage = await response.text();
      }

      if (serverMessage) {
        return `Kusina AI error (${status}): ${serverMessage}`;
      }
    } catch {
      // Fall back to a status-specific error.
    }

    if (status === 401 || status === 403) {
      return "Your session could not be verified. Please sign in again.";
    }

    if (status === 429) {
      return "The AI service has reached its current request limit. Please try again later.";
    }

    if (status === 502) {
      return "Gemini could not complete the request. Check the Gemini API configuration and try again.";
    }

    if (status === 504) {
      return "Kusina AI timed out while waiting for Gemini. Please try again.";
    }

    return `Kusina AI returned server error ${status}. Please try again.`;
  }

  if (error instanceof FunctionsRelayError) {
    return `Supabase relay error: ${error.message}`;
  }

  if (error instanceof FunctionsFetchError) {
    return "Could not reach Kusina AI. Check your internet connection and try again.";
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "An unexpected error occurred while contacting Kusina AI.";
}

export async function askKusinaAI(
  request: KusinaRequest,
): Promise<KusinaResponse> {
  const { data, error } = await supabase.functions.invoke("kusina-ai", {
    body: {
      ...request,
      mealDay: request.mealDay ?? "Today",
    },
  });

  if (error) {
    const message = await getFunctionErrorMessage(error);
    throw new Error(message);
  }

  if (!data) {
    throw new Error("Kusina AI returned an empty response.");
  }

  if (data.error) {
    throw new Error(String(data.error));
  }

  if (!Array.isArray(data.recipes)) {
    throw new Error(
      "Kusina AI returned an unexpected response. Please try again.",
    );
  }

  // Validate the shopping data before the UI uses it.
  const recipes = data.recipes.map((recipe: any) => ({
    ...recipe,

    ingredients: Array.isArray(recipe.ingredients) ? recipe.ingredients : [],

    instructions: Array.isArray(recipe.instructions) ? recipe.instructions : [],

    tips: Array.isArray(recipe.tips) ? recipe.tips : [],

    shoppingOptions: Array.isArray(recipe.shoppingOptions)
      ? recipe.shoppingOptions.map((option: any) => ({
          ...option,

          items: Array.isArray(option.items)
            ? option.items.map((item: any) => ({
                ...item,

                // Backward-compatible fallback for previously deployed
                // Edge Function responses.
                purchaseQuantity:
                  item.purchaseQuantity ||
                  (item.unit
                    ? `${item.packagesRequired || 1} ${item.unit}`
                    : "1 package"),
              }))
            : [],
        }))
      : [],
  })) as KusinaRecipe[];

  return {
    reply:
      typeof data.reply === "string"
        ? data.reply
        : "Here are some meal ideas based on your local marketplace.",

    recipes,

    inventoryCount: Number(data.inventoryCount) || 0,
  };
}
