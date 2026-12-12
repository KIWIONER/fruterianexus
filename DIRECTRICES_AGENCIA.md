# Directrices de Proyecto: Frutería Nexus (Plan Ecosistema — AgenciAlquimia)

> **Propósito de este documento:** Guía maestra para cualquier desarrollador o agente de IA que trabaje en este repositorio. Define a quién pertenece el proyecto, el nivel de servicio contratado (**Plan Ecosistema**, el nivel más alto de AgenciAlquimia) y las líneas de actuación técnicas y comerciales que deben seguirse.

---

## 1. Identidad y Contexto del Proyecto

- **Proyecto / Marca:** Frutería Nexus (`https://fruterianexus.agencialquimia.com/`)
- **Agencia Propietaria / Responsable Técnico:** **AgenciAlquimia** (`https://agencialquimia.com` · `hola@agencialquimia.com` · `+34 604 051 111`)
- **Tipo de Negocio:** Venta Directa / E-Commerce de fruta y verdura fresca con atención conversacional y pedidos automatizados.
- **Nivel de Servicio Contratado:** **Plan Ecosistema** *(Nivel Máximo — Setup 3.500 € + 397 €/mes)*
  - **Compromiso mínimo:** 3 meses desde puesta en producción.
  - **Cobertura:** Infraestructura propia, soporte continuo y reunión mensual de optimización.

---

## 2. Estado Actual vs. Arquitectura Objetivo (Subida de Categoría)

El código actual (`index.html`, `style.css`, `app.js`, `server.js`) es un **prototipo inicial de diseño simple** en HTML/CSS/JS vanilla y Express básico. **No debe mantenerse como arquitectura final**: el objetivo es **subirlo de categoría a una plataforma profesional en producción** con la tecnología de nivel que ofrece AgenciAlquimia (conservando el catálogo visual en `imagenes/`, el dominio `CNAME` y los productos).

### Stack Profesional Objetivo (Plan Ecosistema)
- **Frontend & SEO:** **Next.js (App Router) + React + TypeScript + Tailwind CSS** (diseño moderno de alta conversión, SSR/SSG, Core Web Vitals, `JSON-LD` y experiencia móvil fluida).
- **IA & Orquestación:** **LangGraph / Agentes IA** + **Qdrant (RAG)** con memoria y contexto profundo sobre catálogo, temporada, precios y pedidos, conectado a **WhatsApp Business API** y **Widget Web**.
- **Backend, Datos & Pagos:** APIs tipadas (**FastAPI / Python** o backend Next.js/Node tipado), base de datos persistente (**PostgreSQL / Supabase** con RLS o **MongoDB**), **Stripe** con cálculo de precios 100% en servidor y **webhooks idempotentes**.
- **OCR Documental:** Procesamiento inteligente de **albaranes y facturas de proveedores** (PDF/imagen) conectado al inventario.
- **Infraestructura & QA:** **Docker**, variables de entorno seguras, testing automatizado (`Pytest` / `Vitest` / `Playwright`) y despliegue controlado.

### Hallazgos Críticos del Prototipo Actual a Resolver en la Migración
1. **Seguridad de precios en `server.js`:** Actualmente `POST /api/create-payment` calcula el importe usando `item.price * item.quantity` directamente desde `req.body`. **Regla obligatoria:** El servidor debe validar siempre los precios reales contra el catálogo oficial en base de datos/backend, nunca confiar en precios enviados por el cliente.
2. **Webhooks de Stripe:** Falta endpoint de webhook verificado (`stripe.webhooks.constructEvent`) e idempotente para confirmar pedidos pagados en tiempo real y descontar inventario.
3. **Separación de estáticos:** `app.use(express.static(path.join(__dirname, './')))` expone todo el directorio raíz; en la arquitectura profesional solo se exponen activos públicos controlados.

---

## 3. Qué Debemos Construir y Mantener (Alcance del Plan Ecosistema)

Al tratarse del **servicio más alto de AgenciAlquimia (Plan Ecosistema)**, este proyecto debe integrar todas las capacidades del ecosistema completo:

### 3.1. Agente Comercial IA Multicanal 24/7 (WhatsApp + Web) con Memoria Profunda
- **Canales:** Número corporativo de WhatsApp Business + Widget conversacional embebido en la web.
- **Motor RAG (Qdrant):** Indexación del catálogo real de Frutería Nexus (productos de temporada, precio por kg/unidad, origen, propiedades, horarios y zonas de reparto).
- **Memoria y Contexto Profundo:** Recordar preferencias del cliente, pedidos habituales y estado de su carrito o pedido en curso.
- **Conversión directa:** Guiar al cliente desde la consulta en chat hasta la creación del pedido y enlace de pago, o derivar al equipo humano con resumen si hay una incidencia.

### 3.2. Integración Total de Sistemas (Web + WhatsApp + Stock + CRM)
- **Principio de sincronización:** Lo que ocurre en la web, WhatsApp o panel admin se actualiza automáticamente en todos los canales.
- **Inventario en tiempo real:** Si un producto se agota o cambia de precio/temporada, el Agente IA y la tienda reflejan el cambio al instante.
- **CRM de clientes y seguimiento automático:** Registro de cada comprador, frecuencia de compra y recordatorios automáticos de reposición (ej. cestas semanales) o carritos abandonados.
- **Notificaciones al equipo:** Alertas instantáneas (WhatsApp / email / panel) ante nuevos pedidos pagados, incidencias o rotura de stock.

### 3.3. Gestión Inteligente de Documentos (OCR + IA)
- **Albaranes y Facturas de Proveedores:** Extracción automática de datos desde PDFs o fotos de albaranes de merca/proveedores (producto, kilos, precio de coste, fecha, proveedor) para alimentar costes y actualizar stock en el sistema sin carga manual.

### 3.4. Panel Admin a Medida
- Dashboard privado protegido para el equipo de Frutería Nexus con:
  - Gestión de **Pedidos y Estados** (*Pendiente pago, Pagado, En preparación, En reparto, Entregado*).
  - Gestión de **Catálogo, Precios y Stock** en tiempo real.
  - Revisión de **Albaranes/Facturas** procesados por IA.
  - **CRM de Clientes**, leads y métricas de ventas / conversión.

### 3.5. SEO Técnico, WPO y Datos Estructurados
- Optimización de imágenes en `imagenes/` (WebP/AVIF, lazy loading, dimensiones explícitas).
- Meta tags completos (OpenGraph, canonical, títulos orientados a venta local/online) y `sitemap.xml` actualizado.
- Datos estructurados JSON-LD (`GroceryStore` / `LocalBusiness` + `Product` + `FAQPage`).

---

## 4. Directrices de Ingeniería y Seguridad (Obligatorio)

1. **Zero Trust en Frontend:** Precios, descuentos, stock y permisos se validan siempre en servidor/base de datos.
2. **Protección de Secretos:** Nunca hardcodear claves de Stripe, WhatsApp API, Qdrant o base de datos; usar variables de entorno (`.env`) y no servir la raíz del proyecto como carpeta pública.
3. **Idempotencia en Pagos:** Los webhooks de Stripe deben verificar firma criptográfica y evitar procesar dos veces el mismo `payment_intent`.
4. **Guardrails en IA:** El agente RAG solo responde con precios, stock y condiciones reales del catálogo oficial; prohibido inventar disponibilidad o importes.
5. **Accesibilidad y Mobile-First:** Diseño responsive (`375px` a `1440px+`), contraste WCAG 2.1 AA y flujo de compra rápida en móvil en menos de 3 pasos.

---

## 5. 🗺️ Mapa de Trabajo por Fases (Roadmap)

- [x] **Fase 1 — Migración a Arquitectura Profesional & Hardening:** Evolucionar del prototipo HTML/Express hacia **Next.js + TypeScript + Tailwind CSS** (conservando `imagenes/` y catálogo), cálculo de precios 100% en servidor y webhook idempotente de Stripe.
- [x] **Fase 2 — Base de Datos e Inventario en Tiempo Real:** Conectar catálogo de productos, stock, pedidos y CRM de clientes a base de datos persistente (**PostgreSQL/Supabase** o **MongoDB**).
- [x] **Fase 3 — Agente IA Multicanal (Web + WhatsApp) con RAG & LangGraph:** Indexar catálogo y políticas en **Qdrant**, activar memoria de sesión/cliente y conectar WhatsApp Business API + widget web.
- [x] **Fase 4 — Panel Admin a Medida:** Construir vista privada para gestionar pedidos, stock, precios, CRM y notificaciones al equipo.
- [x] **Fase 5 — Gestión Documental (Albaranes y Facturas):** Implementar flujo OCR + IA para leer albaranes de proveedores y actualizar inventario/costes.
- [x] **Fase 6 — Seguimiento Automático, SEO Técnico & QA:** Activar recordatorios automáticos de compra recurrente/carritos, optimizar imágenes a WebP, añadir JSON-LD (`GroceryStore` + `Product`), suite de tests y Docker/despliegue.

---

## 6. ⚙️ Métodos Aplicados (Code Refinement Suite)

- **PACK 1 (Architect):** Definición de arquitectura completa alineada con el **Plan Ecosistema** de AgenciAlquimia (e-commerce + IA multicanal + RAG + OCR documental + Panel Admin a medida).
- **PACK 2 (Planner):** Desglose por fases priorizando primero seguridad de pagos y base de datos antes de capas de IA y automatización.
- **PACK 3 (Coder — CoVe):** Auditoría directa del código existente (`package.json`, `server.js`) detectando riesgos reales como el cálculo de `item.price` desde `req.body` y `express.static('./')`.
- **PACK 4 (Auditor):** Criterios obligatorios de seguridad *default-deny*, idempotencia de Stripe, guardrails RAG y WCAG 2.1 AA antes de pasar a producción.
