import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  askKusinaAI,
  KusinaMode,
  KusinaRecipe,
  KusinaResponse,
  KusinaShoppingOption,
} from "../services/kusinaAI";

import { COLORS, RADII } from "./theme";

interface KusinaAIProps {
  visible: boolean;
  customerId: string | null;
  barangay: string;
  onClose: () => void;
  onAddToCart: (productId: number) => void;
}

type MealType = "Any" | "Breakfast" | "Lunch" | "Dinner";

const MEAL_TYPES: MealType[] = ["Any", "Breakfast", "Lunch", "Dinner"];

function formatPeso(value: number): string {
  return `₱${Number(value || 0).toFixed(2)}`;
}

function getRecipeOption(
  recipe: KusinaRecipe,
  selectedStoreId: string,
): KusinaShoppingOption | undefined {
  return (
    recipe.shoppingOptions.find(
      (option) => option.storeId === selectedStoreId,
    ) ?? recipe.shoppingOptions[0]
  );
}

function getSelectionKey(recipeId: string, storeId: string, itemIndex: number) {
  return `${recipeId}:${storeId}:${itemIndex}`;
}

export function KusinaAI({
  visible,
  customerId,
  barangay,
  onClose,
  onAddToCart,
}: KusinaAIProps) {
  const [mode, setMode] = useState<KusinaMode>("suggest");
  const [mealType, setMealType] = useState<MealType>("Any");

  const [budget, setBudget] = useState("300");
  const [people, setPeople] = useState("2");

  const [meatPreference, setMeatPreference] = useState("Any");
  const [vegetables, setVegetables] = useState("");

  const [message, setMessage] = useState("");

  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<KusinaResponse | null>(null);

  const [selectedStoreByRecipe, setSelectedStoreByRecipe] = useState<
    Record<string, string>
  >({});

  const [selectedItems, setSelectedItems] = useState<Record<string, boolean>>(
    {},
  );

  const [addingRecipeId, setAddingRecipeId] = useState<string | null>(null);

  // =========================================
  // RESET WHEN OPENED
  // =========================================

  useEffect(() => {
    if (!visible) return;

    setMode("suggest");
    setMealType("Any");
    setMessage("");
    setResponse(null);
    setSelectedStoreByRecipe({});
    setSelectedItems({});
    setAddingRecipeId(null);
  }, [visible]);

  // =========================================
  // DEFAULT SHOPPING SELECTIONS
  // =========================================

  useEffect(() => {
    if (!response) return;

    const nextStores: Record<string, string> = {};
    const nextItems: Record<string, boolean> = {};

    response.recipes.forEach((recipe) => {
      const defaultOption = recipe.shoppingOptions[0];

      if (!defaultOption) return;

      nextStores[recipe.id] = defaultOption.storeId;

      defaultOption.items.forEach((item, index) => {
        if (item.isAvailable && item.productId !== null) {
          nextItems[getSelectionKey(recipe.id, defaultOption.storeId, index)] =
            true;
        }
      });
    });

    setSelectedStoreByRecipe(nextStores);
    setSelectedItems(nextItems);
  }, [response]);

  const hasRecipes = Boolean(response?.recipes?.length);

  // =========================================
  // INVENTORY SUMMARY
  // =========================================

  const inventoryMessage = useMemo(() => {
    if (!response) return "";

    if (response.inventoryCount === 0) {
      return "There are no active, in-stock products listed in this area yet.";
    }

    return `${response.inventoryCount} in-stock products checked in ${barangay}.`;
  }, [response, barangay]);

  // =========================================
  // ASK KUSINA AI
  // =========================================

  async function handleAskKusina(
    selectedMode: KusinaMode = mode,
    customMessage: string = message,
    selectedMealType: MealType = mealType,
  ) {
    if (!customerId) {
      Alert.alert("Sign In Required", "Please sign in to use Kusina AI.");
      return;
    }

    if (loading) return;

    const parsedBudget = Number(budget.replace(/,/g, ""));
    const parsedPeople = Number(people);

    if (
      selectedMode === "budget" &&
      (!Number.isFinite(parsedBudget) || parsedBudget <= 0)
    ) {
      Alert.alert(
        "Enter Your Budget",
        "Please enter a valid budget greater than zero.",
      );
      return;
    }

    if (
      selectedMode === "budget" &&
      (!Number.isFinite(parsedPeople) || parsedPeople < 1 || parsedPeople > 20)
    ) {
      Alert.alert(
        "Check Number of Diners",
        "Please enter a number from 1 to 20.",
      );
      return;
    }

    if (selectedMode === "chat" && !customMessage.trim()) {
      Alert.alert(
        "Enter Your Question",
        "Write a cooking question before asking Kusina AI.",
      );
      return;
    }

    setMode(selectedMode);
    setLoading(true);
    setResponse(null);
    setSelectedStoreByRecipe({});
    setSelectedItems({});

    try {
      const result = await askKusinaAI({
        barangay,
        mode: selectedMode,
        message: customMessage.trim(),
        mealType: selectedMealType,
        budget: selectedMode === "budget" ? parsedBudget : undefined,
        people: selectedMode === "budget" ? Math.floor(parsedPeople) : 2,
        meatPreference,
        vegetables: vegetables.trim(),
      });

      setResponse(result);
    } catch (error: any) {
      Alert.alert(
        "Kusina AI",
        error?.message || "Could not generate meal suggestions.",
      );
    } finally {
      setLoading(false);
    }
  }

  // =========================================
  // CHANGE STORE FOR A RECIPE
  // =========================================

  function selectShoppingOption(
    recipe: KusinaRecipe,
    option: KusinaShoppingOption,
  ) {
    setSelectedStoreByRecipe((previous) => ({
      ...previous,
      [recipe.id]: option.storeId,
    }));

    setSelectedItems((previous) => {
      const updated = { ...previous };

      Object.keys(updated).forEach((key) => {
        if (key.startsWith(`${recipe.id}:`)) {
          delete updated[key];
        }
      });

      option.items.forEach((item, index) => {
        if (item.isAvailable && item.productId !== null) {
          updated[getSelectionKey(recipe.id, option.storeId, index)] = true;
        }
      });

      return updated;
    });
  }

  // =========================================
  // SELECT OR DESELECT AN INGREDIENT
  // =========================================

  function toggleIngredient(
    recipeId: string,
    storeId: string,
    itemIndex: number,
  ) {
    const key = getSelectionKey(recipeId, storeId, itemIndex);

    setSelectedItems((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));
  }

  // =========================================
  // ADD INGREDIENTS TO CART
  // =========================================

  function addSelectedIngredients(
    recipe: KusinaRecipe,
    option: KusinaShoppingOption,
  ) {
    /*
     * A selected product may require multiple seller-listed units.
     *
     * Example:
     * Pork, 500g required
     * Seller unit: 100g
     * Required cart quantity: 5
     *
     * Aggregate quantities so repeated products are not lost.
     */
    const additions = new Map<number, number>();

    option.items.forEach((item, index) => {
      const key = getSelectionKey(recipe.id, option.storeId, index);

      const selected = Boolean(selectedItems[key]);

      if (!selected || !item.isAvailable || item.productId === null) {
        return;
      }

      const productId = item.productId;

      const unitCount = Math.max(
        1,
        Math.floor(Number(item.packagesRequired) || 1),
      );

      additions.set(productId, (additions.get(productId) || 0) + unitCount);
    });

    if (additions.size === 0) {
      Alert.alert(
        "No Ingredients Selected",
        "Select at least one available ingredient.",
      );
      return;
    }

    const totalUnits = Array.from(additions.values()).reduce(
      (sum, quantity) => sum + quantity,
      0,
    );

    setAddingRecipeId(recipe.id);

    try {
      additions.forEach((quantity, productId) => {
        /*
         * The current App.tsx callback adds one cart unit per call.
         * Calling it repeatedly preserves that interface while correctly
         * adding the number of 100g, 250g, or other listed units required.
         */
        for (let index = 0; index < quantity; index += 1) {
          onAddToCart(productId);
        }
      });

      Alert.alert(
        "Added to Cart",
        `${totalUnits} seller-listed unit(s) from ${option.storeName} were added to your cart.`,
        [
          {
            text: "Continue Shopping",
            onPress: onClose,
          },
        ],
      );
    } catch (error: any) {
      Alert.alert(
        "Could Not Add Ingredients",
        error?.message || "Please try again.",
      );
    } finally {
      setAddingRecipeId(null);
    }
  }

  // =========================================
  // RECIPE CARD
  // =========================================

  function renderRecipe(recipe: KusinaRecipe) {
    const selectedStoreId = selectedStoreByRecipe[recipe.id] ?? "";

    const selectedOption = getRecipeOption(recipe, selectedStoreId);

    const selectedCount = selectedOption
      ? selectedOption.items.filter((item, index) => {
          const key = getSelectionKey(recipe.id, selectedOption.storeId, index);

          return (
            Boolean(selectedItems[key]) &&
            item.isAvailable &&
            item.productId !== null
          );
        }).length
      : 0;

    return (
      <View key={recipe.id} style={styles.recipeCard}>
        {/* RECIPE HEADER */}

        <View style={styles.recipeTop}>
          <View style={styles.recipeIcon}>
            <Text style={styles.recipeIconText}>K</Text>
          </View>

          <View style={styles.recipeHeading}>
            <Text style={styles.recipeTitle}>{recipe.title}</Text>

            <Text style={styles.recipeMeta}>
              {recipe.mealType} • {recipe.prepMinutes} min prep •{" "}
              {recipe.cookMinutes} min cook
            </Text>
          </View>
        </View>

        <Text style={styles.recipeSummary}>{recipe.summary}</Text>

        {/* BUDGET ADJUSTMENT MESSAGE */}

        {mode === "budget" && recipe.budgetNote ? (
          <View
            style={[
              styles.budgetAdjustedBox,
              recipe.budgetAdjusted
                ? styles.budgetAdjustedSuccess
                : styles.budgetAdjustedInfo,
            ]}
          >
            <Text style={styles.budgetAdjustedTitle}>
              {recipe.budgetAdjusted ? "PORTIONS ADJUSTED" : "BUDGET CHECK"}
            </Text>

            <Text style={styles.budgetAdjustedText}>{recipe.budgetNote}</Text>
          </View>
        ) : null}

        {/* RECIPE STATS */}

        <View style={styles.recipeStats}>
          <View style={styles.statPill}>
            <Text style={styles.statText}>{recipe.servings} servings</Text>
          </View>

          <View style={styles.statPill}>
            <Text style={styles.statText}>
              {recipe.ingredients.length} ingredients
            </Text>
          </View>
        </View>

        {/* INGREDIENTS */}

        <Text style={styles.cardSectionTitle}>Ingredients</Text>

        {recipe.ingredients.map((ingredient, index) => (
          <View
            key={`${ingredient.name}-${index}`}
            style={styles.ingredientRow}
          >
            <View style={styles.ingredientBullet} />

            <View style={styles.ingredientTextWrap}>
              <Text style={styles.ingredientName}>{ingredient.name}</Text>

              <Text style={styles.ingredientQuantity}>
                {ingredient.quantity}
                {ingredient.note ? ` • ${ingredient.note}` : ""}
              </Text>
            </View>
          </View>
        ))}

        {/* COOKING STEPS */}

        <Text style={styles.cardSectionTitle}>Cooking steps</Text>

        {recipe.instructions.map((step, index) => (
          <View key={`${recipe.id}-step-${index}`} style={styles.stepRow}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{index + 1}</Text>
            </View>

            <Text style={styles.stepText}>{step}</Text>
          </View>
        ))}

        {/* TIPS */}

        {recipe.tips.length > 0 && (
          <View style={styles.tipsBox}>
            <Text style={styles.tipsTitle}>Kusina tip</Text>

            {recipe.tips.map((tip, index) => (
              <Text key={`${recipe.id}-tip-${index}`} style={styles.tipText}>
                {tip}
              </Text>
            ))}
          </View>
        )}

        <View style={styles.shoppingDivider} />

        {/* SHOPPING OPTIONS */}

        <Text style={styles.cardSectionTitle}>
          Shop ingredients from one store
        </Text>

        {recipe.shoppingOptions.length === 0 ? (
          <Text style={styles.noStoresText}>
            No matching store products were found for this recipe.
          </Text>
        ) : (
          <>
            <Text style={styles.shoppingHint}>
              Choose one store so your ingredients stay together in your
              existing single-store checkout.
            </Text>

            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.storeOptionList}
            >
              {recipe.shoppingOptions.map((option) => {
                const active = option.storeId === selectedStoreId;

                return (
                  <TouchableOpacity
                    key={option.storeId}
                    style={[
                      styles.storeOption,
                      active && styles.storeOptionActive,
                    ]}
                    onPress={() => selectShoppingOption(recipe, option)}
                    activeOpacity={0.85}
                  >
                    <Text
                      style={[
                        styles.storeOptionName,
                        active && styles.storeOptionNameActive,
                      ]}
                      numberOfLines={1}
                    >
                      {option.storeName}
                    </Text>

                    <Text
                      style={[
                        styles.storeOptionMeta,
                        active && styles.storeOptionMetaActive,
                      ]}
                    >
                      {option.availableCount}/{option.totalIngredients}{" "}
                      available
                    </Text>

                    <Text
                      style={[
                        styles.storeOptionPrice,
                        active && styles.storeOptionPriceActive,
                      ]}
                    >
                      {formatPeso(option.totalEstimatedCost)}
                    </Text>

                    {option.isWithinBudget === true && (
                      <Text style={styles.storeFitsText}>WITHIN BUDGET</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* SELECTED STORE SHOPPING LIST */}

            {selectedOption && (
              <View style={styles.shoppingList}>
                <View style={styles.selectedStoreHeader}>
                  <View style={styles.selectedStoreInfo}>
                    <Text style={styles.selectedStoreTitle}>
                      {selectedOption.storeName}
                    </Text>

                    <Text style={styles.selectedStoreBarangay}>
                      {selectedOption.barangay}
                      {selectedOption.isOpen
                        ? " • Listed as open"
                        : " • Listed as closed"}
                    </Text>
                  </View>

                  <View style={styles.selectedStorePriceWrap}>
                    <Text style={styles.estimatedTotal}>
                      {formatPeso(selectedOption.totalEstimatedCost)}
                    </Text>

                    {selectedOption.isComplete && (
                      <Text
                        style={[
                          styles.budgetStatus,
                          selectedOption.isWithinBudget
                            ? styles.budgetStatusGood
                            : styles.budgetStatusOver,
                        ]}
                      >
                        {selectedOption.isWithinBudget
                          ? "WITHIN BUDGET"
                          : "OVER BUDGET"}
                      </Text>
                    )}

                    {!selectedOption.isComplete && (
                      <Text style={styles.incompleteStatus}>
                        INCOMPLETE LIST
                      </Text>
                    )}
                  </View>
                </View>

                <Text style={styles.costDisclaimer}>
                  Estimated total using the store's listed unit prices. Missing
                  products are not included. Check stock before placing your
                  order.
                </Text>

                {/* FLEXIBLE WEIGHT EXPLANATION */}

                <View style={styles.weightInfo}>
                  <Text style={styles.weightInfoTitle}>
                    Understanding weight quantities
                  </Text>

                  <Text style={styles.weightInfoText}>
                    Kusina AI uses the seller's actual selling unit. For
                    example, 5 units of 100g equals 500g. A product listed as
                    1kg must still be bought as one full kilogram.
                  </Text>
                </View>

                {/* SHOPPING ITEMS */}

                {selectedOption.items.map((item, index) => {
                  const key = getSelectionKey(
                    recipe.id,
                    selectedOption.storeId,
                    index,
                  );

                  const checked = Boolean(selectedItems[key]);

                  const canSelect = item.isAvailable && item.productId !== null;

                  return (
                    <TouchableOpacity
                      key={`${recipe.id}-shopping-${index}`}
                      style={[
                        styles.shoppingItem,
                        !canSelect && styles.shoppingItemDisabled,
                      ]}
                      disabled={!canSelect}
                      onPress={() =>
                        toggleIngredient(
                          recipe.id,
                          selectedOption.storeId,
                          index,
                        )
                      }
                      activeOpacity={0.8}
                    >
                      {/* CHECKBOX */}

                      <View
                        style={[
                          styles.checkbox,
                          checked && styles.checkboxChecked,
                          !canSelect && styles.checkboxDisabled,
                        ]}
                      >
                        {checked && <Text style={styles.checkmark}>✓</Text>}
                      </View>

                      {/* PRODUCT IMAGE */}

                      {item.imageUrl ? (
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={styles.productImage}
                        />
                      ) : (
                        <View style={styles.productImagePlaceholder}>
                          <Text style={styles.productImagePlaceholderText}>
                            {item.productName?.charAt(0).toUpperCase() ?? "—"}
                          </Text>
                        </View>
                      )}

                      {/* PRODUCT DETAILS */}

                      <View style={styles.shoppingItemDetails}>
                        <Text style={styles.shoppingIngredient}>
                          {item.ingredientName}
                        </Text>

                        <Text style={styles.shoppingProduct}>
                          {item.productName
                            ? `${item.productName} • ${item.unit}`
                            : item.note}
                        </Text>

                        {item.productId !== null && (
                          <Text style={styles.shoppingQuantity}>
                            Need: {item.quantity}
                          </Text>
                        )}

                        {item.productId !== null && (
                          <Text style={styles.purchaseQuantity}>
                            Buy: {item.purchaseQuantity}
                          </Text>
                        )}

                        {!canSelect && (
                          <Text style={styles.unavailableText}>
                            {item.note}
                          </Text>
                        )}
                      </View>

                      {/* PRICE */}

                      <View style={styles.shoppingPriceWrap}>
                        {item.productId !== null ? (
                          <Text style={styles.shoppingPrice}>
                            {formatPeso(item.lineTotal)}
                          </Text>
                        ) : (
                          <Text style={styles.missingPrice}>—</Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}

                {/* ADD TO CART */}

                <TouchableOpacity
                  style={[
                    styles.addIngredientsButton,
                    selectedCount === 0 && styles.addIngredientsDisabled,
                  ]}
                  disabled={selectedCount === 0 || addingRecipeId === recipe.id}
                  onPress={() => addSelectedIngredients(recipe, selectedOption)}
                  activeOpacity={0.85}
                >
                  {addingRecipeId === recipe.id ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.addIngredientsText}>
                      Add {selectedCount} selected ingredient(s) to cart
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </View>
    );
  }

  // =========================================
  // MAIN SCREEN
  // =========================================

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "fullScreen" : undefined}
      transparent={false}
      statusBarTranslucent={false}
      onRequestClose={onClose}
    >
      <View style={styles.modalRoot}>
        <StatusBar barStyle="dark-content" />

        <KeyboardAvoidingView
          style={styles.screen}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={0}
        >
          {/* HEADER */}

          <View style={styles.header}>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Close Kusina AI"
            >
              <Text style={styles.closeButtonText}>‹</Text>
            </TouchableOpacity>

            <View style={styles.headerTitleWrap}>
              <Text style={styles.headerEyebrow}>EMARKET SMART KITCHEN</Text>

              <Text style={styles.headerTitle}>Kusina AI</Text>
            </View>

            <View style={styles.headerMark}>
              <Text style={styles.headerMarkText}>K</Text>
            </View>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            {!customerId ? (
              <View style={styles.signInCard}>
                <Text style={styles.signInTitle}>Sign in to cook smarter.</Text>

                <Text style={styles.signInText}>
                  Kusina AI uses your local marketplace inventory to suggest
                  meals and prepare shopping lists.
                </Text>
              </View>
            ) : (
              <>
                {/* WELCOME */}

                <View style={styles.welcomeCard}>
                  <Text style={styles.welcomeEyebrow}>
                    YOUR LOCAL MEAL ASSISTANT
                  </Text>

                  <Text style={styles.welcomeTitle}>
                    What are we cooking today?
                  </Text>

                  <Text style={styles.welcomeDescription}>
                    I can suggest Filipino meals, help plan your budget, and
                    match ingredients with stores in {barangay}.
                  </Text>

                  <View style={styles.locationTag}>
                    <Text style={styles.locationTagText}>
                      {barangay}, Rodriguez
                    </Text>
                  </View>
                </View>

                {/* MODE SELECTION */}

                <Text style={styles.sectionHeading}>Choose what you need</Text>

                <View style={styles.modeRow}>
                  <TouchableOpacity
                    style={[
                      styles.modeButton,
                      mode === "suggest" && styles.modeButtonActive,
                    ]}
                    onPress={() => setMode("suggest")}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: mode === "suggest" }}
                  >
                    <Text
                      style={[
                        styles.modeButtonText,
                        mode === "suggest" && styles.modeButtonTextActive,
                      ]}
                    >
                      Meal ideas
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.modeButton,
                      mode === "budget" && styles.modeButtonActive,
                    ]}
                    onPress={() => setMode("budget")}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: mode === "budget" }}
                  >
                    <Text
                      style={[
                        styles.modeButtonText,
                        mode === "budget" && styles.modeButtonTextActive,
                      ]}
                    >
                      Budget planner
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.modeButton,
                      mode === "chat" && styles.modeButtonActive,
                    ]}
                    onPress={() => setMode("chat")}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: mode === "chat" }}
                  >
                    <Text
                      style={[
                        styles.modeButtonText,
                        mode === "chat" && styles.modeButtonTextActive,
                      ]}
                    >
                      Ask Kusina
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* MEAL SCHEDULE */}

                <Text style={styles.fieldLabel}>Meal schedule</Text>

                <View style={styles.mealTypeRow}>
                  {MEAL_TYPES.map((item) => (
                    <TouchableOpacity
                      key={item}
                      style={[
                        styles.mealTypeChip,
                        mealType === item && styles.mealTypeChipActive,
                      ]}
                      onPress={() => setMealType(item)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.mealTypeText,
                          mealType === item && styles.mealTypeTextActive,
                        ]}
                      >
                        {item}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* BUDGET PLANNER FORM */}

                {mode === "budget" && (
                  <View style={styles.budgetCard}>
                    <Text style={styles.budgetCardTitle}>
                      Plan meals around your money
                    </Text>

                    <Text style={styles.budgetCardDescription}>
                      Kusina AI checks actual marketplace prices and available
                      stock. It can also reduce measurable meat portions to find
                      a more affordable option.
                    </Text>

                    <Text style={styles.fieldLabel}>Available budget</Text>

                    <View style={styles.inputWrap}>
                      <Text style={styles.inputPrefix}>₱</Text>

                      <TextInput
                        style={styles.fieldInput}
                        value={budget}
                        onChangeText={setBudget}
                        keyboardType="numeric"
                        placeholder="300"
                        placeholderTextColor={COLORS.textMuted}
                      />
                    </View>

                    <Text style={styles.fieldLabel}>Number of diners</Text>

                    <TextInput
                      style={styles.textInput}
                      value={people}
                      onChangeText={setPeople}
                      keyboardType="number-pad"
                      placeholder="2"
                      placeholderTextColor={COLORS.textMuted}
                    />

                    <Text style={styles.fieldLabel}>Preferred meat</Text>

                    <View style={styles.meatRow}>
                      {["Any", "Chicken", "Pork", "Beef", "Fish"].map(
                        (item) => (
                          <TouchableOpacity
                            key={item}
                            style={[
                              styles.meatChip,
                              meatPreference === item && styles.meatChipActive,
                            ]}
                            onPress={() => setMeatPreference(item)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.meatChipText,
                                meatPreference === item &&
                                  styles.meatChipTextActive,
                              ]}
                            >
                              {item}
                            </Text>
                          </TouchableOpacity>
                        ),
                      )}
                    </View>

                    <Text style={styles.fieldLabel}>
                      Vegetables you want to use
                    </Text>

                    <TextInput
                      style={styles.textInput}
                      value={vegetables}
                      onChangeText={setVegetables}
                      placeholder="Example: cabbage, carrots, beans"
                      placeholderTextColor={COLORS.textMuted}
                    />

                    <View style={styles.budgetHelper}>
                      <Text style={styles.budgetHelperTitle}>
                        Smaller meat portions
                      </Text>

                      <Text style={styles.budgetHelperText}>
                        For example, a seller can list pork in 100g portions.
                        Kusina AI can then calculate whether 200g, 300g, or
                        another available amount fits your budget.
                      </Text>
                    </View>
                  </View>
                )}

                {/* CHAT FORM */}

                {mode === "chat" && (
                  <View style={styles.chatPromptCard}>
                    <Text style={styles.fieldLabel}>Ask Kusina AI</Text>

                    <TextInput
                      style={[styles.textInput, styles.messageInput]}
                      value={message}
                      onChangeText={setMessage}
                      placeholder="Example: What can I cook with pork and vegetables?"
                      placeholderTextColor={COLORS.textMuted}
                      multiline
                      textAlignVertical="top"
                    />
                  </View>
                )}

                {/* QUICK SUGGESTIONS */}

                {mode === "suggest" && (
                  <View style={styles.quickPromptCard}>
                    <Text style={styles.quickPromptTitle}>
                      Quick suggestions
                    </Text>

                    <View style={styles.quickPromptRow}>
                      <TouchableOpacity
                        style={styles.quickPrompt}
                        onPress={() => {
                          setMealType("Breakfast");

                          void handleAskKusina(
                            "suggest",
                            "Suggest breakfast meals.",
                            "Breakfast",
                          );
                        }}
                      >
                        <Text style={styles.quickPromptText}>Breakfast</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.quickPrompt}
                        onPress={() => {
                          setMealType("Lunch");

                          void handleAskKusina(
                            "suggest",
                            "Suggest lunch meals.",
                            "Lunch",
                          );
                        }}
                      >
                        <Text style={styles.quickPromptText}>Lunch</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.quickPrompt}
                        onPress={() => {
                          setMealType("Dinner");

                          void handleAskKusina(
                            "suggest",
                            "Suggest dinner meals.",
                            "Dinner",
                          );
                        }}
                      >
                        <Text style={styles.quickPromptText}>Dinner</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* GENERATE BUTTON */}

                <TouchableOpacity
                  style={[
                    styles.generateButton,
                    loading && styles.generateButtonDisabled,
                  ]}
                  disabled={loading}
                  onPress={() =>
                    handleAskKusina(mode, mode === "chat" ? message : "")
                  }
                  activeOpacity={0.85}
                >
                  {loading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.generateButtonText}>
                      {mode === "budget"
                        ? "Plan Meals Within My Budget"
                        : mode === "chat"
                          ? "Ask Kusina AI"
                          : "Suggest Meals"}
                    </Text>
                  )}
                </TouchableOpacity>

                {/* LOADING */}

                {loading && (
                  <View style={styles.loadingCard}>
                    <ActivityIndicator size="small" color={COLORS.green} />

                    <Text style={styles.loadingText}>
                      Checking actual store prices, stock, and preparing your
                      meal ideas...
                    </Text>
                  </View>
                )}

                {/* RESPONSE */}

                {response && (
                  <View style={styles.responseSection}>
                    <Text style={styles.sectionHeading}>Kusina AI says</Text>

                    <View style={styles.replyCard}>
                      <Text style={styles.replyText}>{response.reply}</Text>

                      <Text style={styles.inventoryText}>
                        {inventoryMessage}
                      </Text>
                    </View>

                    {!hasRecipes ? (
                      <View style={styles.emptyResults}>
                        <Text style={styles.emptyResultsTitle}>
                          No meal suggestions yet
                        </Text>

                        <Text style={styles.emptyResultsText}>
                          Try another meal schedule or market area.
                        </Text>
                      </View>
                    ) : (
                      <>
                        <Text style={styles.sectionHeading}>
                          Recommended meals
                        </Text>

                        {response.recipes.map(renderRecipe)}
                      </>
                    )}
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  // The Modal owns its own native window. Explicit sizing prevents the
  // content from collapsing to the top of the phone on Android.
  modalRoot: {
    flex: 1,
    width: "100%",
    height: "100%",
    minHeight: 0,
    backgroundColor: COLORS.background,
  },

  screen: {
    flex: 1,
    width: "100%",
    height: "100%",
    minHeight: 0,
    backgroundColor: COLORS.background,
  },

  header: {
    minHeight: 70,
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: COLORS.surface,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  closeButton: {
    width: 43,
    height: 43,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8F4EC",
  },

  closeButtonText: {
    color: COLORS.primary,
    fontSize: 30,
    lineHeight: 33,
    fontWeight: "700",
  },

  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
    marginLeft: 12,
  },

  headerEyebrow: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.3,
  },

  headerTitle: {
    color: COLORS.primary,
    fontSize: 21,
    fontWeight: "900",
    marginTop: 2,
  },

  headerMark: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  headerMarkText: {
    color: "#FFFFFF",
    fontWeight: "900",
    fontSize: 19,
  },

  scroll: {
    flex: 1,
    minHeight: 0,
    width: "100%",
  },

  content: {
    flexGrow: 1,
    width: "100%",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 48,
  },

  // SIGN IN

  signInCard: {
    padding: 23,
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  signInTitle: {
    color: COLORS.primary,
    fontSize: 22,
    fontWeight: "900",
  },

  signInText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 9,
  },

  // WELCOME

  welcomeCard: {
    padding: 20,
    borderRadius: 20,
    backgroundColor: COLORS.primary,
    overflow: "hidden",
  },

  welcomeEyebrow: {
    color: "#B9DCC3",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },

  welcomeTitle: {
    color: "#FFFFFF",
    fontSize: 25,
    lineHeight: 32,
    fontWeight: "900",
    marginTop: 10,
  },

  welcomeDescription: {
    color: "#E1EFE5",
    fontSize: 14,
    lineHeight: 21,
    marginTop: 9,
  },

  locationTag: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 30,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 15,
  },

  locationTagText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  // SECTION

  sectionHeading: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: "900",
    marginTop: 23,
    marginBottom: 11,
  },

  // MODE SELECTOR

  modeRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 7,
  },

  modeButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 49,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: "center",
    alignItems: "center",
  },

  modeButtonActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },

  modeButtonText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
    textAlign: "center",
  },

  modeButtonTextActive: {
    color: "#FFFFFF",
  },

  // LABELS

  fieldLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 17,
    marginBottom: 8,
  },

  // MEAL TYPE

  mealTypeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  mealTypeChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  mealTypeChipActive: {
    backgroundColor: "#E8F4EC",
    borderColor: COLORS.green,
  },

  mealTypeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "800",
  },

  mealTypeTextActive: {
    color: COLORS.primary,
  },

  // BUDGET CARD

  budgetCard: {
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  budgetCardTitle: {
    color: COLORS.primary,
    fontSize: 18,
    fontWeight: "900",
  },

  budgetCardDescription: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
  },

  inputWrap: {
    minHeight: 49,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 13,
    backgroundColor: COLORS.background,
  },

  inputPrefix: {
    color: COLORS.primary,
    fontSize: 18,
    fontWeight: "900",
    marginRight: 9,
  },

  fieldInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "800",
    paddingVertical: 10,
  },

  textInput: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: COLORS.text,
    fontSize: 14,
  },

  meatRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  meatChip: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },

  meatChipActive: {
    borderColor: COLORS.green,
    backgroundColor: "#E8F4EC",
  },

  meatChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: "800",
  },

  meatChipTextActive: {
    color: COLORS.primary,
  },

  budgetHelper: {
    marginTop: 16,
    padding: 13,
    borderRadius: 12,
    backgroundColor: "#FFF2DF",
    borderWidth: 1,
    borderColor: "#F0DAB8",
  },

  budgetHelperTitle: {
    color: "#80501D",
    fontSize: 13,
    fontWeight: "900",
  },

  budgetHelperText: {
    color: "#765625",
    fontSize: 12,
    lineHeight: 19,
    marginTop: 5,
  },

  // CHAT

  chatPromptCard: {
    padding: 15,
    marginTop: 16,
    borderRadius: 15,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  messageInput: {
    minHeight: 100,
    textAlignVertical: "top",
  },

  // QUICK PROMPTS

  quickPromptCard: {
    padding: 15,
    marginTop: 16,
    borderRadius: 15,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  quickPromptTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 11,
  },

  quickPromptRow: {
    flexDirection: "row",
    gap: 8,
  },

  quickPrompt: {
    flex: 1,
    minHeight: 43,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8F4EC",
  },

  quickPromptText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "900",
  },

  // GENERATE BUTTON

  generateButton: {
    minHeight: 54,
    paddingHorizontal: 15,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    marginTop: 18,
  },

  generateButtonDisabled: {
    opacity: 0.65,
  },

  generateButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
  },

  // LOADING

  loadingCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    padding: 15,
    gap: 10,
  },

  loadingText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },

  // RESPONSE

  responseSection: {
    marginTop: 8,
  },

  replyCard: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  replyText: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 22,
  },

  inventoryText: {
    color: COLORS.green,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "800",
    marginTop: 10,
  },

  emptyResults: {
    padding: 21,
    marginTop: 10,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    alignItems: "center",
  },

  emptyResultsTitle: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 16,
  },

  emptyResultsText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    textAlign: "center",
  },

  // RECIPE CARD

  recipeCard: {
    padding: 15,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
  },

  recipeTop: {
    flexDirection: "row",
    alignItems: "center",
  },

  recipeIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: "#E8F4EC",
    alignItems: "center",
    justifyContent: "center",
  },

  recipeIconText: {
    color: COLORS.primary,
    fontSize: 19,
    fontWeight: "900",
  },

  recipeHeading: {
    flex: 1,
    marginLeft: 11,
  },

  recipeTitle: {
    color: COLORS.primary,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: "900",
  },

  recipeMeta: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 5,
  },

  recipeSummary: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 12,
  },

  // BUDGET ADJUSTMENT RESULT

  budgetAdjustedBox: {
    padding: 13,
    marginTop: 13,
    borderRadius: 12,
    borderWidth: 1,
  },

  budgetAdjustedSuccess: {
    backgroundColor: "#E8F4EC",
    borderColor: "#C8E2CF",
  },

  budgetAdjustedInfo: {
    backgroundColor: "#F1F4EF",
    borderColor: COLORS.border,
  },

  budgetAdjustedTitle: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.5,
  },

  budgetAdjustedText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 5,
  },

  // RECIPE STATS

  recipeStats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },

  statPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: "#F1F4EF",
    borderRadius: 20,
  },

  statText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: "800",
  },

  // RECIPE SECTIONS

  cardSectionTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
    marginTop: 18,
    marginBottom: 10,
  },

  // INGREDIENTS

  ingredientRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 7,
  },

  ingredientBullet: {
    width: 7,
    height: 7,
    marginTop: 7,
    borderRadius: 4,
    backgroundColor: COLORS.green,
    marginRight: 10,
  },

  ingredientTextWrap: {
    flex: 1,
  },

  ingredientName: {
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "800",
  },

  ingredientQuantity: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 3,
  },

  // COOKING STEPS

  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 11,
  },

  stepNumber: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E8F4EC",
    marginRight: 10,
  },

  stepNumberText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "900",
  },

  stepText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 21,
    paddingTop: 2,
  },

  // TIPS

  tipsBox: {
    padding: 13,
    marginTop: 10,
    borderRadius: 11,
    backgroundColor: "#FFF2DF",
  },

  tipsTitle: {
    color: "#885A16",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 5,
  },

  tipText: {
    color: "#765625",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },

  // SHOPPING

  shoppingDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginTop: 18,
  },

  shoppingHint: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 11,
  },

  storeOptionList: {
    gap: 9,
    paddingBottom: 5,
  },

  storeOption: {
    width: 155,
    padding: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },

  storeOptionActive: {
    borderColor: COLORS.primary,
    backgroundColor: "#E8F4EC",
  },

  storeOptionName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "900",
  },

  storeOptionNameActive: {
    color: COLORS.primary,
  },

  storeOptionMeta: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 6,
  },

  storeOptionMetaActive: {
    color: COLORS.green,
  },

  storeOptionPrice: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "900",
    marginTop: 7,
  },

  storeOptionPriceActive: {
    color: COLORS.primary,
  },

  storeFitsText: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "900",
    marginTop: 7,
  },

  // SELECTED STORE

  shoppingList: {
    marginTop: 13,
    padding: 12,
    borderRadius: 13,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  selectedStoreHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },

  selectedStoreInfo: {
    flex: 1,
    minWidth: 0,
  },

  selectedStoreTitle: {
    color: COLORS.primary,
    fontSize: 15,
    fontWeight: "900",
  },

  selectedStoreBarangay: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 4,
  },

  selectedStorePriceWrap: {
    alignItems: "flex-end",
  },

  estimatedTotal: {
    color: COLORS.primary,
    fontSize: 19,
    fontWeight: "900",
  },

  budgetStatus: {
    fontSize: 9,
    fontWeight: "900",
    marginTop: 5,
  },

  budgetStatusGood: {
    color: COLORS.green,
  },

  budgetStatusOver: {
    color: COLORS.danger,
  },

  incompleteStatus: {
    color: COLORS.textSecondary,
    fontSize: 9,
    fontWeight: "900",
    marginTop: 5,
  },

  costDisclaimer: {
    color: COLORS.textMuted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 9,
    marginBottom: 8,
  },

  // WEIGHT INFORMATION

  weightInfo: {
    padding: 11,
    borderRadius: 10,
    backgroundColor: "#E8F4EC",
    marginBottom: 9,
  },

  weightInfoTitle: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: "900",
  },

  weightInfoText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 4,
  },

  // SHOPPING ROW

  shoppingItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },

  shoppingItemDisabled: {
    opacity: 0.55,
  },

  checkbox: {
    width: 21,
    height: 21,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: COLORS.borderDark,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },

  checkboxChecked: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },

  checkboxDisabled: {
    backgroundColor: "#E6EAE5",
  },

  checkmark: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },

  productImage: {
    width: 45,
    height: 45,
    borderRadius: 8,
    backgroundColor: "#E8EDE7",
  },

  productImagePlaceholder: {
    width: 45,
    height: 45,
    borderRadius: 8,
    backgroundColor: "#E8F4EC",
    alignItems: "center",
    justifyContent: "center",
  },

  productImagePlaceholderText: {
    color: COLORS.primary,
    fontSize: 15,
    fontWeight: "900",
  },

  shoppingItemDetails: {
    flex: 1,
    marginLeft: 9,
    minWidth: 0,
  },

  shoppingIngredient: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "900",
  },

  shoppingProduct: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },

  shoppingQuantity: {
    color: COLORS.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },

  purchaseQuantity: {
    color: COLORS.green,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "900",
    marginTop: 3,
  },

  unavailableText: {
    color: COLORS.danger,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },

  shoppingPriceWrap: {
    alignItems: "flex-end",
    marginLeft: 5,
  },

  shoppingPrice: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "900",
  },

  missingPrice: {
    color: COLORS.textMuted,
    fontSize: 12,
  },

  // ADD TO CART

  addIngredientsButton: {
    minHeight: 49,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 13,
  },

  addIngredientsDisabled: {
    opacity: 0.45,
  },

  addIngredientsText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },

  noStoresText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
});
