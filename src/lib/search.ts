import type { Product } from "./catalog";

const SEMANTIC_SYNONYMS: Record<string, readonly string[]> = {
  banana: ["platano"],
  bananas: ["platano"],
  fresa: ["freson"],
  fresas: ["freson"],
  citrico: ["naranja", "pomelo"],
  citricos: ["naranja", "pomelo"],
  tropical: ["mango", "aguacate", "papaya", "kiwi"],
  ensalada: ["lechuga", "rucula", "canonigos", "espinacas", "tomate"],
  raiz: ["zanahoria", "remolacha", "nabo", "chirivia", "boniato", "rabano"],
  raices: ["zanahoria", "remolacha", "nabo", "chirivia", "boniato", "rabano"],
  frutos: ["arandanos", "frambuesas", "cerezas"],
  rojos: ["arandanos", "frambuesas", "cerezas", "freson"],
};

export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function singularizeToken(token: string): string {
  if (token.length > 4 && token.endsWith("es")) {
    return token.slice(0, -2);
  }
  if (token.length > 3 && token.endsWith("s")) {
    return token.slice(0, -1);
  }
  return token;
}

export function matchesSemanticSearch(
  product: Pick<Product, "name" | "category">,
  rawQuery: string
): boolean {
  const qNorm = normalizeSearchText(rawQuery);
  if (!qNorm) return true;

  const haystack = normalizeSearchText(`${product.name} ${product.category}`);
  if (haystack.includes(qNorm)) return true;

  const tokens = qNorm.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => {
    const singular = singularizeToken(tok);
    if (haystack.includes(tok) || haystack.includes(singular)) {
      return true;
    }
    const synonyms = SEMANTIC_SYNONYMS[tok] || SEMANTIC_SYNONYMS[singular];
    if (synonyms && synonyms.some((syn) => haystack.includes(syn))) {
      return true;
    }
    return false;
  });
}
