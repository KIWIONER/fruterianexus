# Checklist de Seguridad AppSec y Despliegue en Producción — Frutería Nexus (Vercel)

Estándar de endurecimiento (_hardening_), auditoría estática y verificación operativa previo al despliegue en Vercel.

---

## 1. Pasarela de Pagos e Integridad de Pedidos (Prioridad Máxima)

- [ ] **Creación de Pagos (`src/app/api/create-payment/route.ts`):**
  - Parseo JSON aislado en `try/catch` (`400 Bad Request` ante cuerpos malformados).
  - Validación estricta del carrito y datos del cliente con esquema Zod `.strict()` (`items`, cantidades enteras positivas, datos de envío).
  - **Cálculo de precios 100% en servidor:** Ignorar cualquier precio (`price`, `total`, `amount`) enviado desde el cliente; consultar siempre el precio real vigente de cada producto en base de datos antes de crear el _PaymentIntent_ o sesión de pago.
  - Rate limiting por IP para evitar creación masiva de intenciones de pago.
- [ ] **Verificación de Webhooks de Pago (si aplica):**
  - Verificar firma criptográfica del proveedor de pagos (`constructEvent` / HMAC) usando el cuerpo crudo (`req.text()`) antes de marcar un pedido como pagado.
  - Garantizar idempotencia para no duplicar pedidos ante reintentos del webhook.

---

## 2. Identidad, Criptografía y Control de Acceso Administrativo

- [ ] **Login Administrativo (`src/app/api/admin/login/route.ts`):**
  - Rate limiting por IP contra fuerza bruta (`8 intentos/min`).
  - Parseo JSON aislado (`400 Bad Request`) y validación con Zod `.strict()`.
  - Autenticación _fail-closed_ exigiendo entropía mínima de **32 caracteres** en el secreto de acceso.
  - Comparación de credenciales y firmas en tiempo constante (`crypto.timingSafeEqual`) para mitigar _Timing Attacks_.
  - Cookie de sesión `HttpOnly`, `Secure` en producción, `SameSite: 'strict'` y TTL acotado.
- [ ] **Gestión de Pedidos y Productos (`src/app/api/admin/orders/[id]/route.ts` y `src/app/api/admin/products/[id]/route.ts`):**
  - Verificar sesión administrativa válida al inicio de cada handler (`GET`, `PATCH`, `PUT`, `DELETE`).
  - Validar el parámetro dinámico `[id]` (formato UUID / ID válido) antes de consultar la base de datos.
  - Parseo JSON aislado (`400 Bad Request`) y validación con esquemas Zod `.strict()` (estados permitidos en `z.enum(...)`, precios no negativos, stock entero, cadenas acotadas) para impedir _Mass Assignment_ e inyección en consultas.

---

## 3. Frontera Pública, Agente IA y Renderizado

- [ ] **Agente IA Público (`src/app/api/agent/chat/route.ts`):**
  - Rate limiting por IP (`20-25 mensajes/min`) para evitar abuso de cuota de LLM.
  - Parseo JSON aislado (`400 Bad Request`) y validación estricta con Zod `.strict()` (longitud máxima de mensaje, límite de turnos en historial y roles permitidos).
  - Guardrails deterministas contra _Prompt Injection_ y fuga de instrucciones del sistema.
  - Acotar cualquier consulta de catálogo/stock que realice el agente a operaciones de solo lectura.
- [ ] **Prevención de XSS e Inyección en Datos:**
  - Escape explícito `.replace(/</g, '\\u003c')` en toda serialización `JSON.stringify` dentro de `<script type="application/ld+json">` (SEO / Schema.org).
  - Prohibido el uso de `$queryRawUnsafe` / `$executeRawUnsafe` o interpolación de variables en SQL; usar siempre consultas parametrizadas o el ORM.

---

## 4. Cabeceras HTTP, Auditoría Estática y Despliegue en Vercel

- [ ] **Endurecimiento de Next.js (`next.config.mjs` / `next.config.ts`):**
  - `productionBrowserSourceMaps: false` y `poweredByHeader: false`.
  - `compiler.removeConsole` limpiando `console.log` en producción pero preservando `console.error` y `console.warn` para Vercel Runtime Logs.
  - Cabeceras de seguridad activas: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` (HSTS) y `Content-Security-Policy` (CSP) sin `'unsafe-eval'` en producción.
- [ ] **Tubería de Auditoría Automatizada (`scripts/security-audit.mjs`):**
  - Afinar `2.1-UNVALIDATED-JSON` para verificar la presencia de `.safeParse(` en las líneas siguientes del archivo.
  - Ejecutar `npm audit --omit=dev`, `node scripts/security-audit.mjs`, `npm run typecheck` y `npm run lint` con **0 hallazgos**.
- [ ] **Operaciones Serverless en Vercel:**
  - Configurar secretos independientes de $\ge 32$ caracteres en **Project Settings -> Environment Variables** (separando **Production** y **Preview**).
  - Verificar que las variables de pago públicas (`NEXT_PUBLIC_*`) contienen **únicamente** claves publicables (`pk_live_...`), nunca claves secretas (`sk_live_...` o `whsec_...`).
  - Exportar `export const maxDuration = 30;` en `src/app/api/agent/chat/route.ts` para evitar cortes `504 Gateway Timeout` en respuestas del agente IA.
  - Confirmar con `git status --ignored` que ningún archivo `.env*` está versionado en Git.
