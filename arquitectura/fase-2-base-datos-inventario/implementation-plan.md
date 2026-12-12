# Implementation Plan — Fase 2: Base de Datos e Inventario en Tiempo Real

> **Nivel de Complejidad (`code-refinement-suite`):** **Nivel 3 — Arquitectura / Módulo Crítico (Alta Complejidad)**
> **Protocolo Aplicado:** `PACK_ARCHITECT` (ToT + 3 Expertos) ➔ `PACK_PLANNER` (Step-Back + 3 Ciclos + Edge Cases) ➔ `PACK_CODER` (CoVe + TDD) ➔ `PACK_AUDITOR` (Red Teaming + Concurrencia + Git Gate).

---

## 1. 📐 PACK 1: ARCHITECT (Ideación y Decisión Técnica)

### Contexto y Problema
Tras la Fase 1, el catálogo vive en un archivo tipado en memoria (`src/lib/catalog.ts`), lo que impide persistir pedidos, gestionar stock real entre múltiples sesiones, evitar sobreventa (*overselling*) o almacenar el histórico de clientes (CRM).

### Comparativa Tree of Thoughts (ToT) — 3 Alternativas

| Criterio | Rama A: MongoDB Atlas | Rama B: PostgreSQL / Supabase + Prisma o Drizzle + RLS | Rama C: SQLite local con archivo en disco |
| :--- | :--- | :--- | :--- |
| **Consistencia Stock** | Transacciones multi-doc más complejas | Transacciones ACID nativas (`FOR UPDATE` / RPC atómica) | Bloqueo de archivo en escritura concurrente |
| **Seguridad (Zero Trust)** | Depende 100% de capa API | RLS (Row Level Security) + capa API tipada | Sin control de acceso granular |
| **Integración Ecosistema** | Buena | Excelente (Realtime para Panel Admin + pg_cron/webhooks) | No apta para producción multi-instancia |

**Decisión Arquitectónica:** Se selecciona **Rama B (PostgreSQL / Supabase con esquema relacional tipado y RLS)**. Garantiza atomicidad ACID al descontar stock en pagos simultáneos y habilita suscripciones en tiempo real para el Panel Admin (Fase 4).

### Panel de 3 Expertos
- **UX/UI:** Mostrar disponibilidad real en la ficha de producto (*"En stock"*, *"Últimas unidades"*, *"Agotado"*) y validar stock antes de abrir la pasarela de pago.
- **Dev Lead:** Modelar `products`, `orders`, `order_items`, `customers` y `stripe_events` con migraciones SQL versionadas y script de *seed* idempotente a partir del catálogo actual.
- **Sec Specialist:** Habilitar RLS (*default-deny*) en todas las tablas; el frontend público solo lee `products` activos vía vista/endpoint público, mientras que mutaciones de pedidos y stock se ejecutan exclusivamente con `service_role` en el servidor.

---

## 2. 📝 PACK 2: PLANNER (Estructuración y Refinamiento)

### Abstracción (Step-Back)
El flujo de datos transaccional sigue una máquina de estados estricta:
`draft` ➔ `pending_payment` (reserva temporal o validación) ➔ `paid` (webhook confirmado + descuento atómico de stock) ➔ `preparing` ➔ `out_for_delivery` ➔ `delivered` (o `cancelled` / `refunded`).

### Refinamiento Crítico (3 Ciclos)
- **Ciclo 1 (Condición de Carrera / Overselling):** Dos clientes compran el último kilo de fresas al mismo tiempo. Solución: función SQL transaccional (`confirm_order_and_decrement_stock`) con bloqueo de fila (`SELECT ... FOR UPDATE`) que falla si `stock_qty < requested_qty`.
- **Ciclo 2 (Idempotencia Persistente):** Si Stripe reenvía `payment_intent.succeeded`, no puede descontarse el stock dos veces. Solución: tabla `stripe_events (event_id TEXT PRIMARY KEY, processed_at TIMESTAMPTZ)` insertada dentro de la misma transacción que confirma el pedido.
- **Ciclo 3 (Precisión de Cantidades):** Las fruterías venden por peso (`0.5 kg`, `1.5 kg`) o por unidad (`1 caja`, `2 manojos`). Solución: almacenar `stock_qty` en `NUMERIC(10,3)` y `unit_type` (`'kg' | 'unit' | 'box' | 'bunch'`), validando incrementos permitidos (`step_qty`).

### Requisitos de Edge Cases Obligatorios (Nivel 3)
- **Persistencia incremental:** Cada transición de estado del pedido (`pending_payment` → `paid`) se persiste inmediatamente en BD con timestamp y motivo, nunca solo al final del flujo.
- **Variantes de unidades y decimales:** Pruebas con pedidos mixtos (`1.5 kg` de tomate + `2 unidades` de aguacate) verificando que el cálculo en céntimos no pierde precisión flotante.
- **Concurrencia:** Test de integración simulando 2 peticiones concurrentes sobre el último stock disponible: exactamente 1 debe triunfar y 1 debe recibir error controlado de stock insuficiente.

---

## 3. 🗺️ Mapa de Trabajo por Fases (Roadmap)

- [x] **2.1 Diseño de Esquema SQL y Migraciones:** Crear tablas `products`, `customers`, `orders`, `order_items`, `stripe_events` con índices, restricciones `CHECK (stock_qty >= 0)` y políticas RLS *default-deny*.
- [x] **2.2 Cliente Tipado de BD y Repositorios:** Configurar conexión segura en servidor (Supabase/PostgreSQL + Drizzle o cliente tipado) sin exponer claves privadas al bundle cliente.
- [x] **2.3 Script de Seed del Catálogo Oficial:** Migrar los ~50 productos vinculados a `public/imagenes/` con precios en céntimos, categoría, temporada y unidad (`kg`/`unit`).
- [x] **2.4 Refactor de `POST /api/create-payment` contra BD:** Consultar precios y stock reales en PostgreSQL, crear registro `orders` en estado `pending_payment` y adjuntar `order_id` en `metadata` de Stripe.
- [x] **2.5 Función Transaccional de Confirmación e Idempotencia:** Conectar `POST /api/webhooks/stripe` a la transacción atómica que registra `stripe_events`, marca el pedido `paid`, actualiza/crea el cliente en `customers` y descuenta `stock_qty`.
- [x] **2.6 Sincronización de Disponibilidad en Frontend:** Reemplazar catálogo estático por lectura SSR/ISR con revalidación bajo demanda (`revalidateTag('catalog')`) cuando cambia el stock.
- [x] **2.7 Suite de Tests de Concurrencia e Integridad:** Validar transacciones, rollback por stock insuficiente, idempotencia de webhook y RLS.

---

## 4. 💻 PACK 3: CODER (Protocolo de Verificación Fáctica)

- **Chain of Verification (CoVe):**
  - Comprobar que ningún endpoint lee precios desde `req.body` ni escribe en `orders` sin pasar por validación `zod`.
  - Verificar que las políticas RLS bloquean `INSERT/UPDATE/DELETE` anónimos sobre `orders`, `customers` y `products`.
- **Matriz TDD Obligatoria:**
  1. `inventory.test.ts`: Descuento atómico correcto; rechazo si `stock_qty < quantity`.
  2. `concurrency.test.ts`: Dos confirmaciones simultáneas para el último stock -> 1 éxito, 1 rollback limpio.
  3. `webhook-db.test.ts`: Replay del mismo `event_id` no altera `stock_qty` por segunda vez.

---

## 5. 🛡️ PACK 4: AUDITOR (Pre-Despliegue y Git)

- **Red Teaming:**
  - Intentar consultar `customers` o `orders` directamente con la clave pública (`anon_key`). Resultado esperado: `0` filas / error de permisos RLS.
  - Simular caída de BD a mitad de webhook. Resultado esperado: rollback completo sin dejar `stripe_events` grabado ni stock descontado parcialmente.
- **Control Git:** Detenerse al finalizar auditoría y solicitar confirmación explícita antes de cualquier `git push`.

---

## ⚙️ Métodos Aplicados (Code Refinement Suite)

- **PACK 1 (Architect):** *ToT* comparando MongoDB, PostgreSQL/Supabase y SQLite; selección de PostgreSQL por transacciones ACID (`FOR UPDATE`) y RLS.
- **PACK 2 (Planner):** *Step-Back* sobre máquina de estados de pedidos y *3 ciclos* enfocados en race conditions de stock, idempotencia persistente y unidades fraccionarias (`kg`).
- **PACK 3 (Coder):** *CoVe* de políticas RLS y *TDD* con tests de concurrencia e integridad transaccional.
- **PACK 4 (Auditor):** *Red Teaming* contra acceso anónimo a PII de clientes y consistencia ante fallos parciales.
