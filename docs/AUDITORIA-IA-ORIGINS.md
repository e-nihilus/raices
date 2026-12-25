# IA y costes de Origins

[Índice](README.md) · [Configuración de proveedores](CONFIGURACION.md) · [Calculadora local](COSTES-ORIGINS.html)

## Qué servicio interviene

| Acción | Servicio y datos que utiliza |
| --- | --- |
| Transcribir audio | ElevenLabs Scribe v2 recibe la grabación. Devuelve texto, tiempos y etiquetas de voz. |
| Extraer y resumir | OpenAI recibe transcripción y contexto para proponer hechos y relaciones. El servidor comprueba citas y referencias. |
| Leer documentos | OpenAI interpreta el archivo y extrae afirmaciones del texto. El usuario revisa las propuestas. |
| Editar el árbol | ElevenLabs transcribe el dictado. OpenAI recibe texto y contexto familiar. La vista en directo genera varias propuestas por sesión. |
| Entrevistar | En modo por turnos intervienen Scribe, OpenAI y la síntesis de ElevenLabs. En directo, el micrófono transmite audio a OpenAI por WebRTC. El procesamiento posterior se contabiliza aparte. |
| Consultar el archivo | La búsqueda interna usa la biblioteca local. [Preguntar por voz](PLAN-OYE-ORIGINS.md) añade transcripción y lectura en ElevenLabs. La investigación pública es una operación independiente. |

## Modelos y calidad

La [selección de modelos](../apps/server/src/ai-model.ts) usa `gpt-6-luna` si falta la variable correspondiente o conserva el alias anterior `gpt-4.1-mini`. Para ese modelo el servidor configura estos niveles de razonamiento.

| Nivel | Variables |
| --- | --- |
| Alto | `DOCUMENT_MODEL`, `VERIFICATION_MODEL` |
| Medio | `EXTRACTION_MODEL` |
| Bajo | `SUMMARY_MODEL`, `INTERVIEW_MODEL`, `SOURCE_SEARCH_MODEL`, `REVIEW_MODEL`, `LIVE_TREE_MODEL` |

La [entrevista en directo](../apps/server/src/live-interview.ts) usa por separado `INTERVIEW_REALTIME_MODEL`, con `gpt-realtime-2.1` como valor predeterminado. Comprueba el acceso de la cuenta del proveedor antes de publicar.

Para comparar modelos con ejemplos ficticios, ejecuta desde la raíz el siguiente comando. Consume tokens de OpenAI.

```sh
node --env-file=apps/server/.env --import tsx apps/server/compare-ai.ts
```

Antes de cambiar un modelo, repite los [casos de control](VALIDACION.md) con las mismas entradas. Compara parentescos invertidos, fusiones incorrectas, citas sin respaldo, latencia y coste por resultado válido.

## Estimar un presupuesto

Descarga y abre [COSTES-ORIGINS.html](COSTES-ORIGINS.html) en un navegador. Funciona sin conexión. Los importes son supuestos de cálculo incorporados al proyecto y pueden diferir de tu contrato.

El [medidor del servidor](../apps/server/src/usage.ts) aplica las siguientes referencias en USD.

| Concepto | Importe usado |
| --- | --- |
| Entrada y salida de texto por millón de tokens | 0,10 y 0,50. Con más de 272 000 tokens de entrada, 0,20 y 0,75 |
| Entrada en caché | 10 % del importe de entrada |
| Búsqueda | 0,01 por llamada |
| Transcripción | 0,20 por hora |
| Síntesis | 0,08 por 1 000 caracteres |

La calculadora utiliza escenarios simplificados sin caché ni contexto largo. Asigna tres búsquedas a cada investigación. Añade en «Otros costes» los servicios en directo, reintentos, transferencias o licencias que falten. Evita sumar dos veces un servicio incluido en tu plan.

## Contrastar el consumo

Guarda los registros del servidor en un archivo privado con una línea JSON por evento. Sustituye el mes del ejemplo por el periodo UTC que quieres consultar.

```sh
node scripts/origins-usage.mjs 2026-12 < /ruta/privada/consumo.jsonl
```

El [resumen](../scripts/origins-usage.mjs) agrupa los eventos `origins-usage-v1`. Revisa fallos, reintentos y operaciones sin precio. Los eventos sin estimación no equivalen a uso gratuito. Contrasta los totales con las facturas, especialmente en las sesiones en directo que no pasan íntegramente por el medidor.
