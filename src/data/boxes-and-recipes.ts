export interface BoxHighlight {
  readonly id: string;
  readonly description: string;
  readonly badge: string;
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
  },
  "box-2": {
    id: "box-2",
    description: "Manzanas Fuji, peras conferencia, naranjas de zumo y plátanos.",
    badge: "DESAYUNO",
  },
  "box-3": {
    id: "box-3",
    description: "Zanahorias dulces, remolacha, boniato y fruta de otoño.",
    badge: "TEMPORADA",
  },
  "box-4": {
    id: "box-4",
    description: "Aguacates Hass, mango maduro, papaya y frutos rojos seleccionados.",
    badge: "EXÓTICA",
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
