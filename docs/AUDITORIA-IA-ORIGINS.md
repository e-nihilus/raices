# Origins · Auditoría de inteligencia artificial y costes

**19 de diciembre de 2026** · Código local y tarifas públicas en USD · [Estado de las entregas](ESTADO-Y-FASES-V1.md) · [Calculadora mensual sin conexión](COSTES-ORIGINS.html)

## Decisión recomendada

**Priorizar la fiabilidad de las fuentes antes de ampliar la IA.** Origins ya permite responder preguntas sin enviar cada consulta a un proveedor. El mayor riesgo es asignar una frase a la persona equivocada y arrastrar el error al árbol, al resumen y a futuras respuestas. El primer gasto que conviene medir es el reprocesamiento de audio.

| Pregunta | Respuesta breve |
|---|---|
| ¿Recuerda lo que le contamos? | El archivo familiar persiste. Cada tarea recibe una selección distinta. La entrevista solo recibe los últimos turnos de esa sesión. |
| ¿Sabe quién habla? | Distingue voces en un audio. Una persona debe vincular la voz con una ficha. |
| ¿Puede justificar una respuesta? | Puede mostrar el pasaje, el momento o la cita documental. Una cita demuestra lo que se dijo o leyó, no la verdad histórica. |
| ¿Investiga por su cuenta? | Hay búsqueda web explícita desde una ficha. No hay un investigador autónomo de archivos históricos. |
| ¿Cuánto cuesta? | Unos 0,11 USD por media hora grabada y 0,24 USD por media hora de entrevista en el ejemplo. Cien preguntas internas no añaden coste de IA. Véase I para cuotas y supuestos. |

**Alcance de la comprobación.** Se revisaron el cliente, el servidor, las reglas compartidas, los esquemas, las pruebas y la configuración local efectiva de los modelos. El último despliegue documentado cubre las fases 1 y 2. Las fases 3 a 5 y 6.1 a 6.3, así como la marca Origins, se han comprobado en local. No se consultaron variables de producción, facturas ni paneles de consumo. No se enviaron archivos familiares a proveedores para esta auditoría. Las tarifas se consultaron en páginas públicas. No hay cambios en producción ni desarrollo de las capacidades propuestas.

## A · Qué funciona en la versión revisada

### Quién procesa cada dato

| Proveedor y modelo efectivo local | Cuándo se usa | Qué recibe y devuelve |
|---|---|---|
| ElevenLabs · `scribe_v2` | Grabación o importación, turno de entrevista, dictado y aclaraciones de voz | Audio. Devuelve palabras con tiempos y etiquetas de hablante. |
| ElevenLabs · `scribe_v2_realtime` | Opción de construir el árbol en directo | El dispositivo envía audio en español mediante conexión continua y autorización de un solo uso. Recibe texto provisional y consolidado. |
| ElevenLabs · `eleven_multilingual_v2` | Preguntas de entrevista y aclaraciones habladas del árbol | Texto de la pregunta. Devuelve voz sintética. La voz se puede configurar. |
| OpenAI · `gpt-6-luna`, esfuerzo medio | Extracción de recuerdos | Transcripción segmentada, nombres, alias y vínculos conocidos. Propone personas, afirmaciones, citas, eventos y relaciones. |
| Mismo modelo, esfuerzo alto | Lectura y análisis documental | Primero recibe la imagen o el PDF. Después recibe el texto leído con contexto familiar y propone datos con citas y resumen. |
| Mismo modelo, esfuerzo alto | Verificación de relaciones y dictado final del árbol | El verificador recibe afirmaciones, citas y vínculos propuestos, sin el árbol. El dictado sí incluye el árbol, quién dicta y aclaraciones. |
| Mismo modelo, esfuerzo bajo | Título y resumen, diálogo de revisión, preguntas de entrevista, vista previa en directo y búsqueda pública | Son solicitudes separadas con datos distintos. La búsqueda añade la herramienta `web_search`. |
| Código de Origins, sin modelo remoto | Archivo IA, detección de candidatos, controles del árbol y pregunta diaria | Aplica reglas sobre la biblioteca y compara evidencias. |

Las ocho tareas de OpenAI admiten configuración independiente. El [selector de modelos](../apps/server/src/ai-model.ts) transforma tanto una opción vacía como el valor antiguo `gpt-4.1-mini` en `gpt-6-luna`. Las solicitudes usan `store: false`. Esto no demuestra por sí solo cómo se retienen los datos en todos los servicios. Las credenciales locales están presentes. Faltan pruebas de acceso, saldo, permisos de voz y modelos realmente facturados en el entorno desplegado. No hay un tercer proveedor de IA en el recorrido revisado. FFmpeg convierte y une audio. Supabase, Railway y Vercel cumplen funciones de infraestructura.

### De una conversación al árbol

1. **Conservación.** La [subida ordinaria](../apps/server/src/app.ts) guarda los bytes recibidos antes de procesar. Admite hasta 100 MiB. [El almacenamiento](../apps/server/src/audio.ts) usa Supabase Storage si está configurado o archivos del servidor en local. Las conversiones para transcribir formatos no compatibles son temporales. En el dispositivo se usan archivos o IndexedDB. El usuario debe distinguir una copia local de un archivo ya sincronizado.
2. **Transcripción.** [Scribe recibe una grabación por solicitud](../apps/server/src/ai.ts). Origins agrupa palabras y abre un segmento al cambiar de voz, al superar dos segundos de pausa o al superar unos 30 segundos de tramo. Que dos audios muestren «Hablante 1» no implica que sea la misma persona.
3. **Participación y voz.** Se seleccionan asistentes y se puede atribuir una etiqueta a una ficha dentro del recuerdo. [Las excepciones por fragmento](../apps/server/src/conversation-review.ts) permiten corregir, dejar sin identificar o heredar la voz general. La atribución persiste y se aplica en fichas y Archivo. La lista de asistentes no se pasa como equivalencia entre voces y personas a la extracción. Tampoco se utiliza una huella vocal entre sesiones.
4. **Extracción y control.** El modelo recibe los segmentos y el árbol visible, sin el histórico íntegro de otros audios. [El filtro](../apps/server/src/ai-evidence.ts) descarta claves ambiguas, citas ausentes y referencias inválidas. Si hay parentescos, [una segunda petición](../apps/server/src/verify-relationships.ts) revisa dirección, nombres y sentido. Usa el mismo modelo. Dos lecturas del mismo pasaje cuentan como una sola fuente.
5. **Identidad.** [El servidor](../apps/server/src/person-identity.ts) normaliza nombres y alias. Puede reutilizar una ficha de nombre completo único o corroborar una coincidencia mediante vínculos. Evita ciertas uniones si chocan años de nacimiento o si dos menciones se confundirían. [Las sugerencias](../packages/shared/src/identity.ts) ponderan nombres, fechas y contexto compartido. La puntuación ordena candidatos, no expresa una probabilidad. Dos homónimos todavía pueden confundirse.
6. **Memoria familiar.** [La base relacional](../apps/server/src/store.ts) guarda fichas por familia, hechos, fechas y relaciones dirigidas entre dos identificadores. «A es madre de B» conserva el orden. [Las citas adicionales](../apps/server/src/audio-links.ts) permiten respaldar el mismo vínculo desde otra conversación o en sentido inverso. Se combinan relaciones manuales, de audio y de documentos confirmados. Un vínculo de audio coherente puede entrar en el árbol aun con el testimonio pendiente. Una propuesta documental requiere confirmación. Se señalan ciclos, conflictos de filiación y algunas fechas incompatibles.
7. **Resumen.** La petición recibe afirmaciones filtradas con certeza, cita e identificador del tramo. No escucha el audio. Si no hay hechos se indica esa ausencia. Si falla el resumen o pierde ciertas ramas explícitas, se usan citas o las primeras afirmaciones. Una omisión durante la extracción puede propagarse. El usuario puede contrastar, revisar y conservar la versión anterior.
8. **Versiones.** El [esquema](../apps/server/src/schema.sql) separa texto y citas de origen de las versiones editadas. En registros previos a la migración la referencia es lo conservado entonces. No recupera automáticamente palabras perdidas antes de esa fecha. La conservación de versiones tampoco sustituye una copia de seguridad independiente.

### Qué sale del dispositivo cuando se pregunta

| Acción | Contexto utilizado | Destino |
|---|---|---|
| «¿Dónde nació…?» en Archivo IA | Pregunta, personas, alias, voces atribuidas, parentescos, eventos, segmentos y citas de la biblioteca ya cargada | Cliente. La pregunta no provoca una petición al modelo ni una búsqueda web. La sincronización de la biblioteca y la reproducción sí pueden usar red. |
| Revisar una afirmación | Afirmación, cita, tipo de vínculo, respuesta e historial del diálogo. Algunas respuestas breves se resuelven por reglas. | Servidor y, si hace falta, OpenAI. Si se dicta, ElevenLabs transcribe. |
| Continuar una entrevista | Primera pregunta fija. Después, hasta ocho pares recientes de pregunta y respuesta. Cada respuesta se limita a 2.000 caracteres para este diálogo. | ElevenLabs transcribe y lee la pregunta, OpenAI redacta la siguiente. |
| Buscar fuentes desde una ficha | La consulta escrita, de 5 a 500 caracteres. La ficha sirve para asociar el resultado. No se adjunta la biblioteca completa. | OpenAI con búsqueda web obligatoria. Lo escrito puede contener información personal. |

[Archivo IA](../apps/mobile/src/app/%28tabs%29/archive.tsx) reconoce [formas de preguntar](../apps/mobile/src/lib/archive-intent.ts), normaliza palabras, [busca segmentos y citas](../apps/mobile/src/lib/archive-search.ts) y [construye respuestas](../apps/mobile/src/lib/archive-answer.ts). Puede pedir elegir un homónimo, diferenciar versiones, enlazar el segundo de audio y usar contexto contiguo en casos concretos. **Sí consulta transcripciones originales** cuando existen y utiliza el texto disponible en su ausencia. En documentos prioriza citas localizables y su contexto. No vuelve a escuchar el audio ni relee la foto. No hay índice semántico por vectores. Una reformulación o un sinónimo fuera de las reglas puede dar cero resultados aunque exista evidencia.

### Documentos, fotografías e internet

[La entrada documental](../apps/server/src/documents.ts) comprueba formato y acepta PDF, JPEG, PNG y WebP hasta 20 MiB. Se guarda el original. [La lectura visual](../apps/server/src/document-ai.ts) intenta respetar columnas y filas y permite declarar que no hay texto legible. La extracción usa ese texto como fuente. No hay un clasificador general de escenas, reconocimiento de familiares por la cara ni una garantía de lectura de manuscritos. Una cita exacta en una transcripción equivocada puede seguir siendo incorrecta frente a la imagen.

[La investigación externa](../apps/server/src/research.ts) conserva consulta, fecha, respuesta, enlaces y revisiones. El sistema valida los enlaces del resultado y sus posiciones. Puede haber texto sin referencias utilizables. Aceptar una referencia requiere una decisión motivada y evidencia confirmada vigente ligada a la persona. Si la evidencia cambia se revisa su vigencia. No se crea parentesco al buscar ni al aceptar. La comprobación de la correspondencia real entre la página y la persona sigue siendo humana. No se archiva una copia certificada de cada web.

## B · Qué está parcialmente resuelto

- **Entrevista por turnos.** Hasta 20 respuestas. Tras ocho segundos se puede avanzar con tres segundos de silencio si el dispositivo ofrece medición. Hay un límite de diez minutos por respuesta. El diálogo admite pausas y control manual, pero carece de escucha y conversación simultáneas. Al finalizar, [FFmpeg une respuestas a MP3 mono de 64 kb/s](../apps/server/src/interview.ts). Se conserva esa mezcla sin las preguntas sintéticas. Los ficheros individuales originales y la conversación completa pregunta-respuesta no quedan archivados como fuentes independientes.
- **Modo de ejemplo.** [Sin API o con demostración activada](../apps/mobile/src/state/LibraryProvider.tsx) se muestra una biblioteca de ejemplo. Ver historias en esa pantalla no acredita procesamiento real. La pregunta diaria rota por [reglas de información pendiente](../apps/mobile/src/lib/daily-question.ts). No analiza por sí sola el significado de todos los recuerdos.
- **Verificación.** En [IMG_3795](REVISION-IMG-3795.md) se localizaron las 16 citas en el texto. Solo 3 de 51 vínculos incluían ambos nombres completos en su cita y 20 de 76 menciones no tenían dato asociado. Las 127 propuestas quedaron pendientes. Esto mide cobertura literal en un documento, no una tasa de error del modelo.
- **Validación.** Pasaron 123 pruebas, tipos, análisis estático, compilación web y recorrido local en Chrome con datos ficticios. El proveedor simulado verifica el manejo de respuestas. No mide precisión real, disponibilidad, latencia ni facturación. Siguen abiertos iOS, Android, lectores de pantalla y sesiones con personas mayores.

## C, D y E · Dónde se origina un problema y qué lo corrige

| Síntoma | C · Código o diseño propio | D · Incertidumbre del modelo | E · Mejora de instrucciones y límite |
|---|---|---|---|
| Desaparece la rama familiar | En el caso revisado en fase 3 el segmento sí contenía la rama, pero la cita guardada era más corta. El resumen heredó la omisión. Falta la respuesta previa al filtro para asignar el origen exacto. | Puede recortar el sujeto o confundir quién dice «mi». | Pedir cita con sujeto y rama. Ya hay una recuperación limitada. Se necesita comprobar el pasaje antes de aceptar. |
| Se pierde una relación real | Se exige una cita literal en un segmento y se bloquean nombres incompletos en la revisión documental. | Puede invertir parentescos, asociar columnas o perder una negación. | Pedir un hecho por cita y ejemplos de dirección. Para frases partidas hacen falta varias referencias vinculadas. |
| Voz o persona equivocada | Asistir, hablar y ser mencionado son conceptos distintos. Las reglas de coincidencia pueden equivocarse. | Solapamientos, ruido y nombres infrecuentes dificultan la transcripción. | Pedir abstención y conservar dudas. Una instrucción de texto no separa voces mezcladas. |
| Archivo no entiende la consulta | Patrones y palabras limitados. No existe búsqueda por significado. | En este recorrido no participa un modelo generativo. | Cambiar instrucciones no tendría efecto. Medir consultas fallidas y mejorar recuperación. |
| Una entrevista olvida información o corta una pausa | Ventana de ocho turnos, truncamiento y umbral de silencio fijos. | Puede repetir preguntas o interpretar mal una respuesta. | Pedir preguntas cortas y neutrales ayuda. Ampliar memoria o permitir interrupciones requiere código. |
| El coste sube tras un fallo | [La cola](../apps/server/src/worker.ts) admite hasta tres intentos y puede repetir la transcripción tras fallar la extracción. La entrevista procesa turnos y vuelve a transcribir la mezcla. | Una respuesta incompleta o una indisponibilidad puede activar reintentos. | Limitar salida ayuda poco aquí. Guardar etapas y medir consumo evita trabajo repetido. |

**Para saber si una mejora funciona**, usar ejemplos autorizados con soluciones revisadas por dos personas. Medir nombres bien transcritos, cambios de voz correctos, parentescos en la dirección correcta, fusiones erróneas, cobertura de citas, respuestas con fuente correcta y abstenciones. Comparar por separado audio limpio, voces solapadas, manuscritos y documentos en columnas. Conservar métricas agregadas y evitar registrar textos privados por defecto.

## F · Cambios de arquitectura que conviene evaluar

1. **Medir antes de cambiar de modelo.** Registrar por tarea el modelo efectivo, segundos de audio, caracteres de voz, unidades de texto facturadas, llamadas web, reintentos, tiempo y coste. Usar identificadores internos y omitir el contenido. Separar el resultado intermedio de transcripción del trabajo de extracción.
2. **Recuperar más contexto con permiso.** Para preguntas libres, combinar nombres exactos y búsqueda por significado. Un candidato sería [text-embedding-3-small](https://developers.openai.com/api/docs/models/text-embedding-3-small), que representa textos por números, con [pgvector en PostgreSQL](https://supabase.com/docs/guides/database/extensions/pgvector). Indexar un millón de unidades de texto costaría unos 0,02 USD en ese modelo, aparte de base de datos. Filtrar por familia y permisos antes de recuperar. Reindexar al corregir o borrar. Conservar respuesta local cuando baste y exigir la cita aunque haya similitud.
3. **Vincular la evidencia con el original.** Admitir varios tramos por afirmación, página y región visual, y separar la lectura de la interpretación. Mantener el historial al dividir o fusionar identidades. Para historias largas, recuperar únicamente las fuentes necesarias.
4. **Cambiar el modelo de datos cuando corresponda.** Una identificación entre sesiones necesitaría consentimiento revocable, almacenamiento separado y borrado verificable. Una familia con más de dos progenitores requiere evolucionar restricciones, representación y pruebas. Ninguno se resuelve con una instrucción al modelo.

## G · Servicios y contrataciones

- **Se puede empezar con los proveedores actuales** para preguntas dirigidas, cronologías, perfiles, borradores de biografía y clips con FFmpeg. El coste importante es desarrollo, revisión y pruebas. La búsqueda semántica puede aprovechar PostgreSQL si se habilita la extensión y se dimensiona el índice.
- **Puede requerirse otro servicio** para fondos históricos de acceso restringido, reconocimiento especializado de escrituras antiguas, identificación vocal entre sesiones o custodia externa. Antes de contratar, probar una muestra y comprobar licencias, exportación, eliminación y coste por volumen. No hay un precio universal por acta o por identidad.
- **Para conservación duradera**, presupuestar una segunda ubicación independiente, comprobaciones de integridad, restauraciones y permisos de sucesión. Según el último [estado documentado](ESTADO-Y-FASES-V1.md), respaldo y clave estaban separados en el mismo Mac. Esto deja expuestos ambos a la pérdida del dispositivo.

## H · Viabilidad de las 15 capacidades solicitadas

Los horizontes son de planificación con una persona desarrolladora y revisión familiar disponible. Corto equivale a 0–3 meses, medio a 3–9 y largo a más de 9 o una dependencia externa importante. No son fechas comprometidas. **Las jornadas son estimaciones propias para una primera versión por separado**. Para convertirlas en dinero, multiplicar por la tarifa del equipo. A modo de escenario, 10 jornadas a 400 USD suman 4.000 USD. El consumo indicado es adicional, según los precios de I. No incluye licencias especiales ni revisión humana.

| Capacidad y horizonte | ¿Es viable hoy? Base disponible | Cambio y tecnología sugerida | Dificultad y coste aproximado | Riesgo y supervisión |
|---|---|---|---|---|
| 1. Entrevista natural · medio | Sí por turnos. Hay voz, transcripción y preguntas. | Añadir escucha continua, interrupciones y control de eco con Scribe Realtime, Luna y síntesis de voz. | Alta, 15–30 jornadas. Referencia actual 0,24 USD por 30 min. Solo escucha continua, 0,11 USD por 30 min. | Pausas mal interpretadas y latencia. Dar control manual y probar con personas mayores. |
| 2. Reconocer voces entre sesiones · largo | Posible bajo consentimiento. Hoy solo hay etiquetas por recuerdo. | Prueba separada de comparación vocal con muestras autorizadas, umbral de abstención, revocación y borrado. | Muy alta, 25–50 jornadas. Comparación local sin tarifa API, además de cómputo y evaluación especializada por cotizar. | Confundir familiares o identificar a quien no consintió. Confirmación humana en cada sugerencia. |
| 3. Memoria familiar persistente · corto para mejorar recuperación | Ya existe en la base. No se recupera por significado. | Índice mixto de texto y vectores con permisos, versiones y citas. | Media, 8–15 jornadas. Desde 0,02 USD por millón de tokens indexados más almacenamiento. | Recuperar información obsoleta o de otro espacio. Pruebas de aislamiento y revisión de fuentes. |
| 4. Parentescos avanzados · medio | Parcial. Hay adopción, exparejas, medios hermanos y reglas de filiación. | Ampliar relaciones con periodos y roles, revisar límite de progenitores y calcular caminos con algoritmos de grafos. | Alta, 15–30 jornadas. Cálculo local sin tarifa de modelo. | Confundir afinidad y filiación. La familia valida vínculos y excepciones. |
| 5. Investigación histórica automática · largo | Posible en fondos accesibles. Hoy solo búsqueda web bajo petición. | Conectores autorizados por archivo, referencias estables, cola de investigación y presupuesto máximo. | Muy alta, 25–60 jornadas para primeros fondos. Unas 0,04 USD por tres búsquedas más acceso y copias. | Homónimos, coberturas parciales y restricciones. Revisión genealógica obligatoria. |
| 6. Verificación documental · medio | Parcial. Ya hay citas, estados y comparación de orígenes. | Añadir página, coordenadas, huella de archivo y contraste entre fuentes independientes con Luna y reglas. | Alta, 12–25 jornadas. Dos documentos tipo, unos 0,025 USD de análisis. | Dos copias pueden depender del mismo original. Una persona comprueba autenticidad y lectura. |
| 7. Contradicciones · corto | Sí para algunos ciclos y fechas. Falta cobertura narrativa. | Normalizar hechos, fechas aproximadas y sujetos. Comparar por reglas y pasar solo casos dudosos a Luna. | Media, 6–12 jornadas. Reglas sin API, unos 0,002 USD por lote de 10.000 tokens de entrada y 2.000 de salida. | Fechas parciales o personas distintas. Mostrar versiones y dejar la resolución a la familia. |
| 8. Biografías · corto | Viable con fichas, eventos y citas. No hay generador completo. | Redacción por capítulos con Luna, citas por párrafo y control de afirmaciones sin fuente. | Media, 6–12 jornadas. Un borrador de 30.000 tokens de entrada y 6.000 de salida, 0,006 USD. | Inventar motivaciones o exponer datos. Revisión editorial y permisos antes de compartir. |
| 9. Clasificación fotográfica · medio | Viable para escenas y objetos. Hoy se intenta leer texto. | Añadir etiquetas editables, miniaturas y evaluación de Luna con imágenes, sin reconocer identidades automáticamente. | Media, 8–16 jornadas. 100 fotos a 2.000 tokens visuales y 200 de salida por foto, 0,03 USD más espacio. | Fechas o lugares falsos. Validar etiquetas y nombres manualmente. |
| 10. Clips de audio · corto | Sí. Hay tiempos, audio y marcadores. Falta exportación automática de tramos. | Seleccionar citas, ajustar bordes y generar copias con FFmpeg manteniendo el original. | Media, 4–9 jornadas. Sin IA adicional. Cien clips de un minuto a 64 kb/s ocupan 48 MB. | Cortes sin contexto o voces de terceros. Escucha y autorización antes de compartir. |
| 11. Manuscritos · medio | Lectura posible, calidad no medida. Se dispone de imagen y PDF. | Dividir por línea, conservar zonas dudosas y comparar Luna con un lector especializado en la escritura del fondo. | Alta, 12–25 jornadas. Dos a cuatro pasadas del ejemplo de diez páginas, 0,025–0,05 USD más servicio opcional. | Apellidos y abreviaturas antiguas. Transcripción humana paralela de campos esenciales. |
| 12. Perfiles multimedia · corto | Parcial. Fichas y fuentes ya enlazadas. | Galería con permisos, miniaturas, citas y clips vinculados mediante la base y Storage. | Media, 7–15 jornadas. 1 GB adicional fuera de cuota, 0,0213 USD al mes más transferencia. | Asociación incorrecta o datos privados. El propietario revisa cada asociación. |
| 13. Recuerdos de personas fallecidas · medio | Ya se conservan grabaciones y relatos. Falta custodia a largo plazo. | Archivo de originales, inventario exportable, permisos de legado y restauraciones ensayadas. No requiere imitar su voz. | Alta, 12–25 jornadas. Dos copias de 100 h a 64 kb/s, 5,76 GB. Equivalente a 0,123 USD al mes fuera de cuota, sin mínimos de otro proveedor. | Pérdida de acceso y desacuerdos familiares. Responsable humano y revisión de permisos. |
| 14. Cronologías personales y familiares · corto | Viables a partir de eventos. Falta vista global consolidada. | Ordenar intervalos, identificar fechas aproximadas y conservar versiones incompatibles con consultas SQL y vistas locales. | Media, 6–12 jornadas. Sin coste de modelo para datos existentes. | Falsa precisión. Revisar fechas dudosas y fuentes. |
| 15. Preguntas sobre lagunas · corto | Ya hay rotación por identidades, fechas, lugares y relaciones pendientes. | Priorizar por utilidad, recordar preguntas omitidas y usar Luna solo para reformular. | Baja a media, 3–7 jornadas. Reglas sin API o 0,00015 USD por pregunta con 1.000 tokens de entrada y 100 de salida. | Insistencia o recuerdos sensibles. Permitir omitir y no inferir hechos de una pregunta. |

**Orden sugerido.** Empezar por medir errores y gasto, mejorar recuperación y desplegar cronologías con citas. Después evaluar perfiles, clips y biografías privadas. Reservar la identificación de voces y la investigación a gran escala para cuando existan controles de consentimiento, fuentes y presupuesto. Esta propuesta no modifica el orden de entregas aprobado.

## I · Coste de operación

### Tarifas oficiales consultadas el 19 de diciembre de 2026

USD antes de impuestos. Se utiliza precio estándar de consumo, sin promociones, bonificaciones ni compromisos de volumen. Un token es una unidad de texto o representación de contenido que usa el proveedor para facturar. No equivale necesariamente a una palabra.

| Componente | Base de cálculo y fuente oficial |
|---|---|
| Transcripción y voz | [ElevenLabs API](https://elevenlabs.io/pricing/api) indica 0,20 USD/h para Scribe v2, 0,22 USD/h para Scribe v2 Realtime y 0,08 USD por 1.000 caracteres para Multilingual v2. Se presupone pago por uso. Si hay una suscripción, aplicar primero el saldo incluido. |
| Lenguaje y visión | [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) cuesta 0,10 USD por millón de tokens de entrada y 0,50 de salida en solicitudes de hasta 272.000 de entrada. Por encima, 0,20 y 0,75 para la solicitud completa. Se presupuesta salida facturable, incluido razonamiento, sin descuento por caché. |
| Internet | [Herramientas de OpenAI](https://developers.openai.com/api/docs/pricing) publica 10 USD por 1.000 llamadas de búsqueda más tokens de contenido. Una consulta puede invocar más de una búsqueda. |
| Base de datos y ficheros | [Supabase](https://supabase.com/pricing) ofrece 1 GB de archivos en Free. Pro parte de 25 USD al mes con 100 GB de archivos y exceso de 0,0213 USD por GB al mes. Salida de datos normal por encima de 250 GB a 0,09 USD/GB. La transferencia en caché tiene otra cuota y tarifa. |
| Servidor persistente | [Railway](https://railway.com/pricing) tiene mínimos de 5 USD al mes en Hobby y 20 en Pro, acreditados al uso. La salida de red cuesta 0,05 USD/GB. El uso de CPU, memoria y volúmenes puede superar el mínimo. |
| Sitio web | [Vercel](https://vercel.com/pricing) publica Hobby a 0 USD y Pro a 20 USD al mes como base. Presupuestar Pro para un uso profesional y revisar asientos y excesos. |

### Ocho escenarios comparables

Son estimaciones de consumo adicional, **no cargos observados**. Las cuotas se añaden una vez por mes. Las columnas de IA y búsqueda son USD por operación. La última fila es mensual. El espacio de los demás casos se cuenta sobre el archivo acumulado.

| Escenario | Transcripción | Lenguaje y visión | Voz | Búsqueda | Almacenamiento adicional | Total variable USD |
|---|---:|---:|---:|---:|---:|---:|
| Conversación de 10 min | 0,03333 | 0,00250 | 0 | 0 | Según cuota | **0,03583** |
| Conversación de 30 min | 0,10000 | 0,00640 | 0 | 0 | Según cuota | **0,10640** |
| Conversación de 60 min | 0,20000 | 0,01250 | 0 | 0 | Según cuota | **0,21250** |
| Entrevista de 30 min | 0,15200 | 0,01000 | 0,08000 | 0 | Según cuota | **0,24200** |
| Documento de 10 páginas | 0 | 0,01250 | 0 | 0 | Según tamaño | **0,01250** |
| 100 preguntas internas al Archivo IA | 0 | 0 | 0 | 0 | 0 | **0** |
| Investigación de una persona | 0 | 0,00525 | 0 | 0,03000 | Según cuota | **0,03525** |
| Conservar 100 horas durante un mes | 0 | 0 | 0 | 0 | 0 dentro de Pro o 0,06134–0,12269 por exceso | **0–0,12269** |

**Cómo reproducir las cifras**

- **Conversaciones.** Minutos divididos entre 60 por 0,20. A esto se añaden las entradas por 0,10 y las salidas por 0,50, ambas divididas entre un millón. Para 10, 30 y 60 minutos se suponen respectivamente 10.000/3.000, 24.000/8.000 y 45.000/16.000 tokens de entrada/salida acumulados entre extracción, comprobación y resumen. Incluyen instrucciones, árbol, citas y salidas estructuradas. La velocidad al hablar, cantidad de personas y tamaño del árbol modifican esos volúmenes. Sin vínculos se puede omitir la segunda lectura.
- **Entrevista.** De 30 minutos, 24 son respuestas y seis son preguntas, pausas y esperas. Diez respuestas iguales, nueve procesadas para continuar y la última terminada directamente al guardar. Se transcriben 21,6 minutos por turnos y los 24 de la mezcla final. Las diez preguntas suman 1.000 caracteres de voz. Se estiman 50.000 tokens de entrada y 10.000 de salida incluyendo historial y análisis final. Si se procesan los diez turnos completos, la transcripción sube a 0,16 USD y puede generarse otra pregunta.
- **Documento.** 50.000 tokens de entrada equivalentes y 15.000 de salida sumando lectura, extracción y comprobación. Un [PDF puede aportar texto e imagen por página](https://developers.openai.com/api/docs/guides/file-inputs). El precio depende de resolución, densidad y cantidad de vínculos. Con la mitad o el triple de tokens, serían 0,00625–0,03750 USD. El número de páginas por sí solo no fija el coste.
- **Archivo e investigación.** Cien preguntas internas sobre datos cargados no se facturan como llamadas. Escuchar audio, sincronizar y abrir archivos sí puede consumir transferencia. Para una persona se suponen tres llamadas web en total, 30.000 tokens de entrada con contenido recuperado y 4.500 de salida entre respuestas. Diez llamadas con el mismo volumen de texto costarían 0,10525 USD. No incluye pagar por un acta, descargar fondos privados, leer documentos adicionales ni contratar a un investigador.
- **Espacio.** 100 × 3.600 segundos × 64.000 bits/s ÷ 8 = 2,88 GB decimales. A 128 kb/s son 5,76 GB. El cliente solicita 64 kb/s en móvil y en entrevista. La grabación web ordinaria hereda opciones del navegador y los archivos importados pueden ser mucho mayores. Pro cubre ambos ejemplos si queda espacio. Free no cubre por sí solo el conjunto. Una reproducción íntegra de 2,88 GB desde Railway supone unos 0,144 USD de salida antes de créditos, y puede consumir también salida de Supabase. Conservar no implica retranscribir. Transcribir esas 100 horas una vez serían 20 USD antes de extracción.

### Presupuesto mensual orientativo

Ejemplo de uso mensual de una familia o grupo pequeño con 20 conversaciones de media hora, 4 entrevistas de media hora, 10 documentos de diez páginas, 5 investigaciones y 100 preguntas internas. IA y búsquedas suman **3,39725 USD**. Se asumen 100 horas acumuladas en Storage, un proyecto, un servidor y un usuario de pago de la plataforma web cuando corresponda.

| Escenario | Cuotas base | IA y búsqueda | Total aproximado al mes |
|---|---:|---:|---:|
| Personal, si cumple condiciones de Hobby · Supabase Pro, Railway Hobby, Vercel Hobby | 30 | 3,40 | **33,40 USD** |
| Profesional · Supabase Pro, Railway Pro, Vercel Pro | 65 | 3,40 | **68,40 USD** |
| Profesional con diez veces las operaciones, aún dentro de cuotas | 65 | 33,97 | **98,97 USD** |

Los totales son referencias de planificación. Si Railway consume 12 USD con Hobby, se cuentan 12 en lugar de 5. Si se duplica solo el volumen de tokens del ejemplo mensual, se añaden unos 0,32 USD. Si se repiten todas las transcripciones una vez, se añaden 2,61 USD. Las cuotas contratadas, el consumo real, el tráfico y los reintentos son decisivos. Quedan fuera impuestos, cambio de moneda, dominio, tiendas móviles, soporte, copias independientes, licencias, trabajo del equipo y revisión humana.

**Siguiente decisión de presupuesto.** Contrastar durante un mes los recibos de los proveedores con el número de audios, documentos y búsquedas completadas. Medir aparte fallos, reintentos y casos revisados. El indicador útil es el coste por recuerdo correctamente atribuido y verificable.
