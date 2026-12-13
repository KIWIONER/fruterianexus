"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ShoppingBasket,
  Search,
  Leaf,
  Plus,
  Check,
  ShieldCheck,
  Truck,
  Clock,
  Flame,
  Users,
  User,
  Sparkles,
  Award,
  Star,
  ArrowRight,
  ChevronDown,
  X,
} from "lucide-react";
import { formatEuro, type ProductCategory } from "@/lib/catalog";
import { matchesSemanticSearch } from "@/lib/search";
import {
  calculateSubscriptionBoxPriceCents,
  type BoxSubscription,
} from "@/lib/pricing";
import type { InventoryProduct } from "@/lib/repositories/inventory";
import {
  BOX_HIGHLIGHTS,
  RECIPES_DATA,
  formatPricePerKg,
  type RecipeCardData,
} from "@/data/boxes-and-recipes";
import { BoxSubscriptionPanel, type SubscriptionSelection } from "./BoxSubscriptionPanel";
import { CartDrawer } from "./CartDrawer";
import { ChatWidget } from "./ChatWidget";
import type { CartEntry } from "./CheckoutForm";

interface StorefrontClientProps {
  products: readonly InventoryProduct[];
}

const PAGE_SIZE = 8;

const CATEGORY_TABS: { key: ProductCategory | "all"; label: string }[] = [
  { key: "frutas", label: "Frutas" },
  { key: "verduras", label: "Verduras" },
  { key: "cajas", label: "Cajas Semanales" },
  { key: "packs-recetas", label: "Packs Recetas" },
  { key: "all", label: "Todo" },
];

const QUICK_CATEGORIES = [
  {
    key: "frutas" as ProductCategory,
    title: "Frutas de Temporada",
    subtitle: "Dulzura natural recogida hoy",
    image: "/imagenes/fresa.jpg",
  },
  {
    key: "verduras" as ProductCategory,
    title: "Verduras de Huerta",
    subtitle: "Frescura directa del productor",
    image: "/imagenes/tomate-rama.jpg",
  },
  {
    key: "cajas" as ProductCategory,
    title: "Cajas Semanales",
    subtitle: "Selecciones curadas para tu hogar",
    image: "https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=600&q=80",
  },
  {
    key: "packs-recetas" as ProductCategory,
    title: "Packs de Recetas",
    subtitle: "Ingredientes exactos en 1 clic",
    image: "https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=600&q=80",
  },
];

export function StorefrontClient({ products }: StorefrontClientProps) {
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory | "all">("frutas");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [searchQuery, setSearchQuery] = useState("");
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerInitialStep, setDrawerInitialStep] = useState<"cart" | "checkout">("cart");
  const [activeSubscription, setActiveSubscription] = useState<BoxSubscription | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [activeRecipe, setActiveRecipe] = useState<RecipeCardData | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: products.filter((p) => p.category === "frutas" || p.category === "verduras").length,
    };
    for (const p of products) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [products]);

  const boxProducts = useMemo(
    () => products.filter((p) => p.category === "cajas").slice(0, 4),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      // Si el usuario escribe en el buscador, busca en todo el catálogo automáticamente
      const matchesCat = q
        ? true
        : selectedCategory === "all"
        ? p.category === "frutas" || p.category === "verduras"
        : p.category === selectedCategory;
      const matchesSearch = !q || matchesSemanticSearch(p, q);
      return matchesCat && matchesSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  const displayedProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );

  const totalItems = cart.reduce((acc, item) => acc + item.quantity, 0);

  function selectCategory(cat: ProductCategory | "all") {
    setSelectedCategory(cat);
    setVisibleCount(PAGE_SIZE);
  }

  function addToCart(product: InventoryProduct) {
    if (!product.inStock || product.stockQty <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        const maxQty = Math.min(99, Math.floor(product.stockQty));
        return prev.map((i) =>
          i.productId === product.id
            ? { ...i, quantity: Math.min(maxQty, i.quantity + 1) }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          priceCents: product.priceCents,
          unit: product.unit,
          image: product.image,
          quantity: 1,
        },
      ];
    });
    setRecentlyAddedId(product.id);
    setTimeout(() => {
      setRecentlyAddedId((curr) => (curr === product.id ? null : curr));
    }, 900);
  }

  function addEntryFromChat(entry: CartEntry) {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === entry.productId);
      if (existing) {
        return prev.map((i) =>
          i.productId === entry.productId
            ? { ...i, quantity: Math.min(99, i.quantity + entry.quantity) }
            : i
        );
      }
      return [...prev, entry];
    });
    setRecentlyAddedId(entry.productId);
    setTimeout(() => {
      setRecentlyAddedId((curr) => (curr === entry.productId ? null : curr));
    }, 900);
  }

  function updateQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: Math.min(99, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  function removeItem(productId: string) {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F2] text-zinc-900">
      {/* BARRA SUPERIOR DE ANUNCIO */}
      <div className="bg-[#071E13] px-4 py-2.5 text-center text-xs sm:text-sm font-semibold tracking-wide text-emerald-100">
        <span>
          Entrega refrigerada gratuita desde 35 € · Cosecha recogida hoy a las 05:00 AM ·{" "}
          <a href="#cajas" className="underline decoration-emerald-400 underline-offset-2 hover:text-white">
            Ver Cajas Semanales
          </a>
        </span>
      </div>

      {/* HEADER */}
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <a href="#inicio" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-900 text-white shadow-sm">
              <Leaf className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <span className="block text-lg font-extrabold tracking-tight text-zinc-900 leading-none">
                Frutería Nexus
              </span>
              <span className="text-[11px] font-semibold text-emerald-800">
                Mercado de Huerta · Entrega 24h
              </span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-bold uppercase tracking-wider text-zinc-700">
            <a href="#cajas" className="hover:text-emerald-800 transition-colors">
              Cajas
            </a>
            <a href="#catalogo" className="hover:text-emerald-800 transition-colors">
              Catálogo
            </a>
            <a href="#recetas" className="hover:text-emerald-800 transition-colors">
              Recetas
            </a>
            <a href="#nosotros" className="hover:text-emerald-800 transition-colors">
              Nosotros
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/cuenta"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <User className="h-4 w-4 text-emerald-800" aria-hidden="true" />
              <span className="hidden sm:inline">Mi Cuenta</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setDrawerInitialStep("cart");
                setDrawerOpen(true);
              }}
              aria-label={`Abrir carrito (${totalItems} productos)`}
              className="relative inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-950 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-700"
            >
              <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Cesta</span>
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-200 px-1.5 text-xs font-extrabold text-emerald-950 tabular-nums">
                {totalItems}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* HERO SPLIT */}
        <section
          id="inicio"
          className="relative overflow-hidden bg-gradient-to-br from-[#0B2E1E] via-[#11422C] to-[#175B3C] text-white"
        >
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:py-20">
            <div className="lg:col-span-7 space-y-6">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold text-emerald-100 backdrop-blur-xs border border-white/15">
                <Truck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                Cosecha del día · Entrega refrigerada en menos de 24h
              </p>
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl leading-[1.06]">
                Fruta y verdura de autor directo de la huerta a tu mesa
              </h1>
              <p className="max-w-xl text-lg text-emerald-100/90 sm:text-xl leading-relaxed">
                Cajas semanales curadas, packs de recetas equilibradas y producto fresco al peso con
                stock verificado en tiempo real.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <a
                  href="#cajas"
                  className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-base font-extrabold text-emerald-950 shadow-lg hover:bg-emerald-50 transition-colors"
                >
                  Ver Cajas Semanales
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href="#catalogo"
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/30 bg-white/10 px-6 py-3.5 text-base font-bold text-white hover:bg-white/20 transition-colors backdrop-blur-xs"
                >
                  Explorar Catálogo
                </a>
              </div>

              <div className="flex flex-wrap gap-6 pt-2 text-sm font-medium text-emerald-100/90">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  Pago 100% seguro con Stripe
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  Asistente IA 24/7 en Web y WhatsApp
                </span>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative aspect-[4/3] overflow-hidden rounded-3xl border border-white/20 shadow-2xl">
                <Image
                  src="https://images.unsplash.com/photo-1610832958506-aa56368176cf?w=1000&q=85"
                  alt="Selección de frutas frescas de temporada en Frutería Nexus"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 45vw"
                  className="object-cover"
                />
                <div className="absolute inset-x-4 bottom-4 rounded-2xl bg-white/95 p-4 text-zinc-900 backdrop-blur-md shadow-lg flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-800">
                      Frescura Garantizada
                    </p>
                    <p className="text-sm font-extrabold">
                      {products.length} variedades disponibles hoy
                    </p>
                  </div>
                  <span className="rounded-xl bg-emerald-100 px-3 py-1.5 text-xs font-extrabold text-emerald-900">
                    Envío 24h
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* EXPLORA POR CATEGORÍA (QUICK BROWSE) */}
        <section className="mx-auto max-w-7xl px-4 pt-12 pb-4 sm:px-6" aria-label="Accesos rápidos">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {QUICK_CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => {
                  selectCategory(cat.key);
                  document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" });
                }}
                className="group relative overflow-hidden rounded-2xl border border-zinc-200/80 bg-white p-3 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md flex items-center gap-3.5"
              >
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-100">
                  <Image
                    src={cat.image}
                    alt={cat.title}
                    fill
                    sizes="56px"
                    className="object-cover transition-transform duration-300 group-hover:scale-110"
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-base font-extrabold text-zinc-900 group-hover:text-emerald-800">
                    {cat.title}
                  </p>
                  <p className="truncate text-xs text-zinc-600">{cat.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* SECCIÓN CAJAS SEMANALES */}
        <section id="cajas" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-emerald-800">
                Cajas de Fruta y Huerta
              </span>
              <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-zinc-900">
                Selecciones del Productor
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                selectCategory("cajas");
                document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800 hover:underline"
            >
              Ver todas las cajas <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {boxProducts.map((box) => {
              const info = BOX_HIGHLIGHTS[box.id];
              const available = box.inStock && box.stockQty > 0;
              const isAdded = recentlyAddedId === box.id;
              return (
                <article
                  key={box.id}
                  className="group flex flex-col overflow-hidden rounded-3xl border border-zinc-200/90 bg-white shadow-xs transition-all hover:shadow-xl"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100">
                    <Image
                      src={box.image}
                      alt={box.name}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    {info?.badge && (
                      <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-[10px] font-extrabold tracking-wider text-emerald-950 shadow-sm">
                        {info.badge}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xl font-extrabold text-zinc-900">{box.name}</h3>
                        {info && (
                          <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold text-emerald-900">
                            ~{info.baseWeightKg} kg
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                        {info?.description || "Selección fresca de fruta y verdura de temporada."}
                      </p>
                      {info?.contents && (
                        <ul className="mt-3 space-y-1 text-xs text-zinc-600">
                          {info.contents.slice(0, 3).map((item) => (
                            <li key={item.name} className="flex justify-between">
                              <span>• {item.name}</span>
                              <span className="font-semibold text-zinc-800">
                                {item.baseGrams >= 1000
                                  ? `${item.baseGrams / 1000} kg`
                                  : `${item.baseGrams} g`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-4">
                      <div>
                        <span className="block text-xs font-bold uppercase tracking-wider text-zinc-500">
                          Precio / Caja
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl font-extrabold text-emerald-900 tabular-nums">
                            {formatEuro(box.priceCents)}
                          </span>
                          {info && (
                            <span className="text-xs font-semibold text-zinc-500 tabular-nums">
                              ({formatPricePerKg(box.priceCents, info.baseWeightKg)})
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!available}
                        onClick={() => addToCart(box)}
                        aria-label={`Añadir ${box.name} al carrito`}
                        className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition-all active:scale-95 ${
                          isAdded
                            ? "bg-emerald-600"
                            : "bg-emerald-900 hover:bg-emerald-950 disabled:bg-zinc-300"
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check className="h-4 w-4" aria-hidden="true" />
                            Añadida
                          </>
                        ) : (
                          <>
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            Añadir
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* PANEL DE SUSCRIPCIÓN SEMANAL DE CAJAS */}
        <BoxSubscriptionPanel
          boxes={boxProducts}
          boxDescriptions={BOX_HIGHLIGHTS}
          onProceedToCheckout={({ box, quantity, subscription }: SubscriptionSelection) => {
            setActiveSubscription(subscription);
            setCart((prev) => {
              const filtered = prev.filter((i) => i.productId !== box.id);
              return [
                ...filtered,
                {
                  productId: box.id,
                  name: box.name,
                  priceCents: calculateSubscriptionBoxPriceCents(
                    box.priceCents,
                    subscription.householdSize
                  ),
                  unit: box.unit,
                  image: box.image,
                  quantity,
                },
              ];
            });
            setDrawerInitialStep("checkout");
            setDrawerOpen(true);
          }}
        />

        {/* SECCIÓN CATÁLOGO COMPLETO (PAGINADO Y LIMPIO) */}
        <section
          id="catalogo"
          className="border-y border-zinc-200/80 bg-white py-14"
          aria-label="Catálogo de productos"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-emerald-800">
                  Compra al peso o por unidad
                </span>
                <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-zinc-900">
                  Catálogo de Temporada
                </h2>
              </div>

              <div className="relative w-full md:w-80">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  placeholder="Buscar en los 69 productos..."
                  aria-label="Buscar productos"
                  className="w-full rounded-xl border border-zinc-300 bg-[#F8F7F2] py-2.5 pl-10 pr-3 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-emerald-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-8" role="tablist" aria-label="Categorías">
              {CATEGORY_TABS.map((cat) => {
                const active = !searchQuery.trim() && selectedCategory === cat.key;
                const count = categoryCounts[cat.key] ?? 0;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSearchQuery("");
                      selectCategory(cat.key);
                    }}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-emerald-700 ${
                      active
                        ? "bg-emerald-900 text-white shadow-sm"
                        : "bg-[#F8F7F2] text-zinc-800 border border-zinc-200 hover:bg-zinc-100"
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-zinc-200/80 text-zinc-700"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {displayedProducts.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 bg-[#F8F7F2] p-10 text-center">
                <p className="text-base font-semibold text-zinc-800">
                  No hemos encontrado productos con ese filtro.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {displayedProducts.map((product) => {
                    const isAdded = recentlyAddedId === product.id;
                    const available = product.inStock && product.stockQty > 0;
                    return (
                      <article
                        key={product.id}
                        className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-lg"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100">
                          <Image
                            src={product.image}
                            alt={product.name}
                            fill
                            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                            className="object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </div>
                        <div className="flex flex-1 flex-col justify-between p-4">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                                {product.category}
                              </span>
                              {!available ? (
                                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
                                  Agotado
                                </span>
                              ) : product.stockQty <= 5 ? (
                                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                                  Últimas {product.stockQty}
                                </span>
                              ) : (
                                <span className="text-xs font-semibold text-emerald-700">
                                  En stock
                                </span>
                              )}
                            </div>
                            <h3 className="mt-1.5 text-lg font-bold text-zinc-900">
                              {product.name}
                            </h3>
                          </div>

                          <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3">
                            <div>
                              <span className="text-xl font-extrabold text-zinc-900 tabular-nums">
                                {formatEuro(product.priceCents)}
                              </span>
                              <span className="ml-1 text-sm font-medium text-zinc-500">
                                / {product.unit}
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={!available}
                              onClick={() => addToCart(product)}
                              aria-label={`Añadir ${product.name} al carrito`}
                              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold text-white active:scale-95 transition-all focus:outline-none focus:ring-2 focus:ring-emerald-700 ${
                                isAdded
                                  ? "bg-emerald-600"
                                  : "bg-emerald-900 hover:bg-emerald-950 disabled:bg-zinc-300 disabled:text-zinc-600 disabled:cursor-not-allowed"
                              }`}
                            >
                              {isAdded ? (
                                <>
                                  <Check className="h-4 w-4" aria-hidden="true" />
                                  Añadido
                                </>
                              ) : (
                                <>
                                  <Plus className="h-4 w-4" aria-hidden="true" />
                                  {!available ? "Agotado" : "Añadir"}
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {filteredProducts.length > visibleCount && (
                  <div className="mt-8 flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                      className="inline-flex items-center gap-2 rounded-2xl border border-zinc-300 bg-[#F8F7F2] px-6 py-3 text-sm font-bold text-zinc-900 hover:bg-zinc-100 transition-colors"
                    >
                      <span>
                        Ver más productos ({filteredProducts.length - visibleCount} restantes)
                      </span>
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* SECCIÓN RECETAS DE LA HUERTA */}
        <section id="recetas" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <div className="max-w-2xl mb-10">
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-800">
              Packs de Ingredientes Listos para Cocinar
            </span>
            <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
              Recetas de la Huerta
            </h2>
            <p className="mt-2 text-base text-zinc-600">
              Inspiración semanal cosechada directamente de nuestra huerta. Añade todos los
              ingredientes frescos de cada receta en un solo clic.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {RECIPES_DATA.map((recipe) => {
              const packProduct = productMap.get(recipe.productId);
              const available = packProduct ? packProduct.inStock && packProduct.stockQty > 0 : false;
              const isAdded = packProduct ? recentlyAddedId === packProduct.id : false;
              return (
                <article
                  key={recipe.productId}
                  className="flex flex-col overflow-hidden rounded-3xl border border-zinc-200/90 bg-white shadow-xs transition-shadow hover:shadow-xl"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-zinc-100">
                    <Image
                      src={recipe.image}
                      alt={recipe.title}
                      fill
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                      className="object-cover"
                    />
                    <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold text-zinc-900 shadow-sm">
                      <Clock className="h-3.5 w-3.5 text-emerald-800" aria-hidden="true" />
                      {recipe.prepTime}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-6 space-y-4">
                    <div className="flex flex-wrap gap-1.5">
                      {recipe.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold tracking-wider text-emerald-900"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>

                    <div>
                      <h3 className="text-xl font-extrabold text-zinc-900">{recipe.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                        {recipe.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between border-y border-zinc-100 py-3 text-sm font-semibold text-zinc-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Flame className="h-4 w-4 text-amber-600" aria-hidden="true" />
                        {recipe.kcal}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        {recipe.servings}
                      </span>
                      {packProduct && (
                        <span className="font-extrabold text-emerald-900 tabular-nums">
                          {formatEuro(packProduct.priceCents)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 mt-auto">
                      <button
                        type="button"
                        onClick={() => setActiveRecipe(recipe)}
                        className="rounded-2xl border border-zinc-300 bg-white px-4 py-3.5 text-sm font-bold text-zinc-800 hover:bg-zinc-50 transition-colors"
                      >
                        Ver receta
                      </button>
                      <button
                        type="button"
                        disabled={!packProduct || !available}
                        onClick={() => packProduct && addToCart(packProduct)}
                        className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white transition-colors ${
                          isAdded
                            ? "bg-emerald-600"
                            : "bg-emerald-900 hover:bg-emerald-950 disabled:bg-zinc-300"
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check className="h-4 w-4" aria-hidden="true" />
                            Añadido
                          </>
                        ) : (
                          <>
                            <ShoppingBasket className="h-4 w-4" aria-hidden="true" />
                            {available ? "Comprar Pack" : "Agotado"}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* PROCESO DEL CAMPO A TU MESA */}
        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="rounded-3xl border border-zinc-200 bg-white p-8 sm:p-10">
            <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <span className="text-xs font-bold uppercase tracking-widest text-emerald-800">
                  Trazabilidad Real
                </span>
                <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
                  Del campo a tu cocina en 3 pasos
                </h2>
              </div>
              <span className="text-xs font-semibold text-zinc-500">Sin intermediarios ni cámaras largas</span>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {[
                {
                  step: "01",
                  title: "Recolección 05:00 AM",
                  desc: "Seleccionamos el punto óptimo de maduración directamente con productores locales cada mañana.",
                },
                {
                  step: "02",
                  title: "Control y Pesaje Exacto",
                  desc: "Preparamos tu caja o pedido al peso verificando calidad pieza por pieza.",
                },
                {
                  step: "03",
                  title: "Entrega Refrigerada <24h",
                  desc: "Llevamos tu cesta a casa de lunes a sábado con seguimiento automático y garantía total.",
                },
              ].map((item) => (
                <div key={item.step} className="rounded-2xl bg-[#F8F7F2] p-6 border border-zinc-200/70">
                  <span className="inline-block text-2xl font-black text-emerald-800/40">{item.step}</span>
                  <h3 className="mt-2 text-lg font-extrabold text-zinc-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECCIÓN NOSOTROS, FAQ Y TESTIMONIOS */}
        <section id="nosotros" className="border-t border-zinc-200 bg-white py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-12">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="rounded-2xl border border-zinc-200 bg-[#F8F7F2] p-6">
                <Award className="h-7 w-7 text-emerald-800 mb-3" aria-hidden="true" />
                <h3 className="text-lg font-extrabold text-zinc-900">Origen Certificado</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                  Recogemos fruta y verdura directamente de agricultores locales cada madrugada, sin
                  cámaras prolongadas.
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-[#F8F7F2] p-6">
                <Truck className="h-7 w-7 text-emerald-800 mb-3" aria-hidden="true" />
                <h3 className="text-lg font-extrabold text-zinc-900">Reparto en 24 Horas</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                  Entrega refrigerada de lunes a sábado en franja de 09:00 a 20:30 para mantener el
                  punto óptimo de frescura.
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-200 bg-[#F8F7F2] p-6">
                <ShieldCheck className="h-7 w-7 text-emerald-800 mb-3" aria-hidden="true" />
                <h3 className="text-lg font-extrabold text-zinc-900">Garantía Total</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                  Stock real validado en cada pedido y pagos cifrados con Stripe. Si algo no llega
                  perfecto, lo reponemos gratis.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
              <div className="lg:col-span-7 rounded-3xl bg-[#0B2E1E] p-8 text-white sm:p-10">
                <div className="flex items-center gap-1 text-amber-400 mb-3">
                  {[...Array(5)].map((_, idx) => (
                    <Star key={idx} className="h-4 w-4 fill-current" aria-hidden="true" />
                  ))}
                </div>
                <blockquote className="text-lg font-medium leading-relaxed sm:text-xl">
                  “La Caja Ensalada Real y los packs de recetas nos han cambiado la semana. Todo llega
                  fresquísimo y el asistente de WhatsApp recuerda exactamente lo que pedimos siempre.”
                </blockquote>
                <p className="mt-4 text-xs font-bold uppercase tracking-wider text-emerald-300">
                  Elena M. — Suscrita a Caja Semanal · Valoración 4,9/5
                </p>
              </div>

              <div className="lg:col-span-5 space-y-2.5" id="faq">
                <h3 className="text-lg font-extrabold text-zinc-900 mb-3">Preguntas Frecuentes</h3>
                {[
                  {
                    q: "¿Cuánto tarda el reparto?",
                    a: "Entregamos en menos de 24 horas de lunes a sábado entre las 09:00 y las 20:30.",
                  },
                  {
                    q: "¿Cómo funciona el stock y el pago?",
                    a: "Validamos el inventario y los precios reales en servidor antes de procesar tu pago cifrado con Stripe.",
                  },
                  {
                    q: "¿Puedo pedir desde WhatsApp o el chat?",
                    a: "Sí, nuestro Asistente IA te permite consultar precios y añadir productos a tu cesta al instante.",
                  },
                ].map((faq, idx) => (
                  <div key={faq.q} className="rounded-2xl border border-zinc-200 bg-[#F8F7F2] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                      className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-bold text-zinc-900"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${openFaq === idx ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      />
                    </button>
                    {openFaq === idx && (
                      <p className="px-4 pb-3.5 text-sm text-zinc-600 leading-relaxed">{faq.a}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-zinc-200 bg-[#F8F7F2] py-8 text-sm text-zinc-600">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <p>
            © {new Date().getFullYear()} Frutería Nexus — Desarrollado por AgenciAlquimia (Plan
            Ecosistema)
          </p>
          <div className="flex items-center gap-5 font-semibold">
            <a href="#cajas" className="hover:text-emerald-800">
              Cajas
            </a>
            <a href="#catalogo" className="hover:text-emerald-800">
              Catálogo
            </a>
            <a href="#recetas" className="hover:text-emerald-800">
              Recetas
            </a>
            <Link href="/admin" className="text-emerald-800 hover:underline">
              Acceso Panel Admin
            </Link>
          </div>
        </div>
      </footer>

      {/* MODAL DETALLE DE RECETA */}
      {activeRecipe && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={activeRecipe.title}
        >
          <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="relative aspect-video w-full bg-zinc-100">
              <Image
                src={activeRecipe.image}
                alt={activeRecipe.title}
                fill
                sizes="(max-width: 640px) 100vw, 512px"
                className="object-cover"
              />
              <button
                type="button"
                onClick={() => setActiveRecipe(null)}
                aria-label="Cerrar receta"
                className="absolute right-3 top-3 rounded-full bg-white/95 p-2 text-zinc-800 shadow-md hover:bg-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {activeRecipe.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-md bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-900"
                  >
                    {t}
                  </span>
                ))}
              </div>
              <h3 className="text-2xl font-extrabold text-zinc-900">{activeRecipe.title}</h3>
              <p className="text-sm text-zinc-600 leading-relaxed">{activeRecipe.description}</p>
              <div className="flex items-center gap-6 border-y border-zinc-100 py-3 text-xs font-semibold text-zinc-700">
                <span>⏱ {activeRecipe.prepTime}</span>
                <span>🔥 {activeRecipe.kcal}</span>
                <span>👥 {activeRecipe.servings}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const pack = productMap.get(activeRecipe.productId);
                  if (pack) addToCart(pack);
                  setActiveRecipe(null);
                }}
                className="w-full rounded-2xl bg-emerald-900 py-3.5 text-sm font-bold text-white hover:bg-emerald-950 transition-colors"
              >
                Añadir Pack de Ingredientes a la Cesta
              </button>
            </div>
          </div>
        </div>
      )}

      <CartDrawer
        open={drawerOpen}
        step={drawerInitialStep}
        onStepChange={setDrawerInitialStep}
        subscription={activeSubscription}
        items={cart}
        onClose={() => setDrawerOpen(false)}
        onUpdateQty={updateQty}
        onRemove={removeItem}
        onClearCart={() => {
          setCart([]);
          setActiveSubscription(null);
        }}
      />

      <ChatWidget onAddProduct={addEntryFromChat} />
    </div>
  );
}
