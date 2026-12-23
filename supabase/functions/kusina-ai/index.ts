/// <reference lib="deno.ns" />

import { createClient } from "npm:@supabase/supabase-js@2";

// ======================================================
// CONFIGURATION
// ======================================================

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const VALID_BARANGAYS = [
  "San Jose",
  "Kasiglahan Village",
  "Manggahan",
  "Burgos",
  "Balite",
  "San Rafael",
];

const GEMINI_TIMEOUT_MS = 45_000;
const MAX_PRODUCTS = 150;
const MAX_GEMINI_PRODUCTS = 40;
const MAX_RECIPE_INGREDIENTS = 12;

// ======================================================
// TYPES
// ======================================================

type StoreRow = {
  id: string;
  name: string;
  barangay: string;
  is_open: boolean;
};

type ProductRow = {
  id: number;
  store_id: string;
  name: string;
  category: string;
  unit: string;
  estimated_price: number;
  stock_qty: number;
  in_stock: boolean;
  image_url: string | null;
  is_active: boolean;
};

type RecipeIngredient = {
  name: string;
  quantity: string;
  note?: string;
};

type Recipe = {
  id: string;
  title: string;
  summary: string;
  mealType: string;
  prepMinutes: number;
  cookMinutes: number;
  servings: number;
  ingredients: RecipeIngredient[];
  instructions: string[];
  tips: string[];

  budgetAdjusted?: boolean;
  budgetNote?: string;
};

type CompactCatalogItem = {
  name: string;
  category: string;
  unit: string;
};

type MeasureDimension = "weight" | "volume" | "count" | "package";

type ParsedMeasure = {
  amount: number;
  dimension: MeasureDimension;
};

// ======================================================
// RESPONSE HELPER
// ======================================================

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

// ======================================================
// BASIC HELPERS
// ======================================================

function safeString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function safeNumber(value: unknown, fallback = 0): number {
  const result = Number(value);

  return Number.isFinite(result) ? result : fallback;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getTokens(value: string): string[] {
  return normalizeText(value)
    .split(" ")
    .filter((word) => word.length > 2);
}

function getRecord(value: unknown): Record<string, unknown> {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function formatNumber(value: number): string {
  return Number(value.toFixed(2)).toString();
}

// ======================================================
// SUPABASE KEY CONFIGURATION
// ======================================================

function getPublishableKey(): string {
  const keysRaw = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");

  if (keysRaw) {
    try {
      const parsed = JSON.parse(keysRaw);

      if (typeof parsed.default === "string" && parsed.default.length > 0) {
        return parsed.default;
      }

      const firstKey = Object.values(parsed).find(
        (value) => typeof value === "string",
      );

      if (typeof firstKey === "string") {
        return firstKey;
      }
    } catch {
      console.error("Could not parse Supabase publishable keys.");
    }
  }

  return (
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ??
    ""
  );
}

// ======================================================
// INGREDIENT MATCHING
// ======================================================

function getMatchScore(ingredientName: string, productName: string): number {
  const ingredient = normalizeText(ingredientName);
  const product = normalizeText(productName);

  if (!ingredient || !product) {
    return 0;
  }

  if (ingredient === product) {
    return 1;
  }

  if (product.includes(ingredient) || ingredient.includes(product)) {
    return 0.95;
  }

  const ingredientTokens = getTokens(ingredient);
  const productTokens = getTokens(product);

  if (ingredientTokens.length === 0 || productTokens.length === 0) {
    return 0;
  }

  const matches = ingredientTokens.filter((token) =>
    productTokens.includes(token),
  );

  return (
    matches.length / Math.max(ingredientTokens.length, productTokens.length)
  );
}

// ======================================================
// WEIGHT, VOLUME, AND SELLING UNIT PARSING
// ======================================================

function parseMeasure(value: string): ParsedMeasure | null {
  const normalized = value.toLowerCase().replace(/,/g, ".");

  /*
   * Examples:
   * 500g
   * 500 g
   * 1kg
   * 1 kg
   * 100 grams
   * 250ml
   * 2 pcs
   * kg
   * pack
   *
   * A unit without a number represents one seller-listed unit.
   */
  const match = normalized.match(
    /(\d+(?:\.\d+)?)?\s*(kilograms?|kg|grams?|g|liters?|litres?|l|milliliters?|millilitres?|ml|pieces?|pcs?|pc|packs?|pack|bunches?|bunch)\b/i,
  );

  if (!match) {
    return null;
  }

  const amount = match[1] ? Number(match[1]) : 1;
  const unit = match[2].toLowerCase();

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  // WEIGHT: convert everything to grams.
  if (unit === "kg" || unit.startsWith("kilogram")) {
    return {
      amount: amount * 1000,
      dimension: "weight",
    };
  }

  if (unit === "g" || unit.startsWith("gram")) {
    return {
      amount,
      dimension: "weight",
    };
  }

  // VOLUME: convert everything to milliliters.
  if (
    unit === "l" ||
    unit === "liter" ||
    unit === "liters" ||
    unit === "litre" ||
    unit === "litres"
  ) {
    return {
      amount: amount * 1000,
      dimension: "volume",
    };
  }

  if (
    unit === "ml" ||
    unit.startsWith("milliliter") ||
    unit.startsWith("millilitre")
  ) {
    return {
      amount,
      dimension: "volume",
    };
  }

  // COUNT.
  if (unit === "pc" || unit === "pcs" || unit.startsWith("piece")) {
    return {
      amount,
      dimension: "count",
    };
  }

  if (unit === "bunch" || unit.startsWith("bunch")) {
    return {
      amount,
      dimension: "count",
    };
  }

  // PACKAGES.
  return {
    amount,
    dimension: "package",
  };
}

// ======================================================
// MEASURE FORMATTING
// ======================================================

function formatMeasure(amount: number, dimension: MeasureDimension): string {
  const safeAmount = Math.max(0, amount);

  if (dimension === "weight") {
    if (safeAmount >= 1000) {
      return `${formatNumber(safeAmount / 1000)} kg`;
    }

    return `${formatNumber(safeAmount)} g`;
  }

  if (dimension === "volume") {
    if (safeAmount >= 1000) {
      return `${formatNumber(safeAmount / 1000)} L`;
    }

    return `${formatNumber(safeAmount)} ml`;
  }

  if (dimension === "count") {
    return `${formatNumber(safeAmount)} pc`;
  }

  return `${formatNumber(safeAmount)} package(s)`;
}

// ======================================================
// SELLABLE PACKAGE CALCULATIONS
// ======================================================

function getPackagesRequired(
  recipeQuantity: string,
  productUnit: string,
): number {
  const required = parseMeasure(recipeQuantity);
  const saleUnit = parseMeasure(productUnit);

  if (
    required &&
    saleUnit &&
    required.dimension === saleUnit.dimension &&
    saleUnit.amount > 0
  ) {
    // The customer can only buy whole seller-listed units.
    return Math.max(1, Math.ceil(required.amount / saleUnit.amount - 0.000001));
  }

  /*
   * When the units cannot be compared reliably,
   * do not invent a fractional purchase.
   */
  return 1;
}

function getPurchaseQuantity(
  productUnit: string,
  packagesRequired: number,
): string {
  const saleUnit = parseMeasure(productUnit);

  if (!saleUnit) {
    return `${packagesRequired} ${productUnit}`;
  }

  const purchasedAmount = saleUnit.amount * packagesRequired;

  return formatMeasure(purchasedAmount, saleUnit.dimension);
}

// ======================================================
// GEMINI JSON PARSING
// ======================================================

function parseGeminiJson(text: string): unknown {
  const cleaned = text
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");

  if (firstBrace < 0 || lastBrace < 0) {
    throw new Error("Gemini did not return a valid JSON response.");
  }

  return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
}

// ======================================================
// RECIPE VALIDATION
// ======================================================

function sanitizeRecipes(rawRecipes: unknown[]): Recipe[] {
  return rawRecipes
    .slice(0, 2)
    .map((rawValue: unknown, index: number): Recipe => {
      const raw = getRecord(rawValue);

      const rawIngredients = Array.isArray(raw.ingredients)
        ? raw.ingredients
        : [];

      const ingredients: RecipeIngredient[] = rawIngredients
        .slice(0, MAX_RECIPE_INGREDIENTS)
        .map((itemValue: unknown): RecipeIngredient => {
          const item = getRecord(itemValue);

          return {
            name: safeString(item.name, "Ingredient"),
            quantity: safeString(item.quantity, "As needed"),
            note: safeString(item.note),
          };
        })
        .filter((item) => item.name.length > 0);

      const rawInstructions = Array.isArray(raw.instructions)
        ? raw.instructions
        : [];

      const instructions = rawInstructions
        .slice(0, 6)
        .map((step: unknown) => safeString(step))
        .filter(Boolean);

      const rawTips = Array.isArray(raw.tips) ? raw.tips : [];

      const tips = rawTips
        .slice(0, 3)
        .map((tip: unknown) => safeString(tip))
        .filter(Boolean);

      return {
        id: crypto.randomUUID(),

        title: safeString(raw.title, `Meal idea ${index + 1}`),

        summary: safeString(raw.summary),

        mealType: safeString(raw.mealType, "Any meal"),

        prepMinutes: Math.max(0, safeNumber(raw.prepMinutes)),

        cookMinutes: Math.max(0, safeNumber(raw.cookMinutes)),

        servings: Math.max(1, safeNumber(raw.servings, 2)),

        ingredients,
        instructions,
        tips,
      };
    });
}

// ======================================================
// COMPACT GEMINI INVENTORY
// ======================================================

function createCompactCatalog(products: ProductRow[]): CompactCatalogItem[] {
  const seen = new Set<string>();
  const catalog: CompactCatalogItem[] = [];

  for (const product of products) {
    const key = normalizeText(product.name);

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);

    catalog.push({
      name: product.name,
      category: product.category,
      unit: product.unit,
    });

    if (catalog.length >= MAX_GEMINI_PRODUCTS) {
      break;
    }
  }

  return catalog;
}

// ======================================================
// MATCH PRODUCTS FOR ONE STORE
// ======================================================

function buildShoppingOptions(
  recipe: Recipe,
  stores: StoreRow[],
  products: ProductRow[],
  budget: number | null,
) {
  const options = stores.map((store) => {
    const storeProducts = products.filter(
      (product) => product.store_id === store.id,
    );

    const items = recipe.ingredients.map((ingredient) => {
      const candidates = storeProducts
        .map((product) => ({
          product,
          score: getMatchScore(ingredient.name, product.name),
        }))
        .filter((candidate) => candidate.score >= 0.45)
        .sort((a, b) => b.score - a.score);

      const best = candidates[0]?.product;

      if (!best) {
        return {
          ingredientName: ingredient.name,
          quantity: ingredient.quantity,

          productId: null,
          productName: null,

          unit: null,
          imageUrl: null,

          unitPrice: null,
          stockQty: 0,

          packagesRequired: 0,
          purchaseQuantity: "Not listed",

          lineTotal: 0,
          isAvailable: false,

          note: "Not currently listed by this store.",
        };
      }

      const packagesRequired = getPackagesRequired(
        ingredient.quantity,
        best.unit,
      );

      const stockQty = Math.max(0, safeNumber(best.stock_qty));
      const unitPrice = Math.max(0, safeNumber(best.estimated_price));

      const isAvailable =
        Boolean(best.in_stock) && stockQty >= packagesRequired && unitPrice > 0;

      /*
       * Prices are multiplied by whole seller-listed units.
       * No fractional price is invented.
       */
      const lineTotal = Number((unitPrice * packagesRequired).toFixed(2));

      const purchaseQuantity = getPurchaseQuantity(best.unit, packagesRequired);

      let note = "";

      if (unitPrice <= 0) {
        note = "This product has no valid listed price.";
      } else if (stockQty < packagesRequired) {
        note = `Need ${packagesRequired} unit(s), but only ${stockQty} available.`;
      } else if (!best.in_stock) {
        note = "This product is currently unavailable.";
      } else {
        note = `${packagesRequired} × ${best.unit}`;
      }

      return {
        ingredientName: ingredient.name,
        quantity: ingredient.quantity,

        productId: best.id,
        productName: best.name,

        unit: best.unit,
        imageUrl: best.image_url,

        unitPrice,
        stockQty,

        packagesRequired,
        purchaseQuantity,

        lineTotal,
        isAvailable,

        note,
      };
    });

    const matchedCount = items.filter((item) => item.productId !== null).length;

    const availableCount = items.filter((item) => item.isAvailable).length;

    const totalEstimatedCost = Number(
      items.reduce((total, item) => total + item.lineTotal, 0).toFixed(2),
    );

    const isComplete =
      recipe.ingredients.length > 0 &&
      availableCount === recipe.ingredients.length;

    const isWithinBudget =
      budget === null ? null : isComplete && totalEstimatedCost <= budget;

    return {
      storeId: store.id,
      storeName: store.name,
      barangay: store.barangay,

      isOpen: Boolean(store.is_open),

      totalIngredients: recipe.ingredients.length,
      matchedCount,
      availableCount,

      totalEstimatedCost,

      isComplete,
      isWithinBudget,

      items,
    };
  });

  return options.sort((a, b) => {
    if (a.isComplete !== b.isComplete) {
      return a.isComplete ? -1 : 1;
    }

    if (a.isWithinBudget !== b.isWithinBudget) {
      if (a.isWithinBudget === true) return -1;
      if (b.isWithinBudget === true) return 1;
    }

    if (a.isOpen !== b.isOpen) {
      return a.isOpen ? -1 : 1;
    }

    if (a.availableCount !== b.availableCount) {
      return b.availableCount - a.availableCount;
    }

    return a.totalEstimatedCost - b.totalEstimatedCost;
  });
}

// ======================================================
// PROTEIN DETECTION FOR BUDGET ADJUSTMENT
// ======================================================

const PROTEIN_WORDS =
  /\b(pork|chicken|beef|fish|meat|shrimp|prawn|squid|tilapia|bangus|salmon|tuna|crab|seafood|liempo|pata|kasim|sinigang cut|pork belly)\b/i;

function getProteinSaleIncrement(
  ingredient: RecipeIngredient,
  products: ProductRow[],
): number | null {
  const matchingProducts = products.filter(
    (product) => getMatchScore(ingredient.name, product.name) >= 0.45,
  );

  const proteinProducts = matchingProducts.filter((product) => {
    const category = normalizeText(product.category);
    const productName = normalizeText(product.name);

    return (
      category.includes("meat") ||
      category.includes("seafood") ||
      PROTEIN_WORDS.test(productName)
    );
  });

  const ingredientIsProtein =
    PROTEIN_WORDS.test(ingredient.name) || proteinProducts.length > 0;

  if (!ingredientIsProtein) {
    return null;
  }

  const required = parseMeasure(ingredient.quantity);

  if (!required || required.dimension !== "weight") {
    return null;
  }

  const increments = proteinProducts
    .map((product) => parseMeasure(product.unit))
    .filter(
      (measure): measure is ParsedMeasure =>
        measure !== null && measure.dimension === "weight",
    )
    .map((measure) => measure.amount)
    .filter((amount) => amount > 0);

  if (increments.length === 0) {
    return null;
  }

  /*
   * Use the smallest real selling increment listed by matching stores.
   *
   * For example:
   * 100g is a smaller valid increment than 250g or 1kg.
   */
  return Math.min(...increments);
}

// ======================================================
// CHECK IF ANY STORE CAN COMPLETE THE BUDGET
// ======================================================

function hasCompleteBudgetOption(
  recipe: Recipe,
  stores: StoreRow[],
  products: ProductRow[],
  budget: number,
): boolean {
  const options = buildShoppingOptions(recipe, stores, products, budget);

  return options.some(
    (option) =>
      option.isComplete &&
      option.isWithinBudget === true &&
      option.totalEstimatedCost <= budget,
  );
}

// ======================================================
// ADJUST PROTEIN AMOUNTS TO FIT THE BUDGET
// ======================================================

function optimizeRecipeForBudget(
  recipe: Recipe,
  stores: StoreRow[],
  products: ProductRow[],
  budget: number,
): Recipe {
  const optimized: Recipe = {
    ...recipe,
    ingredients: recipe.ingredients.map((ingredient) => ({
      ...ingredient,
    })),
    budgetAdjusted: false,
    budgetNote: "",
  };

  // First check whether the original recipe already fits.
  if (hasCompleteBudgetOption(optimized, stores, products, budget)) {
    optimized.budgetNote =
      "The original ingredient quantities fit the available budget.";

    return optimized;
  }

  let adjusted = false;

  /*
   * Reduce protein ingredients using actual seller-listed weight
   * increments. Do not invent 50g purchases if the smallest seller
   * increment is 100g.
   */
  for (
    let ingredientIndex = 0;
    ingredientIndex < optimized.ingredients.length;
    ingredientIndex += 1
  ) {
    const ingredient = optimized.ingredients[ingredientIndex];

    const required = parseMeasure(ingredient.quantity);

    if (!required || required.dimension !== "weight") {
      continue;
    }

    const saleIncrement = getProteinSaleIncrement(ingredient, products);

    if (!saleIncrement || saleIncrement <= 0) {
      continue;
    }

    let currentAmount = required.amount;
    let iterations = 0;

    /*
     * Keep at least one whole seller-listed increment.
     *
     * Example:
     * Required: 500g
     * Seller unit: 100g
     *
     * Try:
     * 400g
     * 300g
     * 200g
     * 100g
     */
    while (
      currentAmount - saleIncrement >= saleIncrement - 0.000001 &&
      iterations < 30
    ) {
      currentAmount -= saleIncrement;
      iterations += 1;
      adjusted = true;

      optimized.ingredients[ingredientIndex] = {
        ...ingredient,
        quantity: formatMeasure(currentAmount, required.dimension),
      };

      if (hasCompleteBudgetOption(optimized, stores, products, budget)) {
        optimized.budgetAdjusted = true;

        optimized.budgetNote =
          "Protein portions were adjusted using actual seller-listed weight increments. At least one complete store shopping list now fits your budget.";

        return optimized;
      }
    }
  }

  optimized.budgetAdjusted = adjusted;

  if (adjusted) {
    optimized.budgetNote =
      "Protein quantities were reduced using listed selling increments, but no complete shopping list was found within your budget. Check the available stores or increase your budget slightly.";
  } else {
    optimized.budgetNote =
      "The available sellers do not list a smaller weight increment for the matching protein products. Smaller portions require a seller listing such as 100g or 250g.";
  }

  return optimized;
}

// ======================================================
// GEMINI PROMPT
// ======================================================

function buildPrompt(input: {
  mode: string;
  message: string;
  mealType: string;
  mealDay: string;
  budget: number | null;
  people: number;
  meatPreference: string;
  vegetables: string;
  barangay: string;
  catalog: CompactCatalogItem[];
}): string {
  const inventory = JSON.stringify(input.catalog);

  return `
You are Kusina AI, a friendly Filipino home-cooking assistant
for eMarket in Rodriguez, Rizal, Philippines.

Create practical Filipino or Filipino-friendly home meals.

CUSTOMER REQUEST:
- Mode: ${input.mode}
- Meal: ${input.mealType}
- Day: ${input.mealDay}
- Barangay: ${input.barangay}
- Budget: ${input.budget === null ? "Not specified" : `PHP ${input.budget}`}
- Number of diners: ${input.people}
- Preferred meat: ${input.meatPreference}
- Requested vegetables: ${input.vegetables || "No specific vegetables"}
- Additional request: ${input.message || "Suggest practical meals."}

AVAILABLE MARKETPLACE PRODUCT NAMES AND SELLING UNITS:
${inventory}

IMPORTANT RULES:
- Suggest no more than 2 different meals.
- Prefer suitable ingredients from the supplied product catalog.
- You may include ordinary pantry ingredients that are not listed.
- Never invent store prices, product availability, or stock.
- The server will match ingredients to actual database products.
- Never calculate or state shopping totals.
- Never return product IDs.
- Use realistic ingredient quantities.
- Keep each recipe to 12 ingredients or fewer.
- Keep each recipe to 6 cooking steps or fewer.
- Make instructions simple and beginner-friendly.
- Use metric quantities where practical.
- For pork, chicken, beef, fish, and seafood, use clear weight quantities such as 200 g or 300 g.
- Avoid vague protein quantities such as "as needed".
- For budget requests, prefer economical Filipino meals and modest but reasonable protein portions.
- Do not remove important ingredients just to claim a recipe is cheap.
- Never claim a recipe fits the budget based on guessed prices.
- The server will calculate real prices and available selling increments.

RETURN VALID JSON ONLY, WITHOUT MARKDOWN FENCES.

RETURN THIS JSON STRUCTURE:
{
  "reply": "A short, friendly response to the customer.",
  "recipes": [
    {
      "title": "Recipe name",
      "summary": "Brief description.",
      "mealType": "Breakfast, Lunch, Dinner, or Snack",
      "prepMinutes": 15,
      "cookMinutes": 30,
      "servings": ${input.people},
      "ingredients": [
        {
          "name": "Ingredient name",
          "quantity": "300 g",
          "note": "Optional preparation note"
        }
      ],
      "instructions": [
        "First cooking instruction.",
        "Second cooking instruction."
      ],
      "tips": [
        "Optional practical cooking tip."
      ]
    }
  ]
}

For budget requests, prioritize meals with affordable ingredients
that are commonly sold in the local marketplace.

Do not claim that meals fit the budget until the server has
checked actual store prices, selling increments, and stock.

Return JSON only.
`;
}

// ======================================================
// MAIN SUPABASE EDGE FUNCTION
// ======================================================

Deno.serve(async (request: Request) => {
  const requestId = crypto.randomUUID();
  const requestStarted = Date.now();

  function logStep(label: string, started: number): void {
    console.log(`[Kusina ${requestId}] ${label}: ${Date.now() - started}ms`);
  }

  // ----------------------------------------------------
  // CORS
  // ----------------------------------------------------

  if (request.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders,
    });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    // --------------------------------------------------
    // 1. AUTHENTICATION
    // --------------------------------------------------

    const authorization = request.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse(
        {
          error: "Please sign in to use Kusina AI.",
        },
        401,
      );
    }

    const accessToken = authorization.slice(7).trim();

    // --------------------------------------------------
    // 2. ENVIRONMENT CONFIGURATION
    // --------------------------------------------------

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";

    const publishableKey = getPublishableKey();

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY") ?? "";

    const geminiModel = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";

    if (!supabaseUrl || !publishableKey) {
      console.error(`[Kusina ${requestId}] Missing Supabase configuration.`);

      return jsonResponse(
        {
          error:
            "Supabase configuration is missing. Check your Edge Function environment.",
        },
        500,
      );
    }

    if (!geminiApiKey) {
      console.error(`[Kusina ${requestId}] GEMINI_API_KEY is missing.`);

      return jsonResponse(
        {
          error:
            "Gemini API key is missing. Check your Supabase Function secrets.",
        },
        500,
      );
    }

    // --------------------------------------------------
    // 3. AUTHENTICATED SUPABASE CLIENT
    // --------------------------------------------------

    const supabase = createClient(supabaseUrl, publishableKey, {
      global: {
        headers: {
          Authorization: authorization,
        },
      },

      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const authStarted = Date.now();

    const { data: authData, error: authError } =
      await supabase.auth.getUser(accessToken);

    logStep("Authentication", authStarted);

    if (authError || !authData.user) {
      console.error(
        `[Kusina ${requestId}] Authentication failed:`,
        authError?.message,
      );

      return jsonResponse(
        {
          error: "Your session is invalid or expired. Please sign in again.",
        },
        401,
      );
    }

    // --------------------------------------------------
    // 4. VALIDATE CUSTOMER REQUEST
    // --------------------------------------------------

    let body: Record<string, unknown>;

    try {
      const parsedBody: unknown = await request.json();
      body = getRecord(parsedBody);
    } catch {
      return jsonResponse({ error: "Invalid request body." }, 400);
    }

    const barangay = safeString(body.barangay);
    const mode = safeString(body.mode, "suggest");

    const message = safeString(body.message).slice(0, 400);

    const mealType = safeString(body.mealType, "Any");

    const mealDay = body.mealDay === "Tomorrow" ? "Tomorrow" : "Today";

    const meatPreference = safeString(body.meatPreference, "Any");

    const vegetables = safeString(body.vegetables).slice(0, 200);

    const budgetValue = safeNumber(body.budget, -1);

    const budget =
      budgetValue > 0 && budgetValue <= 100000 ? budgetValue : null;

    const people = Math.min(
      20,
      Math.max(1, Math.floor(safeNumber(body.people, 2))),
    );

    if (!VALID_BARANGAYS.includes(barangay)) {
      return jsonResponse(
        {
          error: "Please select a valid barangay.",
        },
        400,
      );
    }

    if (!["suggest", "budget", "chat"].includes(mode)) {
      return jsonResponse(
        {
          error: "Invalid Kusina AI mode.",
        },
        400,
      );
    }

    if (mode === "budget" && budget === null) {
      return jsonResponse(
        {
          error: "Please provide a valid budget greater than zero.",
        },
        400,
      );
    }

    // --------------------------------------------------
    // 5. FETCH STORES IN SELECTED BARANGAY
    // --------------------------------------------------

    const storesStarted = Date.now();

    const { data: storeRows, error: storeError } = await supabase
      .from("stores")
      .select("id, name, barangay, is_open")
      .eq("barangay", barangay)
      .order("name", { ascending: true })
      .limit(60);

    logStep("Store query", storesStarted);

    if (storeError) {
      console.error(
        `[Kusina ${requestId}] Store query failed:`,
        storeError.message,
      );

      return jsonResponse(
        {
          error:
            "Could not retrieve local stores. Check your Supabase stores SELECT policy.",
        },
        500,
      );
    }

    const stores = (storeRows ?? []) as StoreRow[];

    if (stores.length === 0) {
      return jsonResponse({
        reply:
          `I couldn't find any registered stores in ${barangay} yet. ` +
          "Try selecting another market area.",
        recipes: [],
        inventoryCount: 0,
      });
    }

    // --------------------------------------------------
    // 6. FETCH AVAILABLE PRODUCTS
    // --------------------------------------------------

    const storeIds = stores.map((store) => store.id);

    const productsStarted = Date.now();

    const { data: productRows, error: productError } = await supabase
      .from("products")
      .select(
        "id, store_id, name, category, unit, estimated_price, stock_qty, in_stock, image_url, is_active",
      )
      .in("store_id", storeIds)
      .eq("is_active", true)
      .eq("in_stock", true)
      .gt("stock_qty", 0)
      .order("name", { ascending: true })
      .limit(MAX_PRODUCTS);

    logStep("Product query", productsStarted);

    if (productError) {
      console.error(
        `[Kusina ${requestId}] Product query failed:`,
        productError.message,
      );

      return jsonResponse(
        {
          error:
            "Could not retrieve marketplace inventory. Check your Supabase products SELECT policy.",
        },
        500,
      );
    }

    const products = (productRows ?? []) as ProductRow[];

    // --------------------------------------------------
    // 7. COMPACT GEMINI INVENTORY
    // --------------------------------------------------

    const compactCatalog = createCompactCatalog(products);

    console.log(
      `[Kusina ${requestId}] Stores: ${stores.length}; ` +
        `Products: ${products.length}; ` +
        `Gemini catalog: ${compactCatalog.length}`,
    );

    // --------------------------------------------------
    // 8. BUILD GEMINI PROMPT
    // --------------------------------------------------

    const prompt = buildPrompt({
      mode,
      message,
      mealType,
      mealDay,
      budget,
      people,
      meatPreference,
      vegetables,
      barangay,
      catalog: compactCatalog,
    });

    // --------------------------------------------------
    // 9. CALL GEMINI WITH A TIMEOUT
    // --------------------------------------------------

    const controller = new AbortController();

    const timeoutId = setTimeout(() => {
      controller.abort();
    }, GEMINI_TIMEOUT_MS);

    const geminiStarted = Date.now();

    let geminiResponse: Response;
    let geminiData: any;

    console.log(`[Kusina ${requestId}] Calling Gemini: ${geminiModel}`);

    try {
      geminiResponse = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          geminiModel,
        )}:generateContent`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiApiKey,
          },

          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [{ text: prompt }],
              },
            ],

            generationConfig: {
              maxOutputTokens: 2400,
              responseMimeType: "application/json",

              thinkingConfig: {
                thinkingLevel: "LOW",
              },
            },
          }),

          signal: controller.signal,
        },
      );

      geminiData = await geminiResponse.json();

      logStep("Gemini request", geminiStarted);
    } catch (error) {
      logStep("Gemini failed", geminiStarted);

      const timedOut = controller.signal.aborted;

      console.error(
        `[Kusina ${requestId}] Gemini request failed:`,
        timedOut
          ? "45-second timeout exceeded."
          : error instanceof Error
            ? error.message
            : "Unknown Gemini network error.",
      );

      return jsonResponse(
        {
          error: timedOut
            ? "Gemini took too long to respond. Please try again."
            : "Could not connect to Gemini. Check the API connection and try again.",
        },
        504,
      );
    } finally {
      clearTimeout(timeoutId);
    }

    // --------------------------------------------------
    // 10. CHECK GEMINI HTTP RESPONSE
    // --------------------------------------------------

    if (!geminiResponse.ok) {
      const providerMessage = safeString(
        geminiData?.error?.message,
        `Gemini returned HTTP ${geminiResponse.status}.`,
      );

      console.error(
        `[Kusina ${requestId}] Gemini HTTP ${geminiResponse.status}:`,
        providerMessage,
      );

      if (geminiResponse.status === 429) {
        return jsonResponse(
          {
            error:
              "Gemini's current request quota has been reached. Please try again later.",
          },
          429,
        );
      }

      return jsonResponse(
        {
          error: `Gemini API error (${geminiResponse.status}): ${providerMessage}`,
        },
        502,
      );
    }

    // --------------------------------------------------
    // 11. EXTRACT GEMINI TEXT
    // --------------------------------------------------

    const candidate = geminiData?.candidates?.[0];

    const generatedText = candidate?.content?.parts
      ?.map((part: any) => part?.text ?? "")
      .join("")
      .trim();

    if (!generatedText) {
      const finishReason = safeString(candidate?.finishReason, "Unknown");

      console.error(
        `[Kusina ${requestId}] Gemini returned no text. Finish reason: ${finishReason}`,
      );

      return jsonResponse(
        {
          error: `Gemini did not return a usable recipe. Reason: ${finishReason}. Please try again.`,
        },
        502,
      );
    }

    // --------------------------------------------------
    // 12. PARSE GEMINI JSON
    // --------------------------------------------------

    let parsedValue: unknown;

    try {
      parsedValue = parseGeminiJson(generatedText);
    } catch (error) {
      console.error(
        `[Kusina ${requestId}] JSON parsing failed:`,
        error instanceof Error ? error.message : error,
      );

      return jsonResponse(
        {
          error:
            "Gemini returned an incomplete recipe response. Please try again.",
        },
        502,
      );
    }

    const parsed = getRecord(parsedValue);

    // --------------------------------------------------
    // 13. VALIDATE AND OPTIMIZE RECIPES
    // --------------------------------------------------

    const rawRecipes = Array.isArray(parsed.recipes) ? parsed.recipes : [];

    const sanitizedRecipes = sanitizeRecipes(rawRecipes);

    const recipes = sanitizedRecipes.map((recipe) => {
      let finalRecipe = recipe;

      /*
       * Budget optimization is only applied in budget mode.
       * It uses actual product prices, stock, and sale increments.
       */
      if (mode === "budget" && budget !== null) {
        finalRecipe = optimizeRecipeForBudget(recipe, stores, products, budget);
      }

      const shoppingOptions = buildShoppingOptions(
        finalRecipe,
        stores,
        products,
        budget,
      );

      return {
        ...finalRecipe,
        shoppingOptions,
      };
    });

    // --------------------------------------------------
    // 14. RETURN SUCCESSFUL RESPONSE
    // --------------------------------------------------

    console.log(
      `[Kusina ${requestId}] Completed successfully. ` +
        `Recipes: ${recipes.length}; ` +
        `Total duration: ${Date.now() - requestStarted}ms.`,
    );

    return jsonResponse({
      reply: safeString(
        parsed.reply,
        "Here are some meal ideas based on your local marketplace.",
      ),

      recipes,

      inventoryCount: products.length,
    });
  } catch (error) {
    console.error(
      `[Kusina ${requestId}] Unexpected function error:`,
      error instanceof Error ? (error.stack ?? error.message) : error,
    );

    return jsonResponse(
      {
        error:
          "Something went wrong while preparing your meal suggestions. Please try again.",
      },
      500,
    );
  }
});
