# Implementation Plan — Fase 1: Migración a Arquitectura Profesional & Hardening

> **Nivel de Complejidad (`code-refinement-suite`):** **Nivel 3 — Arquitectura / Módulo Crítico (Alta Complejidad)**
> **Protocolo Aplicado:** `PACK_ARCHITECT` (ToT + 3 Expertos) ➔ `PACK_PLANNER` (Step-Back + 3 Ciclos + Edge Cases) ➔ `PACK_CODER` (CoVe + TDD) ➔ `PACK_AUDITOR` (Red Teaming + WCAG/WPO + Git Gate).

---

## 1. 📐 PACK 1: ARCHITECT (Ideación y Decisión Técnica)

### Contexto y Problema
El prototipo actual (`index.html`, `style.css`, `app.js`, `server.js`) presenta tres riesgos críticos:
1. Cálculo de importes en cliente (`req.body` en `POST /api/create-payment` en `server.js`).
2. Ausencia de webhook de Stripe verificado e idempotente.
3. Exposición del directorio raíz completo mediante `express.static(path.join(__dirname, './'))`.

Además, el Plan Ecosistema exige evolucionar hacia **Next.js (App Router) + React + TypeScript + Tailwind CSS**, manteniendo `imagenes/`, `CNAME` y el catálogo base.

### Comparativa Tree of Thoughts (ToT) — 3 Alternativas

| Criterio | Rama A: Parchear Express + HTML/JS | Rama B: Next.js App Router + Route Handlers (Monolito Modular) | Rama C: Vite SPA + FastAPI separado desde Día 1 |
| :--- | :--- | :--- | :--- |
| **SEO / SSR** | Pobre (HTML estático único) | Excelente (SSR/SSG nativo, Metadata API) | Medio (SPA requiere SSR manual) |
| **Seguridad de Estáticos** | Requiere refactor manual a `public/` | Nativo (`public/` aislado por diseño) | Nativo (`dist/` + API separada) |
| **Velocidad de Migración** | Rápida, pero deuda técnica inmediata | Óptima: un solo repo tipado TS + `next/image` | Lenta: doble despliegue y CORS en Fase 1 |
| **Escalabilidad Plan Ecosistema** | Insuficiente | Alta (permite añadir Python/LangGraph en Fase 3) | Alta, pero sobre-ingeniería en Fase 1 |

**Decisión Arquitectónica:** Se selecciona **Rama B (Next.js App Router + TypeScript + Tailwind CSS + Stripe SDK en servidor)**. Permite erradicar de raíz la exposición de estáticos, renderizar el catálogo con SSR/SEO y blindar el checkout en Route Handlers tipados, dejando preparada la integración con Supabase (Fase 2) y microservicio IA Python/LangGraph (Fase 3).

### Panel de 3 Expertos
- **UX/UI:** Diseño *mobile-first* (`375px`–`1440px+`), flujo de compra en < 3 pasos, drawer de carrito persistente y accesible por teclado, `next/image` con `aspect-ratio` fijo para evitar CLS.
- **Dev Lead:** Catálogo tipado en `src/data/catalog.ts` (fuente única en servidor durante Fase 1 antes de migrar a PostgreSQL en Fase 2) validado con `zod`. Nunca aceptar `price` desde el cliente, solo `{ productId, quantity }`.
- **Sec Specialist:** Validación estricta de variables de entorno (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`), `stripe.webhooks.constructEvent` sobre `req.text()` (raw body), y registro en memoria/persistente temporal de `payment_intent.id` procesados para idempotencia.

---

## 2. 📝 PACK 2: PLANNER (Estructuración y Refinamiento)

### Abstracción (Step-Back)
Separamos el sistema en tres fronteras claras:
1. **Capa Pública (`public/imagenes/`, `src/app/`):** Solo activos estáticos aprobados y vistas SSR/Client Components sin lógica de precios autoritativa.
2. **Capa de Dominio (`src/lib/catalog.ts`, `src/lib/pricing.ts`):** Cálculo determinista en céntimos (`integer`) a partir de `productId` y `quantity` validados (`1 <= quantity <= 50`).
3. **Capa de Pagos (`src/app/api/checkout/route.ts`, `src/app/api/webhooks/stripe/route.ts`):** Creación de `PaymentIntent` con `metadata.orderDraftId` e idempotencia en el receptor de eventos.

### Refinamiento Crítico (3 Ciclos)
- **Ciclo 1 (Seguridad de Precios):** Detectar ataques de cantidad negativa/decimal (`quantity: -5` o `0.001`) o IDs inexistentes. Solución: esquema `zod` estricto (`z.number().int().min(1).max(99)` o pesos permitidos por producto).
- **Ciclo 2 (Raw Body en Webhooks Next.js):** En App Router, `request.json()` rompe la verificación HMAC de Stripe. Solución: usar `await request.text()` y leer la cabecera `stripe-signature` antes de `stripe.webhooks.constructEvent`.
- **Ciclo 3 (Estado Intermedio e Idempotencia):** Un mismo webhook puede reintentarse por Stripe. Solución: guardar `processedEventIds` / `payment_intent.id` con verificación previa antes de confirmar el pedido, preparando la tabla `stripe_events` de Fase 2.

### Requisitos de Edge Cases Obligatorios (Nivel 3)
- **Persistencia incremental y estados observables:** El checkout debe reflejar estados explícitos (`idle` → `creating_intent` → `awaiting_payment` → `webhook_confirmed` / `payment_failed`) sin asumir éxito solo por el retorno del cliente.
- **Variantes de unidades/idioma:** Soportar productos vendidos por `kg`, `unidad` o `manojo` con redondeo seguro en céntimos (`Math.round`).
- **Validación estricta de entrada:** Rechazar cualquier payload con campos extraños o precios inyectados (`strict()` en `zod`).

---

## 3. 🗺️ Mapa de Trabajo por Fases (Roadmap)

- [x] **1.1 Inicialización de Next.js + TypeScript + Tailwind:** Configurar proyecto en App Router, `tsconfig.json` estricto, ESLint, Vitest y mover `imagenes/` a `public/imagenes/` junto a `CNAME` y `robots.txt`.
- [x] **1.2 Catálogo Tipado y Motor de Precios en Servidor:** Extraer productos reales del prototipo a `src/lib/catalog.ts` con precios en céntimos, unidad de medida y validación `zod` (`src/lib/pricing.ts`).
- [x] **1.3 Migración de UI Mobile-First y Carrito:** Implementar layout principal, cuadrícula de catálogo filtrable, buscador y drawer de carrito accesible (WCAG 2.1 AA, contraste >= 4.5:1).
- [x] **1.4 Endpoint Seguro `POST /api/create-payment`:** Recibir únicamente `[{ productId, quantity }]` y datos de envío validados; calcular importe en servidor y crear `PaymentIntent` en EUR.
- [x] **1.5 Webhook Verificado e Idempotente (`POST /api/webhooks/stripe`):** Leer raw body (`request.text()`), validar firma con `STRIPE_WEBHOOK_SECRET`, manejar `payment_intent.succeeded` y `payment_intent.payment_failed` de forma idempotente.
- [x] **1.6 Limpieza de Archivos Legacy y Secretos:** Retirar exposición de raíz (`server.js` legacy), crear `.env.example` y verificar `.gitignore` para `.env*`.
- [x] **1.7 Suite de Pruebas y Auditoría Final:** Ejecutar tests unitarios de pricing/webhook, verificación de tipos (`tsc --noEmit`), build de producción y pruebas Red Teaming.

---

## 4. 💻 PACK 3: CODER (Protocolo de Verificación Fáctica)

- **Chain of Verification (CoVe):**
  - Verificar que `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` nunca aparezcan en archivos bajo `src/components/` ni con prefijo `NEXT_PUBLIC_`.
  - Confirmar que `public/` no contiene `.env`, `server.js` ni archivos de configuración.
- **Matriz TDD Obligatoria:**
  1. `pricing.test.ts`: Rechaza `quantity <= 0`, `productId` inexistente, e ignora cualquier campo `price` enviado en el payload.
  2. `webhook.test.ts`: Rechaza firmas inválidas (`400`), procesa evento válido (`200`) y no duplica efectos ante replay del mismo `event.id`.
  3. `build`: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`.

---

## 5. 🛡️ PACK 4: AUDITOR (Pre-Despliegue y Git)

- **Red Teaming:**
  - Intentar modificar el precio en el body de `POST /api/create-payment` (`price: 0.01`). Resultado esperado: el servidor ignora el campo o rechaza con `400 Bad Request` (`strict()`).
  - Intentar acceder a `/server.js`, `/.env`, `/package.json` vía HTTP. Resultado esperado: `404 Not Found`.
- **WCAG 2.1 AA / WPO:** Navegación por teclado en drawer del carrito, atributos `alt` en todas las imágenes de `public/imagenes/`, LCP < 2.5s.
- **Control Git:** Prohibido `git push` automático sin aprobación explícita del usuario.

---

## ⚙️ Métodos Aplicados (Code Refinement Suite)

- **PACK 1 (Architect):** Se aplicó *Tree of Thoughts* comparando 3 arquitecturas (parche Express, Next.js App Router, SPA+FastAPI) y evaluación de 3 expertos (UX, Dev, Sec) eligiendo Next.js App Router.
- **PACK 2 (Planner):** Se aplicó *Step-Back Prompting* para aislar fronteras de confianza y *3 ciclos de refinamiento* sobre raw-body webhooks, validación `zod.strict()` y estados observables de pago.
- **PACK 3 (Coder):** Se define verificación *CoVe* sobre secretos/rutas públicas y matriz *TDD* para cálculo en céntimos e idempotencia.
- **PACK 4 (Auditor):** Se incluyen pruebas *Red Teaming* de manipulación de precios y exposición de archivos raíz, más auditoría WCAG 2.1 AA y bloqueo de `git push`.
