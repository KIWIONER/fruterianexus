# Implementation Plan — Fase 6: Seguimiento Automático, SEO Técnico, QA & Despliegue

> **Nivel de Complejidad (`code-refinement-suite`):** **Nivel 5 — Ecosistema Crítico / Producción Autónoma (Complejidad Crítica)**
> **Protocolo Aplicado:** `PACK_ARCHITECT` (ADR + Panel de 5 Expertos) ➔ `PACK_PLANNER` (Execution DAG + Thresholds Cuantitativos) ➔ `PACK_CODER` (Contract Testing Cross-Service + Chaos / Fault Injection) ➔ `PACK_AUDITOR` (Continuous Eval Gate + Release Readiness) ➔ `PACK_SECURITY_GATE` (Auditoría Nivel 5).

---

## 1. 📐 PACK 1: ARCHITECT (ADR y Panel de 5 Expertos)

### Contexto y Problema
Para cerrar el **Plan Ecosistema** en producción (`https://fruterianexus.agencialquimia.com/`), el sistema debe operar de forma autónoma y fiable: automatizaciones de seguimiento (reposición de cestas semanales y recuperación de carritos abandonados), optimización SEO/WPO completa sobre `imagenes/`, suite E2E cross-service, contenerización Docker y compuertas de calidad/seguridad antes del lanzamiento.

### ADR-006: Orquestación de Seguimiento Automático, SEO y Despliegue en Producción
- **Decisión:**
  1. **Automatizaciones Proactivas (Jobs Programados):** Worker cron idempotente (`apscheduler` / Supabase `pg_cron` + cola) que evalúa carritos abandonados (> 2h sin pago) y recordatorios de reposición semanal respetando *opt-out* y ventana horaria comercial (`09:00–20:30` Europe/Madrid).
  2. **SEO Técnico & WPO:** Conversión de todas las imágenes de `public/imagenes/` a **WebP/AVIF** con `next/image`, generación dinámica de `sitemap.xml` desde PostgreSQL y datos estructurados **JSON-LD** (`GroceryStore` / `LocalBusiness`, `Product` con stock/precio real y `FAQPage`).
  3. **Empaquetado y Despliegue:** `docker-compose.yml` multi-servicio (`nextjs-web`, `agent-core-fastapi`, `qdrant`) con healthchecks, límites de memoria y rollback inmediato por tag de imagen.

### Panel de 5 Expertos (Nivel 5)
1. **UX/UI:** Mensajes de recordatorio no invasivos con enlace directo de 1 clic al carrito recuperado; Core Web Vitals en verde en móvil (`375px`).
2. **Dev Lead:** Contratos tipados compartidos (OpenAPI / Zod) entre Next.js, FastAPI y PostgreSQL; cero *breaking changes* silenciosos.
3. **Sec Specialist:** Cumplimiento GDPR/LSSI en comunicaciones automáticas (solo clientes con consentimiento `marketing_opt_in = true`), límite de frecuencia (*rate limit* máximo 1 recordatorio por carrito).
4. **Data / Eval Lead:** Harness de evaluación continua de RAG/Agente midiendo *faithfulness* de precios/stock y tasa de alucinación `0%`.
5. **SRE / FinOps:** Presupuesto máximo diario de tokens LLM por cliente y global, latencia p95 del Agente IA `< 2.5s` y estrategia de rollback mediante despliegue blue-green / tags Docker inmutables.

---

## 2. 📝 PACK 2: PLANNER (Execution DAG & Thresholds Cuantitativos)

### Execution DAG (Paralelismo y Dependencias)

```mermaid
flowchart LR
    A["6.1 Optimización WPO WebP/AVIF + JSON-LD + Sitemap"] --> D["6.4 Contract Testing Cross-Service"]
    B["6.2 Worker Seguimiento Automático + Opt-out + Rate Limit"] --> D
    C["6.3 Dockerfiles + Compose + Healthchecks"] --> D
    D --> E["6.5 Fault Injection (Chaos Ligero) + E2E Playwright"]
    E --> F["6.6 Continuous Eval Gate + Security Gate Nivel 5"]
```

### Thresholds Cuantitativos de Aceptación (Release Gate)
- **WPO / Core Web Vitals:** LCP `<= 2.5s`, CLS `<= 0.1`, Lighthouse Performance & Accessibility `>= 90`.
- **Latencia y FinOps IA:** Latencia p95 respuesta API agente `<= 2.5s`; presupuesto de tokens diario acotado por hard-limit en gateway/configuración.
- **Evals Agente IA:** Faithfulness en precios/stock `>= 98%` (0 alucinaciones de importes en dataset de evaluación).
- **Fiabilidad:** 100% de tests E2E y Contract Tests en verde tras simulación de fallos (*fail-secure*).

### Plan de Contingencia y Rollback
- Si falla Qdrant en producción: el agente degrada elegantemente a búsqueda SQL directa en PostgreSQL (`ILIKE`/FTS) sin inventar datos.
- Si falla el despliegue nuevo: rollback al tag Docker anterior (`vX.Y.Z-prev`) manteniendo compatibilidad backward en migraciones SQL.

---

## 3. 🗺️ Mapa de Trabajo por Fases (Roadmap)

- [x] **6.1 Optimización de Imágenes (WebP/AVIF) y WPO:** Convertir catálogo en `public/imagenes/`, configurar dimensiones explícitas, lazy loading y caché HTTP óptima.
- [x] **6.2 SEO Técnico y Datos Estructurados JSON-LD:** Implementar `GroceryStore` / `LocalBusiness`, `Product` (sincronizado con BD), `FAQPage`, OpenGraph, canonical y `sitemap.xml` dinámico.
- [x] **6.3 Worker de Seguimiento Automático (Carritos y Reposición):** Implementar cron idempotente con control de `marketing_opt_in`, horario comercial y bloqueo de duplicados (`reminder_logs`).
- [x] **6.4 Contract Testing Cross-Service:** Validar contratos OpenAPI/JSON entre Next.js ↔ FastAPI ↔ PostgreSQL ↔ Qdrant ↔ Stripe.
- [x] **6.5 Suite E2E (`Playwright`) y Fault Injection (Chaos Ligero):** Flujo completo de compra Web + Chat + Admin + simulación de timeout en Qdrant/Stripe/WhatsApp.
- [x] **6.6 Contenerización Docker y CI/CD:** `Dockerfile` multi-stage (usuario no-root), `docker-compose.yml` con healthchecks y pipeline de verificación automática.
- [x] **6.7 Continuous Eval Gate & Security Gate Nivel 5:** Auditoría integral de producción, verificación de presupuestos, aislamiento y evidencias antes del go-live.

---

## 4. 💻 PACK 3: CODER (Contract Testing & Fault Injection)

- **Contract Testing Cross-Service:**
  - Verificar que el esquema de respuesta de `agent-core` (`FastAPI`) coincide exactamente con los tipos TypeScript consumidos por el Widget Web de Next.js.
  - Verificar que los metadatos enviados a Stripe y recibidos en el webhook mantienen el mismo contrato `order_id` y `amount_cents`.
- **Fault Injection (Chaos Ligero):**
  - Simular **Qdrant caído / timeout**: verificar que el sistema activa fallback a PostgreSQL o mensaje seguro de indisponibilidad sin exponer stacktraces ni inventar precios.
  - Simular **concurrencia alta** en checkout + cron de carritos abandonados: verificar que un carrito pagado mientras corre el cron nunca recibe recordatorio de abandono.

---

## 5. 🛡️ PACK 4 & PACK 5: AUDITOR + SECURITY GATE (Nivel 5)

- **Continuous Eval Gate & Release Readiness:**
  - Evidencia reproducible de métricas antes/después (Lighthouse WPO, latencia p95, resultados de evals).
  - Validación de `JSON-LD` con esquema oficial sin errores.
- **PACK_SECURITY_GATE (Modo 5):**
  - **Aislamiento Cross-Agent / Cross-Tenant:** Verificar que el worker de seguimiento y el agente conversacional nunca mezclan datos entre `customer_id`.
  - **Compuerta de la Tríada Letal:** Ningún agente/worker tiene simultáneamente acceso a datos privados + contenido externo no confiable + capacidad de exfiltración/mutación financiera sin validación determinista.
  - **Endurecimiento Docker:** Imágenes sin usuario `root`, sin `.env` embebidos, puertos internos (`5432`, `6333`) no expuestos a Internet.
- **Control Git:** Detenerse tras superar el Security Gate y solicitar autorización explícita antes de ejecutar `git push`.

---

## ⚙️ Métodos Aplicados (Code Refinement Suite)

- **PACK 1 (Architect):** *ADR-006* + *Panel de 5 Expertos* (UX, Dev Lead, Sec, Data/Eval, SRE/FinOps) definiendo presupuestos de tokens, latencia p95 y rollback.
- **PACK 2 (Planner):** *Execution DAG* paralelo/secuencial con *Thresholds Cuantitativos* medibles (LCP, faithfulness, p95) y plan de contingencia.
- **PACK 3 (Coder):** *Contract Testing Cross-Service* y *Fault Injection* ante caídas de Qdrant/servicios externos y concurrencia.
- **PACK 4 & 5 (Auditor + Security Gate):** *Continuous Eval Gate*, *Release Readiness Audit* y endurecimiento *Nivel 5* pre-despliegue.
