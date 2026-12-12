# Estrategia de Arquitectura Web — Frutería Nexus (Plan Ecosistema)

> **Agencia Propietaria / Responsable Técnico:** AgenciAlquimia (`https://agencialquimia.com`)
> **Dominio Objetivo:** `https://fruterianexus.agencialquimia.com/` (`CNAME`)
> **Nivel de Servicio:** Plan Ecosistema (Nivel Máximo)
> **Marco Metodológico:** [`SKILLS/code-refinement-suite/SKILL.md`](../SKILLS/code-refinement-suite/SKILL.md)

---

## 1. Visión y Propósito de la Estrategia

El código actual del repositorio (`index.html`, `style.css`, `app.js`, `create-payment.js`, `server.js`) constituye un **prototipo inicial simple** en HTML/CSS/JS vanilla y Express básico. Esta estrategia define la hoja de ruta técnica profunda para **subir de categoría** el proyecto hacia una **plataforma e-commerce de producción con IA agéntica multicanal, inventario en tiempo real, OCR documental y panel administrativo a medida**.

### Activos que se conservan del prototipo
- **Catálogo visual:** Imágenes de productos en [`imagenes/`](../imagenes/).
- **Identidad y dominio:** [`CNAME`](../CNAME), [`robots.txt`](../robots.txt) y base de productos/recetas.

### Hallazgos críticos del prototipo a erradicar en la migración
1. **Cálculo de precios en cliente:** `server.js` confía en `item.price * item.quantity` recibido en `req.body` dentro de `POST /api/create-payment`.
2. **Ausencia de Webhooks de Stripe:** No existe confirmación asíncrona verificada (`stripe.webhooks.constructEvent`) ni idempotencia.
3. **Exposición de raíz:** `app.use(express.static(path.join(__dirname, './')))` expone archivos del servidor y configuración.

---

## 2. Arquitectura Objetivo (Vista de Sistemas)

```mermaid
flowchart TB
    subgraph Canales["Canales de Cliente"]
        WEB["Web Next.js (App Router + Tailwind + JSON-LD)"]
        WA["WhatsApp Business API"]
        ADMIN["Panel Admin Privado (RBAC)"]
    end

    subgraph Orquestacion["Capa de Aplicación e IA"]
        API["Backend Tipado (Next.js Route Handlers / FastAPI Python)"]
        LG["Agente Comercial LangGraph (Estado + Memoria)"]
        OCR["Pipeline OCR + IA (Albaranes / Facturas)"]
    end

    subgraph Datos["Persistencia, Vector DB y Pagos"]
        PG["MongoDB (Transacciones ACID + Índices Únicos)"]
        QD["Qdrant Vector DB (Catálogo + Políticas RAG)"]
        ST["Stripe API + Webhooks Idempotentes"]
    end

    WEB --> API
    WEB --> LG
    WA --> LG
    ADMIN --> API
    ADMIN --> OCR
    LG --> QD
    LG --> PG
    LG --> ST
    API --> PG
    API --> ST
    OCR --> PG
    API --> QD
```

---

## 3. Principios Transversales de Ingeniería

1. **Zero Trust en Frontend:** Precios, descuentos, stock y permisos se calculan y validan exclusivamente en servidor/BD.
2. **Sincronización Omnicanal (Single Source of Truth):** PostgreSQL es la fuente de verdad transaccional; Qdrant se mantiene sincronizado mediante eventos/workers ante cada cambio de catálogo o stock.
3. **Idempotencia y Atomicidad:** Pagos Stripe y descuentos de inventario usan transacciones atómicas y claves de idempotencia.
4. **Guardrails Agénticos (Default-Deny):** El agente IA nunca inventa precios ni disponibilidad; consulta herramientas tipadas conectadas a Qdrant/PostgreSQL.
5. **Calidad y Seguridad Continua:** Cada fase se rige por su `implementation-plan.md` bajo los niveles de complejidad (Nivel 3 a Nivel 5) de `code-refinement-suite`.

---

## 4. Índice de Fases e Implementation Plans

| Fase | Nombre | Nivel Complejidad | Documento |
| :--- | :--- | :--- | :--- |
| **Fase 1** | Migración a Arquitectura Profesional & Hardening | Nivel 3 (Alto) | [`fase-1-migracion-y-hardening/implementation-plan.md`](./fase-1-migracion-y-hardening/implementation-plan.md) |
| **Fase 2** | Base de Datos e Inventario en Tiempo Real | Nivel 3 (Alto) | [`fase-2-base-datos-inventario/implementation-plan.md`](./fase-2-base-datos-inventario/implementation-plan.md) |
| **Fase 3** | Agente IA Multicanal (Web + WhatsApp) con RAG & LangGraph | Nivel 4 (Muy Alto) | [`fase-3-agente-ia-multicanal-rag/implementation-plan.md`](./fase-3-agente-ia-multicanal-rag/implementation-plan.md) |
| **Fase 4** | Panel Admin a Medida & Sincronización Total | Nivel 3 (Alto) | [`fase-4-panel-admin/implementation-plan.md`](./fase-4-panel-admin/implementation-plan.md) |
| **Fase 5** | Gestión Documental Inteligente (OCR + IA) | Nivel 4 (Muy Alto) | [`fase-5-gestion-documental-ocr/implementation-plan.md`](./fase-5-gestion-documental-ocr/implementation-plan.md) |
| **Fase 6** | Seguimiento Automático, SEO Técnico, QA & Despliegue | Nivel 5 (Crítico) | [`fase-6-automatizacion-seo-qa/implementation-plan.md`](./fase-6-automatizacion-seo-qa/implementation-plan.md) |
