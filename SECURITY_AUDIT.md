# Protocolo de Auditoría Profunda de Seguridad (`SECURITY_AUDIT.md`)

**Instrucciones de ejecución:**
Este documento evalúa la arquitectura y el código fuente frente a fallos críticos de lógica, acceso e infraestructura. Ningún punto puede marcarse como `[x]` sin haber verificado la línea exacta de código o configuración donde se aplica el control. Si un control depende únicamente del frontend o de una convención no forzada por el servidor, se marca como **FALLO (`[ ]`)**.

---

## Bloque 1: Autenticación, Sesión y Control de Acceso (Zero Trust)

- [ ] **1.1. Denegación por defecto:** Todas las rutas de API, _Server Actions_ y endpoints internos requieren sesión activa por defecto. Las rutas públicas están declaradas explícitamente en una lista blanca (_allow-list_).
- [ ] **1.2. Prevención de IDOR Horizontal:** En cada consulta de lectura, actualización o borrado (`SELECT`, `UPDATE`, `DELETE`), la cláusula de filtrado incluye obligatoriamente el identificador del usuario o inquilino (`user_id` / `tenant_id`) extraído del token verificado en el servidor, nunca de parámetros enviados por el cliente (`body`, `query`, `params`).
- [ ] **1.3. Prevención de Escalación Vertical:** Los roles y permisos (`admin`, `owner`, `staff`) se validan en el servidor en cada petición contra la fuente de verdad (base de datos o claims firmados), ignorando flags almacenados en el cliente (`localStorage`, estado de React, cookies no firmadas).
- [ ] **1.4. Seguridad de Cookies y Tokens:**
  - Las cookies de sesión tienen activos los atributos `HttpOnly`, `Secure` y `SameSite=Strict` (o `Lax` justificado).
  - Los tokens JWT tienen tiempo de expiración corto (`exp`) y se verifica explícitamente la firma y el algoritmo (`alg`) en el servidor.
- [ ] **1.5. Revocación efectiva:** Al cerrar sesión, cambiar contraseña o revocar acceso a un usuario, su sesión queda invalidada inmediatamente en el servidor.

---

## Bloque 2: Validación de Fronteras y Lógica de Negocio

- [ ] **2.1. Esquemas estrictos en todas las entradas:** Todo payload que entra por API, formularios o _Server Actions_ pasa por un validador tipado en el servidor antes de tocar la lógica de negocio.
- [ ] **2.2. Protección contra Mass Assignment:** Los validadores de entrada rechazan propiedades desconocidas (ej. `.strict()` en Zod o `extra="forbid"` en Pydantic) o extraen únicamente los campos permitidos mediante desestructuración explícita antes de persistir en base de datos.
- [ ] **2.3. Integridad en Lógica de Negocio (Negativos y Límites):**
  - Los precios, cantidades, descuentos y cuotas se calculan exclusivamente en el servidor, nunca se aceptan desde el cliente.
  - Los campos numéricos validan rangos mínimos y máximos (`min(1)`, `max(...)`) para evitar cantidades negativas o desbordamientos.
- [ ] **2.4. Prevención de Condiciones de Carrera (Race Conditions):** Las operaciones críticas (canje de cupones, pagos, consumo de créditos, reservas de stock) utilizan transacciones atómicas o bloqueos en base de datos para evitar ejecuciones simultáneas duplicadas.
- [ ] **2.5. Seguridad en Webhooks Entrantes:** Todo endpoint que recibe notificaciones externas verifica la firma criptográfica (HMAC con comparación en tiempo constante) y valida la ventana de tiempo (`timestamp`) antes de procesar el evento.

---

## Bloque 3: Base de Datos, Consultas y Almacenamiento

- [ ] **3.1. Cero concatenación en consultas:** Todas las consultas a base de datos utilizan consultas parametrizadas o ORM seguro. No existe interpolación de strings con variables externas.
- [ ] **3.2. Principio de mínimo privilegio en BD:** La credencial de base de datos utilizada por la aplicación en producción no tiene permisos de superusuario ni DDL (`DROP`, `ALTER`, `TRUNCATE`); opera únicamente con `SELECT`, `INSERT`, `UPDATE`, `DELETE` sobre las tablas de negocio.
- [ ] **3.3. Aislamiento a nivel de fila (si aplica):** Las políticas de seguridad a nivel de fila están activadas en todas las tablas expuestas y deniegan el acceso cuando no existe un contexto de usuario autenticado válido.
- [ ] **3.4. Validación de subida de archivos (si aplica):**
  - Se verifica el tipo real del archivo (_magic bytes_ / MIME real), no solo la extensión del nombre.
  - Se limita el tamaño máximo del archivo antes de cargarlo en memoria.
  - Los archivos subidos se renombran con identificadores aleatorios (`UUID`) y se almacenan fuera de rutas ejecutables.

---

## Bloque 4: Prevención de Fugas, SSRF e Infraestructura

- [ ] **4.1. Cero secretos en el cliente ni en el repositorio:**
  - Ninguna variable de entorno privada (claves de API, secretos de firma, credenciales de BD) tiene prefijos públicos (`NEXT_PUBLIC_`, `VITE_`, etc.) ni aparece en el bundle del navegador.
  - No existen secretos hardcodeados en el código fuente ni en el historial de commits de Git.
- [ ] **4.2. Manejo seguro de errores y logs:**
  - Las respuestas de error en producción (`4xx` / `5xx`) devuelven mensajes genéricos y códigos internos, sin _stack traces_, consultas SQL ni rutas del sistema de archivos.
  - Los logs del servidor enmascaran contraseñas, tokens `Bearer`, cookies y datos personales sensibles.
- [ ] **4.3. Protección contra SSRF (Server-Side Request Forgery):** Si el servidor realiza peticiones HTTP hacia URLs proporcionadas o influenciadas por usuarios, se bloquean explícitamente direcciones IP privadas, de bucle local (`127.0.0.1`, `localhost`) y de metadatos cloud (`169.254.169.254`).
- [ ] **4.4. Cabeceras de Seguridad HTTP y CORS:**
  - `CORS` restringe `Access-Control-Allow-Origin` exclusivamente a los dominios propios autorizados (prohibido `*` con credenciales).
  - Están configuradas las cabeceras `Strict-Transport-Security` (HSTS), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (o `frame-ancestors` en CSP) y `Content-Security-Policy` (CSP).
- [ ] **4.5. Aislamiento de red y contenedores:**
  - Bases de datos, cachés y servicios internos escuchan únicamente en redes privadas internas, sin puertos expuestos a `0.0.0.0`.
  - Los procesos en producción se ejecutan bajo un usuario sin privilegios (`non-root`).
  - Los mapas de código fuente (`Source Maps`) están desactivados en los builds de producción.

---

## Bloque 5: Seguridad en IA y Agentes (Aplicar si existen flujos con LLM)

- [ ] **5.1. Herencia estricta de permisos en herramientas:** Ninguna herramienta invocada por el modelo utiliza credenciales globales de administrador; todas ejecutan consultas filtradas por el `user_id` / `tenant_id` de la sesión activa.
- [ ] **5.2. Delimitación de contexto no confiable:** Los textos externos (documentos, correos, descripciones de productos, entradas de usuario) se encapsulan claramente separados de las instrucciones del sistema.
- [ ] **5.3. Confirmación humana en acciones críticas:** Cualquier acción con impacto irreversible o financiero (borrar registros, enviar comunicaciones externas, modificar precios o pedidos) requiere confirmación explícita del usuario fuera del flujo automático del modelo.
- [ ] **5.4. Sanitización de salida:** Las respuestas generadas por el modelo se renderizan como texto plano o pasan por un sanitizador estricto antes de insertarse en el DOM (prevención de XSS).

---

## Bloque 6: Verificación mediante Tests Automatizados de Seguridad

La suite de tests de integración debe incluir casos negativos que verifiquen cada control crítico:

- [ ] **6.1. Test de IDOR:** Intentar leer, modificar y eliminar un recurso del `Usuario B` usando la sesión del `Usuario A` -> Debe devolver `403` o `404`.
- [ ] **6.2. Test de Mass Assignment:** Enviar campos no autorizados (`role: "admin"`, `price: 0`, `verified: true`) en peticiones de creación/edición -> Debe rechazar (`400`/`422`) o ignorar los campos protegidos.
- [ ] **6.3. Test de Autenticación:** Invocar endpoints privados sin token, con token expirado y con token alterado -> Debe devolver `401`.
- [ ] **6.4. Test de Webhooks:** Enviar peticiones sin firma, con firma inválida y con timestamp caducado -> Debe devolver `401`.
- [ ] **6.5. Test de Payloads Maliciosos y Límites:** Enviar strings gigantes, tipos de datos incorrectos y cadenas de inyección en formularios/APIs -> Debe devolver validación controlada (`400`/`422`), nunca `500`.

---

## Registro de Hallazgos de la Auditoría

| ID Punto  | Archivo / Ruta afectada              | Severidad | Descripción de la brecha detectada                           | Estado / Corrección aplicada |
| :-------- | :----------------------------------- | :-------- | :----------------------------------------------------------- | :--------------------------- |
| _Ej. 1.2_ | _`src/app/api/orders/[id]/route.ts`_ | _Crítica_ | _Consulta busca por `id` sin filtrar por `userId` de sesión_ | _Pendiente_                  |
|           |                                      |           |                                                              |                              |
|           |                                      |           |                                                              |                              |
