export interface BoxContentItem {
  readonly name: string;
  readonly baseGrams: number;
}

export interface BoxHighlight {
  readonly id: string;
  readonly description: string;
  readonly badge: string;
  readonly baseWeightKg: number;
  readonly contents: readonly BoxContentItem[];
}

export function formatWeight(grams: number): string {
  if (grams >= 1000) {
    const kg = grams / 1000;
    return `${Number.isInteger(kg) ? kg : kg.toFixed(1).replace(".", ",")} kg`;
  }
  return `${Math.round(grams)} g`;
}

export function formatPricePerKg(priceCents: number, weightKg: number): string {
  if (!weightKg || weightKg <= 0) return "";
  const centsPerKg = Math.round(priceCents / weightKg);
  const eur = (centsPerKg / 100).toFixed(2).replace(".", ",");
  return `${eur} €/kg`;
}

export function getScaledBoxContents(
  boxId: string,
  householdSize: "1-2" | "3-4" | "5+" = "1-2"
): {
  totalWeightKg: number;
  totalWeightLabel: string;
  items: ReadonlyArray<{ name: string; weightLabel: string }>;
} {
  const box = BOX_HIGHLIGHTS[boxId];
  if (!box) {
    return { totalWeightKg: 4, totalWeightLabel: "4 kg", items: [] };
  }
  const factor = householdSize === "3-4" ? 1.5 : householdSize === "5+" ? 2 : 1;
  const totalWeightKg = box.baseWeightKg * factor;
  return {
    totalWeightKg,
    totalWeightLabel: formatWeight(totalWeightKg * 1000),
    items: box.contents.map((item) => ({
      name: item.name,
      weightLabel: formatWeight(item.baseGrams * factor),
    })),
  };
}

export interface RecipeCardData {
  readonly productId: string;
  readonly title: string;
  readonly description: string;
  readonly prepTime: string;
  readonly kcal: string;
  readonly servings: string;
  readonly tags: readonly string[];
  readonly image: string;
}

export const BOX_HIGHLIGHTS: Record<string, BoxHighlight> = {
  "box-1": {
    id: "box-1",
    description: "Tomates reliquia, rúcula baby, aguacate y fruta fresca de temporada.",
    badge: "MÁS VENDIDA",
    baseWeightKg: 4,
    contents: [
      { name: "Tomate Rama / Reliquia", baseGrams: 1200 },
      { name: "Aguacate Hass", baseGrams: 600 },
      { name: "Rúcula baby y brotes", baseGrams: 300 },
      { name: "Pepino del huerto", baseGrams: 700 },
      { name: "Manzana y fruta de temporada", baseGrams: 1200 },
    ],
  },
  "box-2": {
    id: "box-2",
    description: "Manzanas Fuji, peras conferencia, naranjas de zumo y plátanos.",
    badge: "DESAYUNO",
    baseWeightKg: 4.5,
    contents: [
      { name: "Naranja de zumo", baseGrams: 1500 },
      { name: "Plátano de Canarias", baseGrams: 1000 },
      { name: "Manzana Fuji / Roja", baseGrams: 1000 },
      { name: "Pera Conferencia", baseGrams: 750 },
      { name: "Kiwi verde", baseGrams: 250 },
    ],
  },
  "box-3": {
    id: "box-3",
    description: "Zanahorias dulces, remolacha, boniato y fruta de otoño.",
    badge: "TEMPORADA",
    baseWeightKg: 5,
    contents: [
      { name: "Patata y boniato dulce", baseGrams: 1800 },
      { name: "Zanahoria fresca", baseGrams: 1000 },
      { name: "Remolacha y calabaza", baseGrams: 1000 },
      { name: "Pera y manzana de temporada", baseGrams: 1200 },
    ],
  },
  "box-4": {
    id: "box-4",
    description: "Aguacates Hass, mango maduro, papaya y frutos rojos seleccionados.",
    badge: "EXÓTICA",
    baseWeightKg: 3.5,
    contents: [
      { name: "Mango maduro", baseGrams: 900 },
      { name: "Papaya dulce", baseGrams: 800 },
      { name: "Aguacate Hass", baseGrams: 700 },
      { name: "Piña tropical", baseGrams: 700 },
      { name: "Fresón y frutos rojos", baseGrams: 400 },
    ],
  },
};

export const RECIPES_DATA: readonly RecipeCardData[] = [
  {
    productId: "recipe-1",
    title: "Bowl Mediterráneo Vital",
    description:
      "Explosión de frescura con tomate rama, pepino del huerto, aguacate y aderezo cítrico.",
    prepTime: "15 min",
    kcal: "340 kcal",
    servings: "2 pers",
    tags: ["VEGANO", "LITE"],
    image: "https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=800&q=80",
  },
  {
    productId: "recipe-2",
    title: "Salmón al Vapor Cítrico",
    description:
      "Acompañado de espárragos trigueros frescos y reducción de naranja y limón de huerta.",
    prepTime: "25 min",
    kcal: "450 kcal",
    servings: "1 pers",
    tags: ["KETO", "PROTEICO"],
    image: "https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=800&q=80",
  },
  {
    productId: "recipe-3",
    title: "Pimientos Rellenos de Quinoa",
    description:
      "Pimientos rojos dulces rellenos de verduras asadas, tomate cherry y hierbas frescas.",
    prepTime: "40 min",
    kcal: "290 kcal",
    servings: "4 pers",
    tags: ["VEGANO", "FIBRA"],
    image: "https://images.unsplash.com/photo-1563379926898-05f4575a45d8?w=800&q=80",
  },
  {
    productId: "recipe-4",
    title: "Super Ensalada Verde",
    description:
      "Espinacas tiernas, rúcula, pepino crujiente y manzana verde con toque de limón.",
    prepTime: "10 min",
    kcal: "210 kcal",
    servings: "2 pers",
    tags: ["DETOX", "CRUDO"],
    image: "https://images.unsplash.com/photo-1547592166-23ac45744acd?w=800&q=80",
  },
  {
    productId: "recipe-5",
    title: "Tofu Buddha Zen",
    description:
      "Base equilibrada con boniato asado, zanahoria rallada, lombarda y aguacate cremoso.",
    prepTime: "20 min",
    kcal: "380 kcal",
    servings: "1 pers",
    tags: ["VEGANO", "ZEN"],
    image: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&q=80",
  },
  {
    productId: "recipe-6",
    title: "Zoodles al Pesto Fresco",
    description:
      "Espaguetis de calabacín con tomates cherry, albahaca fresca y piñones tostados.",
    prepTime: "20 min",
    kcal: "320 kcal",
    servings: "2 pers",
    tags: ["KETO", "LIGERO"],
    image: "https://images.unsplash.com/photo-1550989460-0adf9ea622e2?w=800&q=80",
  },
] as const;
