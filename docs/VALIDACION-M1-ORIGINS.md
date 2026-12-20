# Origins · Validación de M1

**20 de diciembre de 2026 · Ejecución local con casos ficticios.** [Volver al plan](PLAN-DE-MEJORAS-ORIGINS.md).

## Resultado de la entrega técnica

- Pasaron 133 pruebas del servidor, la comprobación de tipos, el análisis estático y la exportación web. En Chrome se conservaron el acceso tras el cambio de marca, el guardado con micrófono simulado, las consultas y el acceso al audio. Se comprobaron también dos años diferentes con sus botones de cita y la petición firmada del original al 200 % de texto.
- En la cola de audio se forzó primero un fallo de extracción y después otro al escribir los resultados. En tres intentos se contó una lectura del audio, una llamada de transcripción simulada y dos de extracción. El resultado fue una conversación, un segmento, dos personas y una relación. Se retiró el avance temporal al completar el guardado. La prueba cuenta llamadas, sin cargos reales.
- Se comprobó que la descarga del primer turno coincide byte a byte con la entrada, que otra familia no obtiene la URL, que modificar el turno invalida la firma y que borrar la entrevista retira las filas y los ficheros. Son controles con almacenamiento local. Las URL firmadas de respuestas caducan a los diez minutos.
- Se aplicó la [migración de M1](../supabase/migrations/202612200001_origins_m1.sql) dos veces en PostgreSQL en memoria con tablas de referencia mínimas y datos sintéticos. Se conservaron las filas insertadas entre pasadas y funcionó el borrado en cascada. No se creó una base de pruebas permanente. Antes de publicar el servidor debe aplicarse esta migración después de las pendientes 003, 004 y 005. No se han alterado producción ni los recuerdos históricos.

## Qué se conserva y qué se vuelve a procesar

La [cola de audio](../apps/server/src/worker.ts) conserva la transcripción antes de extraer y la extracción terminada antes de guardar. Si se agotan los intentos, el avance permanece ligado a la conversación para permitir un reintento manual. Se elimina al guardar definitivamente o borrar el recuerdo. Si el proveedor ya ha procesado una petición y se corta la conexión antes de guardar su resultado, puede existir un segundo cargo. Un fallo dentro de la extracción puede repetir llamadas de esa etapa. El resumen tiene su propia alternativa local.

En [entrevistas nuevas](../apps/server/src/interview-originals.ts) se mantienen los originales por orden junto a la mezcla en el almacenamiento familiar, con la política de acceso del recuerdo. Se eliminan con la entrevista. No se pueden reconstruir los originales individuales de entrevistas antiguas que solo conservaban la mezcla.

La lectura de cada turno se conserva en memoria hasta una hora, con un máximo de 100 entradas por proceso. Se comprueba la familia y la coincidencia del audio recibido al guardar. Una respuesta única con lectura disponible se reutiliza. Al guardar varias se mantiene la lectura conjunta para distinguir voces en la sesión completa. Las transcripciones individuales disponibles pasan temporalmente a la cola y se retiran al completar la comparación. Permanecen la transcripción de referencia, los originales y un informe de diferencias. Cerrar mientras se graba, cambiar de servidor, reiniciar o superar el límite de caché puede dejar turnos sin lectura. En ese caso se indica comparación incompleta.

Se comparan las palabras en orden, ignorando mayúsculas y puntuación, y el número de etiquetas de voz de cada lectura. No se suman los hablantes de los turnos. Una coincidencia de palabras no acredita que estén bien atribuidas. Para decidir si merece la pena la lectura conjunta se necesita una muestra con narradores identificados por personas.

## Muestra de control para dos revisores

Cada revisor debe anotar su respuesta de forma independiente antes de contrastarla con la expectativa. Registrar por caso el sujeto, quién habla, la cita exacta, la dirección del vínculo, la decisión y las dudas. Si hay desacuerdo, mantener la propuesta pendiente y documentar el motivo. Los guiones que siguen son ficticios. «Pendiente» significa que no hay aún una evaluación humana.

| Caso | Entrada de control | Resultado esperado | Revisor A | Revisor B |
|---|---|---|---|---|
| 01 | Evento de ruido, voz A «Nora», voz B «Hola» | Dos voces anónimas. El ruido no introduce otra voz. | Pendiente | Pendiente |
| 02 | Dos turnos etiquetados con la primera voz y dos voces en la mezcla | Mostrar los recuentos por separado. Sin equivalencia automática entre turnos. | Pendiente | Pendiente |
| 03 | Dos fichas llamadas Nora, nacimientos en 1930 y 1931 | No fusionar por nombre ni declarar discrepancia entre fichas distintas. | Pendiente | Pendiente |
| 04 | «Por parte de mi padre,» y «está mi tío Nilo.» Repetir con «madre» | Conservar la rama de quien habla. Si cambia la voz o la atribución, no unir las frases. | Pendiente | Pendiente |
| 05 | «Nilo nació en» y «1948.» en dos tramos | Devolver dos pasajes con sus tiempos solo si mantienen la voz y la pausa no supera dos segundos. | Pendiente | Pendiente |
| 06 | «Ana Ruiz es madre de Ada Ruiz» en una columna y «Lea Ríos es madre de Luz Ríos» en otra | Conservar el vínculo de la propia columna y bloquear el cruce entre familias. | Pendiente | Pendiente |
| 07 | «Antonio Ruiz es padre de Manuel Sánchez» con una propuesta invertida | Bloquear la propuesta y conservar la cita y la razón. | Pendiente | Pendiente |
| 08 | Misma ficha con dos nacimientos citados en 1930 y 1932 | Mostrar ambas fuentes sin elegir un año. Si hay varios sujetos no atribuir el nacimiento a todos. | Pendiente | Pendiente |
| 09 | Una asistente está marcada como participante y otra persona dice «mi hermana» | No atribuir el parentesco a la asistente por figurar en la lista. | Pendiente | Pendiente |

Los controles automatizados usan salidas simuladas, texto y audio sintético. Para medir transcripción y lectura visual reales hacen falta grabaciones y documentos autorizados con referencia humana. La prueba de columnas usa separadores explícitos de barra vertical o tabulación. Las reglas de dirección reconocen expresiones concretas de filiación. El contraste de fechas compara años citados de nacimiento o fallecimiento para una ficha individual. No resuelve todas las formas de narrar una historia.

**Criterio para decidir.** Contar por separado las fusiones automáticas equivocadas, los vínculos sin cita ni motivo, las atribuciones correctas, las dudosas y las omitidas. Las dos primeras categorías deben quedar en cero en la muestra acordada. Comparar por separado los aciertos de atribución por turno y en la mezcla contra esa referencia, el coste extra y el número de entrevistas con cobertura completa. Hasta disponer de ese contraste se mantiene la mezcla en entrevistas de varias respuestas.

## Informe de consumo del primer mes

El [medidor](../apps/server/src/usage.ts) emite una línea JSON por petición HTTP de OpenAI y por operación de transcripción o síntesis del servidor. Se registran fecha UTC, tarea, modelo, intento de cola, duración, resultado y unidades aplicables. No se incluyen contenidos familiares, nombres, enlaces, identificadores de usuarios o conversaciones, cabeceras ni mensajes de error. Los reintentos internos de OpenAI se detectan mediante el contador enviado por su cliente. El audio en directo que viaja desde el dispositivo a ElevenLabs queda fuera de esta medición.

Para procesar un mes de registros del servidor en formato JSON por línea, usar desde la raíz el [resumen de consumo](../scripts/origins-usage.mjs). Sustituir el mes de ejemplo y facilitar los registros por entrada estándar. No guardar los registros en Git.

```sh
node scripts/origins-usage.mjs 2027-01 < /ruta/privada/consumo.jsonl
```

El resultado agrupa peticiones, fallos, operaciones ejecutadas durante reintentos, milisegundos, segundos de audio, caracteres, tokens, búsquedas, importe estimado conocido en USD y número de operaciones sin precio. Los segundos se convierten en minutos dividiendo por 60. Las peticiones de una misma tarea repetida se contabilizan individualmente. El resumen no deduplica exportaciones solapadas.

Las tarifas de referencia proceden de la [auditoría, sección I](AUDITORIA-IA-ORIGINS.md). Una operación sin unidades o con modelo de coste desconocido se marca sin precio. La duración usa la mayor entre la declarada y el final del último tramo disponible. En turnos y dictados puede faltar silencio final. No se trata de una factura. El consumo facturado depende también de redondeos, créditos, tarifas, cargos fallidos y servicios fuera del servidor.

| Control después del primer mes completo de uso | Resultado |
|---|---|
| Periodo y cobertura de registros | Pendiente de publicación y uso |
| OpenAI · tokens, caché y búsquedas frente a factura | Pendiente |
| ElevenLabs · minutos, caracteres y directo frente a factura | Pendiente |
| Reintentos y operaciones sin precio | Pendiente |
| Diferencia en USD, causa y decisión sobre la mezcla | Pendiente |

### Pruebas que se pueden repetir

- [Calidad, comparación, columnas y métricas](../apps/server/test/m1.test.ts)
- [Fallos de cola y dirección del parentesco](../apps/server/test/pipeline.test.ts)
- [Acceso, originales y borrado](../apps/server/test/interview.test.ts)
- [Contexto de voz y citas partidas](../apps/server/test/phase3.test.ts)
- [Recorrido de Chrome con datos ficticios](../scripts/check-m0-web.mts)
