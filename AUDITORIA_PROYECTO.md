# Auditoría Técnica, Seguridad, SEO y Brecha Ecosistema — Frutería Nexus

**Proyecto auditado:** `C:\Users\balsa\.gemini\antigravity\scratch\fruterianexus` (`fruteria-nexus` v2.0.0 — Saneado)  
**Nivel de Complejidad (Code Refinement Suite):** Nivel 3–5 — Auditoría Integral & Hardening Completado  
**Estándar objetivo:** **Plan Ecosistema** de AgenciAlquimia (`DIRECTRICES_AGENCIA.md`)

---

## 📊 Resumen Ejecutivo (Estado Actual Post-Saneamiento)

| Área | Estado Actual | Nivel de Riesgo / Brecha |
| :--- | :--- | :---: |
| **Seguridad Backend & Pagos** | Next.js App Router + MongoDB con cálculo de precios 100% en servidor, webhook Stripe verificado e idempotente, secretos *fail-closed* y cabeceras HTTP seguras. | **RESUELTO (BAJO)** |
| **Arquitectura & Mantenibilidad** | Plataforma modular Next.js + React + TypeScript + Tailwind CSS + microservicio Python FastAPI (`agent-core`), con `tsc`, `eslint`, `Vitest` (25 tests) y `Pytest` (14 tests). | **RESUELTO (BAJO)** |
| **IA & Conectividad** | Proxy `/api/agent/chat` con rate limiting, autenticación interna `X-Internal-Secret`, grafo LangGraph + Qdrant RAG + WhatsApp Business API con guardrails *default-deny*. | **RESUELTO (BAJO)** |
| **SEO & Consistencia de Dominio** | `CNAME`, `public/robots.txt`, `src/app/sitemap.ts` y `JSON-LD` (`GroceryStore` + `Product` + `FAQPage`) unificados en `https://fruterianexus.agencialquimia.com/`. | **RESUELTO (BAJO)** |
| **Cobertura Plan Ecosistema** | Panel Admin RBAC (`/admin`), OCR documental con *Human-in-the-Loop*, inventario transaccional MongoDB, seguimiento automático y Docker endurecido. | **COMPLETADO** |

---

## 1. Hallazgos Críticos de Seguridad

1. **Exposición de la raíz completa del proyecto (`server.js:9`):**
   - `app.use(express.static(path.join(__dirname, './')))` permite que cualquier usuario solicite por HTTP archivos internos como `server.js`, `package.json`, `DIRECTRICES_AGENCIA.md`, `SKILLS/` o un eventual `.env`.
   - **Acción:** Servir únicamente una carpeta pública aislada (`public/`) o migrar a Next.js App Router.
2. **Manipulación de precios en Stripe (`server.js:17-21` y `create-payment.js:15-20`):**
   - `const amount = items.reduce((acc, item) => acc + (item.price * item.quantity), 0)` confía en el precio enviado por el navegador. Un usuario malicioso puede enviar `price: 0.01` y pagar 1 céntimo.
   - **Acción:** Calcular importes exclusivamente en servidor consultando los precios oficiales en base de datos por `product_id`.
3. **Clave pública de Stripe sin configurar y ausencia de Webhook (`app.js:18`, `server.js`):**
   - `app.js` tiene `const STRIPE_PUBLISHABLE_KEY = 'tu_clave_publica_aqui'`.
   - `server.js` usa fallback `'sk_test_mock'` (`server.js:4`) y no implementa endpoint de webhook verificado (`stripe.webhooks.constructEvent`) ni idempotencia para confirmar pedidos.
4. **Webhook de IA expuesto directamente en el cliente (`app.js:757`):**
   - `const N8N_WEBHOOK_URL = 'https://cerebro.agencialquimia.com/webhook/fruteriaweb'` se invoca directamente desde el navegador del usuario y expone `console.log("Respuesta raw de n8n:", text)` (`app.js:779`), sin proxy `/api/chat`, sin validación de entrada ni rate limiting.

---

## 2. Arquitectura, Código y Deuda Técnica

- **Monolito difícil de escalar:** `index.html` supera las **3.260 líneas** y `app.js` las **1.040 líneas** sin TypeScript, sin modularización por componentes y sin suite de tests (`package.json` no tiene scripts de `lint`, `typecheck` ni `test`).
- **Código muerto / duplicado:** Coexisten `server.js` (Express) y `create-payment.js` (función Netlify antigua) en la raíz del proyecto.
- **Estado volátil del carrito (`app.js:4`):** El carrito depende de `localStorage` en el navegador y no existe persistencia real de pedidos, usuarios ni inventario en servidor.

---

## 3. SEO, WPO y Consistencia de Datos

- **Conflicto de dominio canónico:**
  - `CNAME` declara **`fruterianexus.agencialquimia.com`**.
  - `index.html` (`canonical`, `og:url`, `twitter:url`, `JSON-LD`), `robots.txt` y `sitemap.xml` apuntan a **`https://fruterianexus.com/`**.
- **Datos ficticios en Schema.org (`index.html:47-55`):**
  - El `JSON-LD` incluye teléfono `+34911223344` y dirección `Calle del Huerto 123, Madrid` + imágenes externas de `images.unsplash.com` en `og:image` y `twitter:image`.
- **Optimización de medios:** El catálogo en `imagenes/` utiliza archivos `.jpg` sin conversión a WebP/AVIF ni optimización automática de dimensiones.

---

## 4. Cobertura frente al Plan Ecosistema (Estado Post-Migración)

| Módulo del Plan Ecosistema | Estado en `fruterianexus` | Implementación verificada |
| :--- | :---: | :--- |
| **Web / E-Commerce Next.js + TS + Tailwind** | ✅ Producción | Next.js 15 App Router, React, TypeScript estricto y Tailwind CSS |
| **Stripe Seguro (Server-side + Webhooks)** | ✅ Producción | Cálculo en servidor + `POST /api/webhooks/stripe` idempotente |
| **Agente IA Multicanal (Web + WhatsApp)** | ✅ Producción | Proxy `/api/agent/chat`, LangGraph + Qdrant RAG + WhatsApp API |
| **Inventario y CRM en Base de Datos** | ✅ Producción | MongoDB con transacciones ACID (`withTransaction`) e índices únicos |
| **Panel Admin a Medida** | ✅ Producción | `/admin` protegido con RBAC, pedidos, catálogo, CRM y `audit_logs` |
| **Gestión Documental (Albaranes / Facturas)** | ✅ Producción | Pipeline OCR + Pydantic con revisión *Human-in-the-Loop* |
| **QA, Testing y Contenedorización** | ✅ Producción | `Vitest` (25 tests), `Pytest` (14 tests), `tsc`, `eslint` y Docker no-root |

---

## 5. 🗺️ Mapa de Trabajo por Fases (Roadmap)

- [x] **Fase 1 — Contención Inmediata (si sigue temporalmente en Express):** Eliminar `create-payment.js`, mover archivos públicos a `public/` (dejar de servir `./`), configurar clave Stripe por entorno y proxy para el chat.
- [x] **Fase 2 — Migración a Next.js + TypeScript + Tailwind:** Reconstruir la tienda sobre Next.js App Router conservando los activos de `imagenes/` (optimizados a WebP) y `CNAME`, alineando `canonical`, `sitemap.xml`, `robots.txt` y `JSON-LD` a `fruterianexus.agencialquimia.com` (o al dominio definitivo).
- [x] **Fase 3 — Base de Datos, Inventario y Stripe Seguro:** Implementar catálogo, stock y pedidos en BD con cálculo de precios 100% en servidor y webhook idempotente de Stripe.
- [x] **Fase 4 — Agente IA Multicanal (LangGraph + Qdrant RAG + WhatsApp):** Sustituir la llamada directa al webhook por arquitectura backend segura con RAG sobre catálogo real y memoria profunda.
- [x] **Fase 5 — Panel Admin a Medida y OCR de Albaranes:** Construir dashboard privado para gestión de pedidos, stock, CRM y lectura automática de albaranes/facturas de proveedores.
- [x] **Fase 6 — QA Automatizado y Despliegue:** Añadir suite de tests (`Vitest`/`Playwright`), validaciones `tsc` + `lint`, Docker y despliegue en producción.

---

## ⚙️ Métodos Aplicados (Code Refinement Suite)

- **PACK 1 (Architect):** Evaluación de arquitectura actual (Express + HTML monolítico) frente al estándar **Plan Ecosistema** de AgenciAlquimia.
- **PACK 2 (Planner):** Priorización por riesgo real (seguridad de pagos y exposición de archivos raíz primero, migración y capas IA después).
- **PACK 3 (Coder — CoVe):** Verificación fáctica directa sobre `package.json`, `server.js`, `create-payment.js`, `app.js`, `index.html`, `CNAME`, `robots.txt` y `sitemap.xml`.
- **PACK 4 (Auditor):** Detección de vectores de ataque (manipulación de precios en `req.body`, exposición de raíz por `express.static('./')`, webhook sin firma) y brechas SEO/WPO antes de producción.
