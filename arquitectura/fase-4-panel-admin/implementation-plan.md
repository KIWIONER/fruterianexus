# Implementation Plan — Fase 4: Panel Admin a Medida & Sincronización Total

> **Nivel de Complejidad (`code-refinement-suite`):** **Nivel 3 — Arquitectura / Módulo Crítico (Alta Complejidad)**
> **Protocolo Aplicado:** `PACK_ARCHITECT` (ToT + 3 Expertos) ➔ `PACK_PLANNER` (Step-Back + 3 Ciclos + Edge Cases) ➔ `PACK_CODER` (CoVe + TDD) ➔ `PACK_AUDITOR` (Red Teaming RBAC + WCAG + Git Gate).

---

## 1. 📐 PACK 1: ARCHITECT (Ideación y Decisión Técnica)

### Contexto y Problema
El equipo de Frutería Nexus necesita un **Dashboard Privado** para operar el negocio en tiempo real: gestionar pedidos y sus estados, actualizar catálogo/precios/stock con reflejo inmediato en Web y Agente IA (Qdrant), consultar el CRM de clientes y recibir alertas ante nuevos pedidos o incidencias.

### Comparativa Tree of Thoughts (ToT) — 3 Alternativas

| Criterio | Rama A: CMS genérico externo (Strapi / Directus) | Rama B: Panel Admin a medida en Next.js (`/admin`) con Auth + RBAC + Realtime | Rama C: App separada en React Admin |
| :--- | :--- | :--- | :--- |
| **Control UX Operativo** | Genérico, poco ágil para frutería | Total: flujos rápidos de pedidos, estados y albaranes (Fase 5) | Bueno, pero duplica repo y auth |
| **Sincronización Qdrant/Web** | Requiere webhooks extra | Directa desde los mismos Route Handlers / Server Actions | Requiere API puente |
| **Coste de Mantenimiento** | Medio-Alto (otro servicio) | Bajo: comparte tipos TS, validación `zod` y diseño Tailwind | Medio |

**Decisión Arquitectónica:** Se selecciona **Rama B (Panel Admin a medida bajo `/admin` en Next.js con autenticación robusta, RBAC y eventos de sincronización hacia PostgreSQL, Next.js Cache y Qdrant)**.

### Panel de 3 Expertos
- **UX/UI:** Interfaz limpia orientada a operación rápida (tablets/móvil en tienda): cambio de estado de pedido en 1 clic, edición inline de precio/stock y badges de alerta (*Stock bajo*, *Requiere revisión humana*).
- **Dev Lead:** Event bus / webhook interno `onCatalogMutated(productId)` que revalida la caché de Next.js (`revalidateTag('catalog')`) y dispara la actualización del embedding en Qdrant de forma asíncrona con reintentos.
- **Sec Specialist:** Autenticación obligatoria con sesiones firmadas (`HttpOnly`, `Secure`, `SameSite=Lax`), verificación de rol `admin` / `staff` en **cada** Server Action y API Route (`/api/admin/*`) — nunca confiar solo en el middleware de UI — más tabla `audit_logs` para cambios de precios/stock.

---

## 2. 📝 PACK 2: PLANNER (Estructuración y Refinamiento)

### Abstracción (Step-Back)
Cada mutación en el Panel Admin sigue el patrón **Authorize ➔ Validate ➔ Persist (PG + Audit) ➔ Sync (Next Cache + Qdrant) ➔ Notify**.

### Refinamiento Crítico (3 Ciclos)
- **Ciclo 1 (Transiciones de Estado de Pedido):** Evitar saltos inválidos (ej. de `pending_payment` a `delivered` sin haber pagado). Solución: mapa explícito `ALLOWED_ORDER_TRANSITIONS` validado en servidor.
- **Ciclo 2 (Desincronización Web ↔ Qdrant):** Si falla Qdrant al editar un precio, el agente IA podría responder un precio antiguo. Solución: patrón *Outbox* o cola de reintentos (`sync_jobs`) que garantiza consistencia eventual rápida y alerta si falla.
- **Ciclo 3 (Notificaciones al Equipo):** Alertar inmediatamente ante nuevos pedidos pagados, rotura de stock (`stock_qty <= min_threshold`) o handoffs del Agente IA vía email/WhatsApp interno y feed en el dashboard.

### Requisitos de Edge Cases Obligatorios (Nivel 3)
- **Persistencia incremental y auditoría:** Cada cambio de estado o precio registra `actor_id`, `previous_value`, `new_value` y `timestamp` en `audit_logs`.
- **Validación de entrada y unidades:** Impedir precios `<= 0` o stock negativo desde el panel; soportar actualización de stock en `kg` decimales o `unidades` enteras según `unit_type`.
- **Autorización Default-Deny:** Cualquier petición sin sesión válida o con rol `customer` a `/api/admin/*` devuelve `401` / `403`.

---

## 3. 🗺️ Mapa de Trabajo por Fases (Roadmap)

- [x] **4.1 Autenticación y RBAC Admin:** Configurar login seguro para equipo (`admin` / `staff`), protección en `middleware.ts` y helper `requireAdminSession()` en servidor.
- [x] **4.2 Gestión de Pedidos y Estados:** Vista en tiempo real de pedidos (*Pendiente pago, Pagado, En preparación, En reparto, Entregado*) con transiciones validadas y detalle de cliente/ítems.
- [x] **4.3 Gestión de Catálogo, Precios y Stock:** CRUD completo con edición rápida, activación/pausa por temporada y disparo automático de `revalidateTag` + sincronización a Qdrant.
- [x] **4.4 CRM de Clientes y Leads:** Ficha de cliente con histórico de pedidos, ticket medio, frecuencia de compra, preferencias guardadas por el Agente IA y conversaciones derivadas.
- [x] **4.5 Centro de Notificaciones y Alertas:** Alertas en tiempo real en panel + disparo de email/WhatsApp al responsable ante pedido pagado, rotura de stock o handoff.
- [x] **4.6 Logs de Auditoría y Métricas Base:** KPIs de ventas diarias, conversión y registro inmutable de cambios críticos.
- [x] **4.7 Suite de Tests RBAC y Sincronización:** Validar permisos, transiciones de pedido y propagación a Qdrant/caché.

---

## 4. 💻 PACK 3: CODER (Protocolo de Verificación Fáctica)

- **Chain of Verification (CoVe):**
  - Verificar que **todas** las rutas `/api/admin/*` y Server Actions invocan `requireAdminSession()` en su primera línea.
  - Confirmar que los precios siguen almacenándose y editándose en céntimos en BD para evitar errores de coma flotante.
- **Matriz TDD Obligatoria:**
  1. `admin-auth.test.ts`: Usuario anónimo o cliente recibe `401/403` en todas las rutas admin.
  2. `order-transitions.test.ts`: Rechaza pasar de `pending_payment` a `delivered`; permite flujo válido y registra `audit_log`.
  3. `catalog-sync.test.ts`: Al actualizar precio/stock se revalida caché y se encola/ejecuta actualización en Qdrant.

---

## 5. 🛡️ PACK 4: AUDITOR (Pre-Despliegue y Git)

- **Red Teaming:**
  - Invocar directamente una Server Action o `PATCH /api/admin/products/[id]` sin cookie de sesión o con token de cliente normal. Resultado esperado: rechazo inmediato `403`.
  - Verificar que no hay fuga de datos de CRM en respuestas de error (`500`).
- **WCAG 2.1 AA / WPO:** Tablas responsivas en móvil/tablet para uso en almacén/tienda, foco visible y etiquetas ARIA en controles de estado.
- **Control Git:** Detenerse y solicitar confirmación explícita antes de cualquier `git push`.

---

## ⚙️ Métodos Aplicados (Code Refinement Suite)

- **PACK 1 (Architect):** *ToT* comparando CMS externo, panel integrado en Next.js y SPA separada; elección de panel integrado por sincronización directa y tipado compartido.
- **PACK 2 (Planner):** *Step-Back* sobre el ciclo *Authorize-Validate-Persist-Sync-Notify* y *3 ciclos* sobre transiciones de pedido, consistencia Qdrant y alertas.
- **PACK 3 (Coder):** *CoVe* de RBAC en endpoints/Server Actions y *TDD* de transiciones y sincronización.
- **PACK 4 (Auditor):** *Red Teaming* de escalada de privilegios y auditoría de usabilidad operativa.
