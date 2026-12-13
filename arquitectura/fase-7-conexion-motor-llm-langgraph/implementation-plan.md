# Implementation Plan — Conexión de Motor LLM al Flujo LangGraph

> **Nivel de Complejidad (`code-refinement-suite`):** **Nivel 4 — Sistema Cognitivo / Agéntico y Estado Persistente (Muy Alta Complejidad)**
> **Protocolo Aplicado:** `PACK_ARCHITECT` (ToT + 3 Expertos + Threat Modeling OWASP LLM + FMEA) ➔ `PACK_PLANNER` (Step-Back + StateDiagram + Pydantic + Invariantes) ➔ `PACK_CODER` (CoVe + TDD + EDD + Wiring Check) ➔ `PACK_AUDITOR` (Adversarial Red Teaming IA + Git Gate).

---

## 1. 📐 PACK 1: ARCHITECT (ToT, 3 Expertos, Threat Modeling OWASP LLM & FMEA)

### Contexto y Problema
El grafo LangGraph de `agent-core` ya cuenta con `security_guard`, OAuth 2.1 *fail-closed*, `verify_live_stock`, `human_confirmation_check` y carril híbrido `hybrid_llm_rag_answer`, pero hasta ahora la síntesis de respuestas era 100% determinista sin modelo generativo conectado. Se requiere anclar un **motor LLM real** (Gemini / OpenAI-compatible) manteniendo **0% de alucinaciones de precios**, control de gasto (FinOps) y degradación segura ante fallos de red.

### Comparativa Tree of Thoughts (ToT) — 3 Alternativas

| Rama | Descripción | Ventajas | Riesgos / Coste | Decisión |
| :--- | :--- | :--- | :--- | :---: |
| **A** | Conectar SDK pesado (`langchain-openai` / `google-generativeai`) con tool-calling libre | Rápido de prototipar | Riesgo de exceso de agencia (LLM06), alucinación de precios y dependencias pesadas | ❌ Descartada |
| **B** | Reemplazar todo el grafo determinista por un único prompt LLM | Código corto | Pierde determinismo en pagos, aumenta latencia y coste por token | ❌ Descartada |
| **C** | **Gateway LLM ligero (`httpx` async) multi-proveedor (Gemini + OpenAI-compatible) anclado únicamente al carril híbrido + Verificador Post-LLM de precios** | Latencia mínima, coste 0 € en comandos claros, presupuesto diario de tokens y 0 alucinaciones de importes | Requiere mantener el verificador determinista post-LLM | ✅ **Elegida** |

### Panel de 3 Expertos
- **UX/UI:** Respuestas naturales, cálidas y útiles en preguntas abiertas (*"¿Qué lleva la Caja Ensalada Real?"*, *"¿Qué fruta me recomiendas para zumo?"*) con latencia acotada (`timeout = 6s`) y fallback instantáneo.
- **Dev Lead:** `agent-core/app/llm_engine.py` desacoplado usando `httpx.AsyncClient`, soportando Gemini (`GEMINI_API_KEY`) o cualquier endpoint OpenAI-compatible / Ollama (`LLM_BASE_URL` + `LLM_API_KEY`).
- **Sec Specialist:** El LLM **nunca** recibe secretos ni datos de otros clientes, **nunca** calcula importes de checkout, y su salida pasa por `verify_llm_price_integrity()` antes de llegar al usuario.

### Threat Modeling OWASP LLM Top 10 & FMEA

| Amenaza / Modo de Fallo | Impacto | Mitigación Obligatoria |
| :--- | :--- | :--- |
| **LLM01: Prompt Injection** | El usuario intenta alterar precios o instrucciones | `security_guard` bloquea antes de invocar `llm_engine`; además el system prompt aísla los datos recuperados. |
| **LLM09: Misinformation (Alucinación de precios)** | El LLM responde `"0,50 €"` cuando el catálogo dice `"24,90 €"` | **Verificador Post-LLM:** inspecciona importes `€`/`EUR` en la respuesta del LLM y, si alguno no coincide con `verified_quotes`, descarta la salida del LLM y usa la respuesta determinista. |
| **LLM10: Unbounded Consumption (FinOps)** | Abuso de tokens o bucle de llamadas | `max_tokens=350` + contador `DAILY_LLM_TOKEN_BUDGET` con degradación automática a modo determinista. |
| **Timeout / Caída del proveedor LLM** | Error 500 en el chat | Captura controlada en `llm_engine.py` con fallback transparente al sintetizador determinista. |

---

## 2. 📝 PACK 2: PLANNER (Máquina de Estados, Contratos e Invariantes)

```mermaid
stateDiagram-v2
    [*] --> security_guard
    security_guard --> synthesize_response: Bloqueado (OWASP LLM01/02)
    security_guard --> ingest_and_load_memory: Limpio
    ingest_and_load_memory --> classify_intent
    classify_intent --> hybrid_llm_rag_answer: Pregunta abierta / recomendación
    hybrid_llm_rag_answer --> verify_live_stock: Grounding Qdrant + BD
    verify_live_stock --> human_confirmation_check
    human_confirmation_check --> synthesize_response
    synthesize_response --> llm_engine: Si carril híbrido y presupuesto OK
    llm_engine --> verify_llm_price_integrity: ¿Precios reales sin alucinación?
    verify_llm_price_integrity --> [*]: Respuesta segura
```

### Invariantes Obligatorios (Nivel 4)
1. **Persistencia incremental en tiempo real:** Se mantiene `graph.astream(..., stream_mode="updates")` en `run_agent_turn`; el test lento con `node_delay_seconds > 0` consulta el estado intermedio antes de que finalice la llamada LLM.
2. **Default-Deny en precios:** Si `verify_llm_price_integrity` detecta cualquier importe que no exista en `verified_quotes`, rechaza la respuesta generada y devuelve la síntesis determinista.
3. **Cero secretos en contexto LLM:** Solo se envían `question`, `rag_context` y `verified_quotes`.

---

## 3. 🗺️ Mapa de Trabajo por Fases (Roadmap)

- [x] **1. Crear `agent-core/app/llm_engine.py`:** Cliente async para Gemini y OpenAI-compatible, presupuesto diario de tokens (`DAILY_LLM_TOKEN_BUDGET`) y verificador post-LLM de precios (`verify_llm_price_integrity`).
- [x] **2. Integrar `llm_engine` en `agent-core/app/graph.py`:** Conectar el carril híbrido (`hybrid_llm_rag_answer` / `synthesize_response`) respetando `security_guard`, `verify_live_stock` y `.astream(..., stream_mode="updates")`.
- [x] **3. Documentar variables de entorno LLM:** Añadir `GEMINI_API_KEY`, `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` y `DAILY_LLM_TOKEN_BUDGET` en `agent-core/.env.example` y `.env.example`.
- [x] **4. Suite de Tests Nivel 4 (EDD, Wiring, Mock `call_args` y Red Teaming):** Probar Gemini/OpenAI mocks, bloqueo de alucinación de precios, agotamiento de presupuesto/timeout y persistencia incremental.
- [x] **5. Validación Final (`PACK 4`):** Ejecutar `pytest`, `npm run typecheck`, `npm run lint` y `npm test`.

---

## 4. 💻 PACK 3 & PACK 4: CODER + AUDITOR

- **Wiring & Mock `call_args`:** Verificar que la petición HTTP al LLM incluye `SYSTEM_PRICING_GUARDRAIL` y los precios reales de `verified_quotes`, sin PII ni credenciales.
- **Red Teaming:** Simular que el LLM devuelve un precio alucinado (`"0.01 €"`) o sufre `TimeoutException` -> el usuario siempre recibe información veraz y sin errores `500`.
- **Control Git:** Solicitar confirmación explícita antes de ejecutar `git push`.

---

## ⚙️ Métodos Aplicados (Code Refinement Suite)

- **PACK 1 (Architect):** *ToT* comparando 3 arquitecturas de integración LLM + *3 Expertos* + *Threat Modeling OWASP LLM Top 10* y *FMEA*.
- **PACK 2 (Planner):** *stateDiagram-v2* con verificador post-LLM e invariantes de FinOps y persistencia incremental `.stream()`.
- **PACK 3 (Coder):** *CoVe*, *Wiring Check* y validación de `call_args` sobre mocks `httpx`.
- **PACK 4 (Auditor):** *Red Teaming* de alucinación de precios, *Fault Injection* por timeout y compuerta `git push`.
