export type ProductCategory = "frutas" | "verduras" | "cajas" | "packs-recetas";
export type UnitType = "kg" | "unit" | "box" | "bunch";

export interface Product {
  readonly id: string;
  readonly name: string;
  readonly priceCents: number;
  readonly category: ProductCategory;
  readonly unit: UnitType;
  readonly image: string;
  readonly inStock: boolean;
}

export const CATALOG: readonly Product[] = [
  {
    "id": "box-1",
    "name": "Caja Ensalada Real",
    "priceCents": 2490,
    "category": "cajas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=800&q=80",
    "inStock": true
  },
  {
    "id": "box-2",
    "name": "Pack Desayuno Vital",
    "priceCents": 1850,
    "category": "cajas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=800&q=80",
    "inStock": true
  },
  {
    "id": "box-3",
    "name": "Raíces de Otoño",
    "priceCents": 1500,
    "category": "cajas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1542838132-92c53300491e?w=800&q=80",
    "inStock": true
  },
  {
    "id": "box-4",
    "name": "Exóticos de la Costa",
    "priceCents": 3200,
    "category": "cajas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1488459716781-31db52582fe9?w=800&q=80",
    "inStock": true
  },
  {
    "id": "recipe-1",
    "name": "Pack Bowl Mediterráneo",
    "priceCents": 1450,
    "category": "packs-recetas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=800&q=80",
    "inStock": true
  },
  {
    "id": "recipe-2",
    "name": "Pack Salmón Cítrico",
    "priceCents": 2290,
    "category": "packs-recetas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=800&q=80",
    "inStock": true
  },
  {
    "id": "recipe-3",
    "name": "Pack Pimientos Quinoa",
    "priceCents": 1200,
    "category": "packs-recetas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1563379926898-05f4575a45d8?w=800&q=80",
    "inStock": true
  },
  {
    "id": "recipe-4",
    "name": "Pack Super Ensalada",
    "priceCents": 950,
    "category": "packs-recetas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1547592166-23ac45744acd?w=800&q=80",
    "inStock": true
  },
  {
    "id": "recipe-5",
    "name": "Pack Tofu Buddha",
    "priceCents": 1100,
    "category": "packs-recetas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&q=80",
    "inStock": true
  },
  {
    "id": "recipe-6",
    "name": "Pack Zoodles Pesto",
    "priceCents": 1650,
    "category": "packs-recetas",
    "unit": "box",
    "image": "https://images.unsplash.com/photo-1550989460-0adf9ea622e2?w=800&q=80",
    "inStock": true
  },
  {
    "id": "101",
    "name": "Manzana Roja",
    "priceCents": 150,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/manzana-roja.jpg",
    "inStock": true
  },
  {
    "id": "102",
    "name": "Plátano",
    "priceCents": 120,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/platano-de-canarias.jpg",
    "inStock": true
  },
  {
    "id": "103",
    "name": "Naranja",
    "priceCents": 100,
    "category": "frutas",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1547514701-42782101795e?w=500&q=80",
    "inStock": true
  },
  {
    "id": "104",
    "name": "Fresón",
    "priceCents": 450,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/fresa.jpg",
    "inStock": true
  },
  {
    "id": "105",
    "name": "Uvas",
    "priceCents": 300,
    "category": "frutas",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1601275868399-45bec4f4cd9d?w=500&q=80",
    "inStock": true
  },
  {
    "id": "106",
    "name": "Kiwi",
    "priceCents": 280,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/kiwi.jpg",
    "inStock": true
  },
  {
    "id": "107",
    "name": "Piña",
    "priceCents": 250,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/espinaca.jpg",
    "inStock": true
  },
  {
    "id": "108",
    "name": "Mango",
    "priceCents": 320,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/mango.jpg",
    "inStock": true
  },
  {
    "id": "109",
    "name": "Sandía",
    "priceCents": 80,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/sandia.jpg",
    "inStock": true
  },
  {
    "id": "110",
    "name": "Pera",
    "priceCents": 190,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/pera-conferencia.jpg",
    "inStock": true
  },
  {
    "id": "111",
    "name": "Arándanos",
    "priceCents": 250,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/arandanos.jpg",
    "inStock": true
  },
  {
    "id": "112",
    "name": "Frambuesas",
    "priceCents": 280,
    "category": "frutas",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1577069861033-55d04cec4ef5?w=600&q=80",
    "inStock": true
  },
  {
    "id": "113",
    "name": "Melocotón",
    "priceCents": 220,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/melocoton.jpg",
    "inStock": true
  },
  {
    "id": "114",
    "name": "Cerezas",
    "priceCents": 490,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/cereza-picota.jpg",
    "inStock": true
  },
  {
    "id": "115",
    "name": "Melón",
    "priceCents": 350,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/melon.jpg",
    "inStock": true
  },
  {
    "id": "116",
    "name": "Ciruelas",
    "priceCents": 180,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/ciruelas.jpg",
    "inStock": true
  },
  {
    "id": "117",
    "name": "Albaricoque",
    "priceCents": 240,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/albaricoque.jpg",
    "inStock": true
  },
  {
    "id": "118",
    "name": "Pomelo",
    "priceCents": 150,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/pomelo.jpg",
    "inStock": true
  },
  {
    "id": "119",
    "name": "Papaya",
    "priceCents": 380,
    "category": "frutas",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1517282009859-f000ec3b26fe?w=600&q=80",
    "inStock": true
  },
  {
    "id": "120",
    "name": "Aguacate",
    "priceCents": 180,
    "category": "frutas",
    "unit": "kg",
    "image": "/imagenes/aguacate-hass.jpg",
    "inStock": true
  },
  {
    "id": "201",
    "name": "Tomate Rama",
    "priceCents": 220,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/tomate-rama.jpg",
    "inStock": true
  },
  {
    "id": "202",
    "name": "Zanahorias",
    "priceCents": 90,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/zanahoria.jpg",
    "inStock": true
  },
  {
    "id": "203",
    "name": "Brócoli",
    "priceCents": 180,
    "category": "verduras",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1459411621453-7b03977f4bfc?w=600&q=80",
    "inStock": true
  },
  {
    "id": "204",
    "name": "Lechuga",
    "priceCents": 110,
    "category": "verduras",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1622206151226-18ca2c9ab4a1?w=600&q=80",
    "inStock": true
  },
  {
    "id": "205",
    "name": "Pimiento Rojo",
    "priceCents": 250,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/pimiento-rojo.jpg",
    "inStock": true
  },
  {
    "id": "206",
    "name": "Cebolla Dulce",
    "priceCents": 85,
    "category": "verduras",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?w=600&q=80",
    "inStock": true
  },
  {
    "id": "207",
    "name": "Patata Blanca",
    "priceCents": 75,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/patata.jpg",
    "inStock": true
  },
  {
    "id": "208",
    "name": "Espinacas",
    "priceCents": 210,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/espinaca.jpg",
    "inStock": true
  },
  {
    "id": "209",
    "name": "Pepino",
    "priceCents": 130,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/pepino.jpg",
    "inStock": true
  },
  {
    "id": "210",
    "name": "Berenjena",
    "priceCents": 160,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/berenjenas.jpg",
    "inStock": true
  },
  {
    "id": "211",
    "name": "Calabacín",
    "priceCents": 120,
    "category": "verduras",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1596056883118-30861f0b1721?w=600&q=80",
    "inStock": true
  },
  {
    "id": "212",
    "name": "Coliflor",
    "priceCents": 190,
    "category": "verduras",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1568584711075-3d021a7c3ca3?w=600&q=80",
    "inStock": true
  },
  {
    "id": "213",
    "name": "Espárragos",
    "priceCents": 290,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/esparragos.jpg",
    "inStock": true
  },
  {
    "id": "214",
    "name": "Champiñones",
    "priceCents": 150,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/champiñones.jpg",
    "inStock": true
  },
  {
    "id": "215",
    "name": "Ajo",
    "priceCents": 50,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/ajo.jpg",
    "inStock": true
  },
  {
    "id": "216",
    "name": "Puerro",
    "priceCents": 70,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/puerro.jpg",
    "inStock": true
  },
  {
    "id": "217",
    "name": "Calabaza",
    "priceCents": 250,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/calabaza.jpg",
    "inStock": true
  },
  {
    "id": "218",
    "name": "Apio",
    "priceCents": 120,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/apio.jpg",
    "inStock": true
  },
  {
    "id": "219",
    "name": "Rábano",
    "priceCents": 90,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/rabano.jpg",
    "inStock": true
  },
  {
    "id": "220",
    "name": "Remolacha",
    "priceCents": 150,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/remolacha.jpg",
    "inStock": true
  },
  {
    "id": "221",
    "name": "Judías Verdes",
    "priceCents": 320,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/judias.jpg",
    "inStock": true
  },
  {
    "id": "222",
    "name": "Alcachofa",
    "priceCents": 120,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/alcachofa.jpg",
    "inStock": true
  },
  {
    "id": "223",
    "name": "Guisantes",
    "priceCents": 450,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/guisantes.jpg",
    "inStock": true
  },
  {
    "id": "224",
    "name": "Haba",
    "priceCents": 420,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/habas.jpg",
    "inStock": true
  },
  {
    "id": "225",
    "name": "Lombarda",
    "priceCents": 180,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/lombarda.jpg",
    "inStock": true
  },
  {
    "id": "226",
    "name": "Repollo",
    "priceCents": 150,
    "category": "verduras",
    "unit": "kg",
    "image": "https://images.unsplash.com/photo-1594282486552-05b4d80fbb9f?w=600&q=80",
    "inStock": true
  },
  {
    "id": "227",
    "name": "Acelgas",
    "priceCents": 160,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/acelgas.jpg",
    "inStock": true
  },
  {
    "id": "228",
    "name": "Canónigos",
    "priceCents": 140,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/canonigos.jpg",
    "inStock": true
  },
  {
    "id": "229",
    "name": "Rúcula",
    "priceCents": 130,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/rucula.jpg",
    "inStock": true
  },
  {
    "id": "230",
    "name": "Endivia",
    "priceCents": 160,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/endivia.jpg",
    "inStock": true
  },
  {
    "id": "231",
    "name": "Hinojo",
    "priceCents": 170,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/hinojo.jpg",
    "inStock": true
  },
  {
    "id": "232",
    "name": "Boniato",
    "priceCents": 195,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/boniato.jpg",
    "inStock": true
  },
  {
    "id": "233",
    "name": "Yuca",
    "priceCents": 230,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/yuca.jpg",
    "inStock": true
  },
  {
    "id": "234",
    "name": "Nabo",
    "priceCents": 80,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/nabo.jpg",
    "inStock": true
  },
  {
    "id": "235",
    "name": "Chirivía",
    "priceCents": 210,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/chirivia.jpg",
    "inStock": true
  },
  {
    "id": "237",
    "name": "Cúrcuma",
    "priceCents": 120,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/curcuma.jpg",
    "inStock": true
  },
  {
    "id": "238",
    "name": "Chile",
    "priceCents": 40,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/chile-rojo.jpg",
    "inStock": true
  },
  {
    "id": "239",
    "name": "Chalota",
    "priceCents": 150,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/chalotas.jpg",
    "inStock": true
  },
  {
    "id": "240",
    "name": "Maíz Dulce",
    "priceCents": 110,
    "category": "verduras",
    "unit": "kg",
    "image": "/imagenes/maiz-dulce.jpg",
    "inStock": true
  }
] as const;

const CATALOG_MAP = new Map<string, Product>(CATALOG.map((p) => [p.id, p]));

export function getProductById(id: string): Product | undefined {
  return CATALOG_MAP.get(id);
}

export function formatEuro(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",") + " €";
}
