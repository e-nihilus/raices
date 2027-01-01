# Origins · Plan de mejora por fases

**Fase 5 en curso** — 12 tareas completadas de 13. **5.10** está implementada y probada en local. Falta validar el inicio sin ayuda con personas mayores. La fase 4 está completada con 9 de 9 tareas. La fase 3 mantiene 23 de 25 tareas cerradas. **3.24** y **3.25** están implementadas y probadas en local. Quedan la validación con VoiceOver y TalkBack en dispositivos y las sesiones de lenguaje con usuarios. La fase 2 está completada con 10 de 10 tareas. La fase 1 mantiene 13 de 14 tareas verificadas y **1.14 sigue abierta**. La publicación móvil continúa bloqueada. Este documento recoge la auditoría general de la versión 0.3.0 y sirve para registrar el avance.

## Cómo trabajar con el plan

1. Escoge una casilla y comprueba su situación en la versión actual. Si ya está resuelta, registra la evidencia y evita duplicar la implementación.
2. Reproduce el problema o describe el resultado esperado con datos ficticios. Anota qué ocurre antes del cambio.
3. Trabaja en una entrega pequeña. Separa los cambios de comportamiento, las migraciones, el formato y la retirada de código.
4. Comprueba el criterio de aceptación de la fila y los casos de la [matriz de pruebas](#pruebas) que correspondan. Añade una prueba de regresión cuando sea posible.
5. Registra el resultado en la [bitácora](#bitacora). Marca la casilla solo cuando se haya verificado. Si falta un dispositivo, una decisión o una medición, deja la tarea abierta y anota el bloqueo.

**Esfuerzo orientativo** — S indica un cambio localizado, M afecta a varias piezas de un flujo y L requiere dividir la tarea en entregas y medir o validar por etapas. No son estimaciones de calendario.

| Fase | Objetivo | Empezar cuando… | Cierre esperado |
| --- | --- | --- | --- |
| [1. Fiabilidad](#fase-1) | Proteger originales y corregir mensajes engañosos | Ahora | Estados coherentes, recuperación probada y pendientes de publicación documentados |
| [2. Rendimiento](#fase-2) | Mantener fluida una biblioteca grande | Se disponga de datos sintéticos y pruebas de integridad | Comparativa antes y después, con resultados equivalentes |
| [3. Experiencia de uso](#fase-3) | Reducir pasos y facilitar la lectura | Estén claros los estados del flujo que se modifica | Flujos completos comprobados con accesibilidad |
| [4. Arquitectura](#fase-4) | Reducir complejidad y código prescindible | Haya pruebas del comportamiento que se va a extraer | Responsabilidades separadas sin regresiones |
| [5. Producto](#fase-5) | Conectar historias, personas, documentos y preguntas | Las funciones de base sean fiables | Cada función elegida aporta un resultado comprobable |

El orden es una recomendación. Las validaciones físicas pueden continuar en paralelo con el desarrollo. Las propuestas de la fase 5 son opcionales. La publicación móvil depende de la [validación de seguridad](SEGURIDAD-FASE-4.md), no de completar todas las ideas de producto.

## Punto de partida

La auditoría inspeccionó unas 40.300 líneas del cliente, servidor y código compartido, incluidos cambios locales. Las observaciones de interfaz proceden del código. Falta contrastarlas en pantallas y dispositivos reales. Los riesgos de rendimiento son hipótesis hasta obtener mediciones.

| Comprobación durante la auditoría | Resultado |
| --- | --- |
| TypeScript de móvil y servidor, ESLint del cliente y comprobación de diferencias de Git | Correctos |
| Pruebas seleccionadas de árbol, apellidos, perspectivas, preferencias, acciones de grabación y diálogo de voz | 51 superadas de 51 ejecutadas |
| TypeScript con detección adicional de variables y parámetros sin uso | Dos incidencias, [resueltas en 4.6](#limpieza-46) |
| Integración completa, navegación interactiva, rendimiento y dispositivos físicos | Pendientes de comprobar en esta revisión |

### Valoración orientativa inicial

| Área | Nota sobre 10 | Qué conviene comprobar |
| --- | ---: | --- |
| Concepto | 9 | Que el usuario perciba qué ha conservado |
| Funcionalidad | 8,5 | Que una acción lleve a la siguiente sin perder contexto |
| Interfaz | 7 | Pasos, comprensión y desplazamiento hasta la acción principal |
| Grabación y entrevistas | 8 | Recuperación de originales en cada modo |
| Árbol | 8 | Facilidad de edición y navegación con muchas personas |
| IA | 8 | Trazabilidad de las respuestas y correcciones |
| Accesibilidad | 7,5 | Uso autónomo con letra grande y lector de pantalla |
| Arquitectura | 6,5 | Responsabilidades por módulo y facilidad de probarlo |
| Rendimiento potencial | 6 | Consultas, transferencias, memoria y tiempo de respuesta |
| Pruebas | 8 | Cobertura de procesos completos |
| Preparación para publicar | 5 | Evidencias físicas, preproducción y piloto |

Son valoraciones cualitativas de la auditoría. Para valorar el progreso se usarán las pruebas y mediciones de cada fase.

### Qué conservar durante las mejoras

- Fuentes originales, historial de correcciones, distinción entre sugerencia y confirmación y acceso a las evidencias.
- Grabación local, consentimiento, separación de cuentas y diferencias necesarias entre web y móvil.
- Procesamiento en segundo plano, límites de consumo y resultados intermedios de [worker.ts](../apps/server/src/worker.ts) para evitar repetir trabajo ya realizado.
- Compatibilidad con bibliotecas anteriores, migraciones, recuperación y limpieza de datos.
- Perspectivas del árbol, pruebas de parentesco, alternativas a la voz, preferencias visuales y controles accesibles.
- Identidad visual de Origins, con tipografía editorial, colores cálidos y verdes, botones grandes y estados explicados con texto.

<a id="fase-1"></a>
## Fase 1 · Fiabilidad, privacidad y correcciones

**Objetivo.** Que una persona pueda confiar en lo que se ha guardado, lo que sigue pendiente y la fuente de cada dato.

### Primera entrega recomendada · Estados de los recuerdos

Archivos principales: [Recuerdos](../apps/mobile/src/app/%28tabs%29/memories.tsx), [tarjeta](../apps/mobile/src/components/MemoryCard.tsx) y [resumen](../apps/mobile/src/app/saved.tsx).

- [x] **1.1 · S · Corregir filtros.** Los [grupos explícitos](../apps/mobile/src/lib/memory-filters.ts) separan los fallos de los trabajos activos. «Todos» permanece visible. Los demás filtros muestran su recuento y se ocultan si no tienen recuerdos. Los recuentos corresponden a la biblioteca completa, antes de aplicar la búsqueda. Si la sincronización vacía el grupo seleccionado, la vista vuelve a «Todos» y mantiene el texto de búsqueda.
- [x] **1.2 · S · Corregir estados vacíos.** Solo una biblioteca vacía invita a grabar. Si la búsqueda no encuentra nada en toda la biblioteca, «Borrar búsqueda» conserva el filtro. Si hay coincidencias en otros grupos, «Quitar filtro» conserva el texto y muestra esas coincidencias. En «Todos», sin búsqueda y con recuerdos, un aviso indica si no hay errores de análisis sin ocultar la lista.
- [x] **1.3 · S · Alinear tarjeta y resumen.** La tarjeta, el resumen y el detalle comparten [estados por recuerdo](../apps/mobile/src/lib/memory-status.ts). Cada subida se identifica por su ID. La tarjeta orienta al usuario ante un fallo y el [panel de procesamiento](../apps/mobile/src/components/MemoryProcessing.tsx) muestra el diagnóstico y permite reintentar cuando el servidor lo admite. El resumen terminado muestra el texto disponible y los recuentos reales de fragmentos, datos y acontecimientos. Se distingue «Solo transcripción» de «Audio no disponible» cuando tampoco hay texto.

| Estado interno | Grupo | Mensaje o acción esperada |
| --- | --- | --- |
| `local` | En este dispositivo | Indicar que solo existe una copia local y ofrecer envío o copia |
| `queued` | Procesando | En cola |
| `transcribing` | Procesando | Transcribiendo |
| `extracting` | Procesando | Organizando recuerdos |
| `ready` | Listos | Abrir resultados y fuentes |
| `failed` | Requieren atención | Explicar el fallo y ofrecer reintento |

Separar el estado del análisis de la ubicación del audio. La ausencia de audio disponible no se deduce únicamente de `ready`.

### Integridad de los datos y acciones

- [x] **1.4 · S · Cita original.** [Revisión](../apps/mobile/src/app/review.tsx) muestra una cita intacta una sola vez y, si ha cambiado, la versión conservada seguida de la corregida. [La API](../apps/server/src/store.ts) indica si la fuente corresponde a la captura inicial o a la migración del archivo. En bibliotecas antiguas sin procedencia, [las etiquetas](../apps/mobile/src/lib/review-quotes.ts) distinguen una versión conservada de los casos en que solo se dispone de la actual.
- [x] **1.5 · S · Botón de preguntas.** En [coincidencias](../apps/mobile/src/app/candidate.tsx), «Elegir modo de grabación» abre el [selector](../apps/mobile/src/app/conversation-mode.tsx) sin iniciar la grabación. «Volver» recupera la misma coincidencia. Si ya hay una grabación en curso, se muestra un aviso en lugar del botón. «Preparar pregunta» permite guardar la duda sobre ambas fichas desde [5.2](#preguntas-52).
- [x] **1.6 · S · Categoría documental.** El [formulario](../apps/mobile/src/app/relic.tsx) y la API aplican las [mismas reglas](../packages/shared/src/document-file.ts). «Fotografía antigua» admite JPG, PNG y WebP. «Vídeo» admite exclusivamente MP4. Las demás categorías admiten imágenes y documentos PDF, DOCX, TXT, Markdown y GEDCOM. El formulario comprueba los metadatos disponibles al seleccionar y cambiar de categoría, conserva el archivo ante una incompatibilidad y bloquea el envío hasta corregirla. El servidor comprueba el contenido y aplica los límites de tamaño y texto.
- [x] **1.7 · M · Guardado confirmado con sincronización fallida.** Tras la confirmación del servidor, la [entrevista por turnos](../apps/mobile/src/app/interview.tsx), el [documento](../apps/mobile/src/app/relic.tsx), la [corrección](../apps/mobile/src/components/Corrections.tsx) y la [revisión de datos](../apps/mobile/src/app/review.tsx) muestran un [estado de guardado](../apps/mobile/src/components/SavedUpdate.tsx). Si falla la lectura, «Reintentar actualización» solo consulta la biblioteca. Antes de abrir el [resumen](../apps/mobile/src/app/saved.tsx) o el detalle del documento, se [comprueba que el identificador ya figura en la biblioteca](../apps/mobile/src/lib/confirmed-save.ts). Si el servidor rechaza la escritura, el formulario sigue disponible.

### Recuperación de audio · Prioridad crítica

El [diagnóstico de 1.8](#interrupciones) reprodujo referencias inaccesibles, copias sin enlazar y duplicados con datos ficticios. El [ciclo de guardado de 1.9](#guardado-audio) conserva la operación al reintentar dentro de la sesión. La [recuperación de 1.10](#reinicio-audio) permite continuar tras reabrir la cuenta cuando existe un archivo legible.

- [x] **1.8 · M · Reproducir interrupciones.** Probar parada del grabador, cambio del modo de audio, lectura de URI, registro del original, cifrado, escritura del índice y navegación. Forzar un fallo en cada paso y anotar qué copia queda disponible. Diferenciar web, grabación nativa, manos libres, importación y entrevista.
- [x] **1.9 · L · Unificar el ciclo de guardado.** Separar «grabando», «finalizando», «original protegido», «guardando», «guardado» y «pendiente de recuperación». Conservar una referencia estable al original y evitar dobles pulsaciones. Mostrar reintento, recuperación o descarte confirmado según el caso. Probar que dos reintentos generan un solo recuerdo.
- [x] **1.10 · L · Recuperar tras reiniciar.** Detectar operaciones interrumpidas al desbloquear la cuenta correcta. Verificar archivo, duración, marcas, participantes y reproducción antes de retirar temporales. Si una plataforma no puede conservar el original tras cerrar, informar del límite antes de grabar y documentar el caso. Comprobar que descartar elimina únicamente los archivos propios.

### Privacidad y publicación

- [x] **1.11 · M · Navegador compartido.** Revisar [almacenamiento web](../apps/mobile/src/lib/private-store.web.ts), [audio web](../apps/mobile/src/lib/audio-files.web.ts) y [limpieza](../apps/mobile/src/lib/local-cleanup.ts). Documentar qué permanece en AsyncStorage e IndexedDB, qué ocurre al salir y cómo borrar la copia local. Probar dos cuentas consecutivas. Evaluar un modo temporal explicando qué se perdería al cerrar.
- [x] **1.12 · M · Información sobre proveedores.** Para grabación local, transcripción, análisis, entrevista en directo, consultas de voz, reconocimiento y exportación, indicar qué se envía, a quién, cuándo y cómo detenerlo o eliminarlo. Comprobar la explicación con los flujos reales, el envío automático desactivado y el consentimiento retirado. Consultar [Privacidad](PRIVACIDAD.md).
- [x] **1.13 · M · Copias pendientes.** Mostrar cantidad y duración de grabaciones que solo están en el dispositivo. Permitir revisar la lista, seleccionar envíos o preparar una copia cifrada. Comprobar que la copia se puede abrir y que cancelar una exportación no se interpreta como copia completada.
- [ ] **1.14 · L · Evidencias de publicación.** Ejecutar los casos aplicables de [Seguridad fase 4](SEGURIDAD-FASE-4.md), [Preproducción](PREPRODUCCION.md) y [Validación](VALIDACION.md). Incluir disco lleno, baja de cuenta, migraciones, biometría, pantalla bloqueada, restauración, limpieza de temporales, revocación y piloto. Registrar versión, dispositivo, resultado y evidencia por plataforma.
  - [x] Ejecutar la validación local y registrar los resultados por plataforma en [Seguridad fase 4](SEGURIDAD-FASE-4.md#registro-local-de-114).
  - [ ] Completar preproducción y proveedores con un entorno aislado desplegado.
  - [ ] Verificar H1–H8 en dispositivos físicos iOS y Android y documentar los tres incidentes críticos.
  - [ ] Registrar el piloto y reevaluar la revisión compilada con `security:release`.


**Cierre.** Cada estado tiene una acción comprensible, las fuentes conservan su procedencia y las pruebas de interrupción dejan claro qué puede recuperarse. La revisión de seguridad vigente mantiene bloqueada la publicación móvil. Actualizar esa decisión solo con la evidencia correspondiente.

<a id="fase-2"></a>
## Fase 2 · Rendimiento y sincronización

**Objetivo.** Que procesar una conversación tenga un coste proporcionado al cambio. La [referencia de 2.1](#banco-21) registra las primeras mediciones locales antes de optimizar.

### Medir antes de optimizar

- [x] **2.1 · M · Banco de pruebas.** Preparar bibliotecas sintéticas pequeña, mediana y grande. Incluir una con 500 recuerdos, 1.000 personas, audios largos, documentos, eventos, versiones corregidas y relaciones. Registrar equipo, plataforma, base de datos, red y volumen exacto. Repetir las mismas operaciones antes y después, con caché fría y caliente.
- [x] **2.2 · S · Fijar objetivos por operación.** Registrar mediana y percentil 95 cuando haya suficientes muestras. Acordar umbrales a partir de la referencia inicial. Guardar métricas agregadas sin texto familiar, nombres ni audio. Comparar además los identificadores, permisos, fuentes y resultados devueltos.

**Criterio conservador.** Mantener o mejorar cada operación, priorizando consultas y bytes. La tabla resume la biblioteca grande. Los pares representan frío y caliente, en ese orden. Las [mediciones de 2.2](#objetivos-22) detallan los límites por tamaño y cómo repetirlas. «Después» queda reservado para las optimizaciones.

| Operación | Indicador | Antes | Objetivo | Después |
| --- | --- | --- | --- | --- |
| Abrir biblioteca | Mediana y p95 hasta contenido utilizable, tamaño de respuesta | Mediana 734 / 743,5 ms · p95 840 / 875 ms · 1.855.915 bytes | No superar cada tiempo ni el tamaño de la respuesta completa | 2.9 · Mediana 251,5 / 144,5 ms · p95 318 / 178 ms · 1.855.915 bytes |
| Consultar biblioteca | Consultas SQL y duración HTTP | 3.920 consultas · mediana 479,8565 / 449,6335 ms · p95 501,503 / 481,86 ms | En 2.4, ≤ 98 consultas y sin regresión de tiempos | [31 consultas · mediana 88,32 / 56,08 ms · p95 97,46 / 57,44 ms](#sql-24) |
| Actualizar la biblioteca sin cambios | Bytes de respuesta y escrituras locales | 1.855.915 bytes · 1 escritura | Evitar la descarga y escritura completas | [70 bytes · 0 escrituras](#sync-25) |
| Renombrar un recuerdo corto y actualizar | Bytes por respuesta de actualización | 1.855.916 bytes | Conservar el resto de la biblioteca en el dispositivo | [2.483 bytes · 1 recuerdo](#sync-25) |
| Procesar un recuerdo durante dos minutos sin cambios | Peticiones, bytes y escrituras locales tras la carga inicial | 24 peticiones · 44.542.128 bytes · 24 escrituras | En 2.3, ≤ 24 consultas de estado, ≤ 24.576 bytes, cero descargas completas y cero reescrituras | [23 consultas · 3.289 bytes · 0 descargas completas · 0 escrituras](#estados-23) |
| Escribir una búsqueda | Tiempo hasta mostrar resultados en web | Mediana 37 / 40,5 ms · p95 40 / 47 ms | No superar cada tiempo y conservar coincidencias y orden | [2.9 · Primer resultado y recuento · mediana 12 / 8,5 ms · p95 14 / 11 ms](#listas-29) |
| Calcular posiciones del árbol | Mediana y p95 de `realMapLayout` en Node | 20,905 / 21,244 ms | Conservar coordenadas y reducir trabajo repetido | [0,794 / 0,903 ms](#indices-26) |
| Grabar con el árbol montado | Actualizaciones de React y pico de memoria JS | 20 actualizaciones en 5 s · hasta 364,2 MB | Provisionalmente ≤ 20 en 5 s y ≤ 364,2 MB, sin perder audio | [2.10 · 5 actualizaciones · hasta 24,56 MB en modo convencional y 48,38 MB en manos libres · audio decodificado](#arbol-210) |
| Desplazar lista y árbol | Fluidez, memoria JS y elementos montados | Lista 500 tarjetas · árbol 1.000 fichas | Lista ≥ 60 fps y ≤ 46,1 MB · árbol ≥ 59 fps y ≤ 496,3 MB. No aumentar elementos montados | [2.10 · Lista 60,4 fps y hasta 22,58 MB · árbol 59,7 fps y hasta 35,19 MB en modo convencional](#arbol-210) |

### Servidor y transferencia

- [x] **2.3 · M · Consultar solo estados.** [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx) consulta las etapas y revisiones de los audios y documentos activos. Los cambios de etapa se muestran en memoria. Al finalizar o fallar se actualiza la biblioteca y cesa el sondeo si no quedan trabajos. [Pruebas y resultados](#estados-23).
- [x] **2.4 · L · Agrupar SQL.** [La biblioteca](../apps/server/src/store.ts) carga por familia los segmentos, afirmaciones, acontecimientos, personas, voces y documentos. En el banco de pruebas, los tres tamaños requieren 31 consultas por petición. [Comprobaciones en SQLite y PostgreSQL, tiempos y salvedades](#sql-24).
- [x] **2.5 · L · Sincronización incremental.** Índice por familia y cuenta, detalle por identificador, cambios y eliminaciones explícitas. Recuperación completa ante revisiones caducadas y compatibilidad con la API anterior. [Verificación de concurrencia, búsqueda sin red, audios pendientes y transferencia](#sync-25).

### Cliente

- [x] **2.6 · M · Índices reutilizables.** Mapas por identificador y vínculos por persona, separados por cuenta, versión de biblioteca y fuente. Verificada la equivalencia tras fusionar, eliminar y renombrar. [Mediciones, pruebas y límites de memoria](#indices-26).
- [x] **2.7 · M · Búsqueda de recuerdos.** Sin lectura de transcripciones con la consulta vacía. Índice en memoria por recuerdo y por participante visible, con actualización incremental. Verificados título, resumen, segmentos, tildes, nombres sin mención oral y alias sin conexión. [Mediciones y límites](#busqueda-27).
- [x] **2.8 · M · Aislar el grabador.** Duración y nivel separados del estado general en grabación convencional y manos libres. Verificados contador, pausa, onda, guardado y ausencia de renderizados de Recuerdos y Familia durante el avance del reloj. [Comparación y pruebas](#grabador-28).
- [x] **2.9 · M · Listas extensas.** Recuerdos, personas y documentos de Archivo IA usan una lista virtualizada por pantalla. Verificados orden, foco de búsqueda, retorno a la misma posición, reproducción y grabación. [Alcance, mediciones y criterio para afirmaciones](#listas-29).
- [x] **2.10 · L · Árbol grande.** Fichas limitadas al área visible con margen. Parentescos y líneas completos. Verificados zoom, desplazamiento, cambio de perspectiva, selección fuera de pantalla y plegado simulado. [Resultados y cierre de la fase](#arbol-210).

**Cierre local.** Tabla actualizada y recorridos con dos cuentas, desconexión y servidor anterior verificados. Se conserva la lectura completa de la biblioteca como alternativa. [Resultados y límites](#arbol-210).

<a id="fase-3"></a>
## Fase 3 · Interfaz y procesos de uso

**Criterio de diseño.** Conservar la página Grabar tal como quedó tras recuperar el diseño de 3.1. En las demás pantallas se puede ajustar el diseño cuando ayude a completar la tarea.

**Objetivo.** Que grabar, encontrar una historia y comprobar un dato requieran pocos pasos comprensibles. Validar las propuestas con usuarios antes de extenderlas a toda la aplicación.

### Inicio y grabación

- [x] **3.1 · M · Priorizar la acción principal.** [Inicio](../apps/mobile/src/app/%28tabs%29/index.tsx) conserva las tarjetas Escuchar y Entrevistar, el botón circular «Grabar» y los controles originales de participantes y voz por preferencia de diseño. Se mantienen los nombres accesibles según el modo y los avisos actualizados debajo de «Importar audio». [Capturas y pruebas](#inicio-31).
- [x] **3.2 · S · Participantes.** Se puede grabar sin elegir personas y añadirlas o quitarlas desde el [resumen de guardado](../apps/mobile/src/app/saved.tsx) y la ficha del recuerdo. El desplegable resume los nombres y cada selección queda vinculada a su conversación. [Captura y pruebas](#participantes-32).
- [x] **3.3 · M · Controles durante la grabación.** En la [grabación en curso](../apps/mobile/src/app/recording.tsx) se han ordenado estado, duración, señal, pausa, minimización y guardado. Se mantienen las marcas por voz con hora y opción de deshacer. El descarte requiere confirmación. [Historial de 3.3](#grabacion-33) y [diseño vigente](interfaz/3.5-notas.png).
- [x] **3.4 · M · Calidad y recursos.** Avisos discretos de silencio, volumen bajo, poco espacio y cambios de entrada. Verificado en local con dispositivos simulados. La prueba física de Bluetooth queda en 1.14. [Plataformas, umbrales y capturas](#calidad-34).
- [x] **3.5 · M · Notas con marca de tiempo.** Se puede escribir durante la grabación o en pausa. Cada nota conserva el instante del audio y se muestra separada de la transcripción al guardar y abrir el recuerdo. [Capturas, recuperación y pruebas](#notas-35).
- [x] **3.6 · M · Resumen tras guardar.** El [resumen](../apps/mobile/src/app/saved.tsx) confirma el guardado, explica cuándo salir y da acceso al título, duración, participantes y reproducción. Muestra las etapas del análisis y los resultados disponibles. Incluye «Ver recuerdo» y «Grabar otra conversación». [Capturas, estados y pruebas](#resumen-36).

**Prueba de uso.** Pedir a una persona que nunca haya utilizado Origins que empiece a grabar, destaque una frase, pause, reanude y encuentre el audio guardado. Registrar tiempo, pulsaciones y puntos en los que necesitó ayuda. Repetir con letra grande.

### Recuerdos y reproducción

- [x] **3.7 · M · Organización.** [Recuerdos](../apps/mobile/src/app/%28tabs%29/memories.tsx) permite ordenar por grabación o fecha histórica, agrupar por periodo o persona, filtrar por participante, favoritos y destacados, y leer el fragmento coincidente. Se distinguen las fechas aproximadas y desconocidas. [Criterios y pruebas con 1.1](#organizacion-37).
- [x] **3.8 · M · Acciones múltiples.** [Selección de recuerdos](../apps/mobile/src/components/MemoryBatch.tsx) para añadir o quitar favoritos y preparar un ZIP cifrado. Recuento, revisión previa, resultado por recuerdo y reintento de pendientes. [Capturas, cancelación y fallo parcial](#acciones-38).
- [x] **3.9 · M · Detalle del recuerdo.** La [ficha](../apps/mobile/src/app/memory/%5Bid%5D.tsx) separa Resumen, Texto, Personas y Datos. El reproductor mantiene la posición al cambiar de sección. [Pruebas, fuentes y opciones de gestión](#detalle-39).
- [x] **3.10 · M · Reproducción sincronizada.** El [reproductor](../apps/mobile/src/components/AudioPlayer.tsx) resalta el fragmento activo, permite saltar al tocar el texto y recupera la posición por cuenta, recuerdo y pista. [Comprobaciones y capturas](#reproduccion-310).
- [x] **3.11 · M · Lectura limpia.** [Leer historia](../apps/mobile/src/app/reading/%5Bid%5D.tsx) muestra el resumen, la transcripción y las fotografías relacionadas autorizadas. Cada párrafo permite volver a la fuente. Compartir la copia de texto exige revisarla y confirmarla. [Pruebas, permisos y capturas](#lectura-311).

### Revisión y evidencias

- [x] **3.12 · M · Confirmación directa.** La [revisión de recuerdos](../apps/mobile/src/app/review.tsx) permite confirmar datos simples sin IA, corregir por escrito o por voz, expresar dudas y aplazar. Los cambios de parentesco muestran el antes y el después y requieren confirmación explícita. [Comprobaciones y capturas](#confirmacion-312).
- [x] **3.13 · M · Acceso al testimonio.** La [fuente de cada dato](../apps/mobile/src/components/ClaimSource.tsx) distingue interpretación, cita, corrección y confirmación familiar. Permite escuchar el fragmento o abrir el documento y avisa cuando falta respaldo literal. [Comprobaciones y capturas](#testimonio-313).
- [x] **3.14 · M · Aplazamiento persistente.** «Revisar más tarde» guarda los aplazamientos por cuenta en este dispositivo. Desde Recuerdos se pueden [recuperar los datos](../apps/mobile/src/app/review.tsx) de uno en uno o todos juntos. [Comprobaciones y capturas](#aplazamiento-314).

### Familia y fichas

- [x] **3.15 · M · Explorar y editar.** En [Familia](../apps/mobile/src/app/%28tabs%29/family.tsx) priorizar explorar, buscar, cambiar perspectiva, abrir fichas y escuchar historias. Agrupar alta, edición, fusión, voz y propuestas en un menú de edición. Mantener visibles los errores de sincronización y la vuelta a la referencia. [Comprobaciones y capturas](#familia-315).
- [x] **3.16 · M · Vistas del árbol.** Incorporar ramas plegables, generaciones visibles, ascendientes, descendientes y familia cercana. Reutilizar el cálculo de [FamilyExplorer](../apps/mobile/src/components/FamilyExplorer.tsx) para mostrar solo el recorrido entre dos personas. Verificar que ocultar una rama no modifica ningún dato. [Comprobaciones y capturas](#vistas-316).
- [x] **3.17 · S · Homónimos.** Sustituir sufijos técnicos en [edición por voz](../apps/mobile/src/app/voice-tree.tsx) y explorador por parentesco, año, alias o lugar cuando estén disponibles. Reservar el ID para casos sin otra distinción. Probar dos personas con el mismo nombre y fechas incompletas. [Comprobaciones y capturas](#homonimos-317).
- [x] **3.18 · M · Ficha personal.** En [person](../apps/mobile/src/app/person/%5Bid%5D.tsx), ordenar fotografía, nombre, fechas, parentesco, voz, historias, cronología, archivos, familia cercana y dudas. Mostrar solo acciones disponibles. Comprobar que las fechas y relaciones conducen a su evidencia cuando exista. [Comprobaciones y capturas](#ficha-318).

### Archivo, documentos y accesibilidad

- [x] **3.19 · M · Archivo comprensible.** Diferenciar preguntas, exploración y aportación de documentos en [Archivo IA](../apps/mobile/src/app/%28tabs%29/archive.tsx). Ajustar la promesa del buscador a nombres y alias hasta añadir parentescos reales. Identificar si cada respuesta procede del árbol, conversación, documento, deducción o dato pendiente. Enlazar la fuente y explicar la incertidumbre. [Comprobaciones y capturas](#archivo-319).
- [x] **3.20 · M · Importación documental.** Previsualizar, sugerir categoría y ofrecer abrir el documento existente si la comprobación de duplicados lo permite. Añadir fechas aproximadas y, en otra entrega, selección múltiple con progreso y reintento por archivo. Probar formatos admitidos, tamaño límite y documento repetido. [Comprobaciones y capturas](#importacion-320).
- [x] **3.21 · L · Fotografías y escaneo.** Separar captura con cámara, giro y recorte, perspectiva, escaneo multipágina y etiquetas manuales de personas. Solicitar permisos cuando se necesiten. Comprobar cancelación, conservación del original y corrección de etiquetas. [Comprobaciones y capturas](#escaneo-321).
- [x] **3.22 · M · Paleta y tipografía.** Sustituir colores fijos por funciones de la paleta para aviso, éxito, información, acción destructiva, texto secundario y selección. Revisar fondos claros personalizados y fuentes explícitas con modo oscuro, alto contraste y fuente sencilla. [Comprobaciones y capturas](#paleta-322).
- [x] **3.23 · S · Navegación inferior.** Conservar cuatro pestañas. En [el diseño de pestañas](../apps/mobile/src/app/%28tabs%29/_layout.tsx), revisar la altura que conserva el máximo medido. Subir y bajar la escala sin reiniciar y comprobar que las etiquetas se ajustan en móvil y tableta. Probar «Explorar» y «Preguntar» antes de decidir si renombrar «Archivo IA». En 3.1 se reprodujo un corte de «Recuerdos» que deja la «s» sola en otra línea a 320 × 640 con letra muy grande y modo sencillo. [Comprobaciones y capturas](#navegacion-323).
- [ ] **3.24 · M · Lectores de pantalla.** Incluir fecha, duración y estado en la etiqueta de cada recuerdo. Probar varios títulos idénticos con VoiceOver y TalkBack. Revisar orden del foco, botones solo con icono, anuncios de errores, reducción de movimiento, navegación web con teclado y alternativas sin voz. [Implementación, pruebas locales y validación física pendiente](#lectores-324).
- [ ] **3.25 · S · Lenguaje.** Probar las alternativas de la tabla con usuarios poco familiarizados con genealogía. Conservar el vocabulario técnico cuando sea necesario para precisar una acción. [Cambios, capturas y guion de validación pendiente](#lenguaje-325).

| Texto de la auditoría | Alternativa propuesta |
| --- | --- |
| Coincidencia documental | Posible coincidencia |
| Tratar con serenidad genealógica | Comprueba si es la misma persona |
| Ficha de referencia | Mi lugar en el árbol |
| Revisar parentescos entre conversaciones | Revisar vínculos familiares |
| Reintentar sincronización | Volver a actualizar |
| Perspectiva | Ver desde otra persona |

**Cierre.** Completar sin ayuda los recorridos de grabar, recuperar, buscar, revisar, cambiar perspectiva y añadir un documento. Registrar problemas por plataforma, incluyendo pantalla pequeña y texto al 200 %. Confirmar que las opciones avanzadas siguen disponibles.

<a id="fase-4"></a>
## Fase 4 · Arquitectura y mantenimiento

**Objetivo.** Poder cambiar una función sin tener que modificar todo el ciclo de grabación o sincronización. Las líneas corresponden a la auditoría inicial y sirven para localizar áreas complejas. El éxito se mide por responsabilidades aisladas y comportamiento conservado.

### Extracciones graduales

- [x] **4.1 · L · Biblioteca y grabación.** Separadas las funciones puras, la persistencia, la sincronización, la sesión, la grabación y las acciones de biblioteca. Se conserva la interfaz pública y se han repetido 1.8 y 2.8. [Módulos, pruebas e informes](#biblioteca-41).
- [x] **4.2 · L · Rutas del servidor.** Extraídas las rutas de conversaciones, documentos, personas, relaciones, entrevistas, revisiones y exportaciones de [app.ts](../apps/server/src/app.ts). Verificados el orden, la autenticación, los permisos, los límites y los contratos de respuesta. [Módulos y pruebas de acceso](#rutas-42).
- [x] **4.3 · L · Datos y procesamiento.** Separadas la lectura de biblioteca, las correcciones, la reconstrucción del árbol y la gestión de documentos. Verificadas las transacciones, los reintentos, la visibilidad y la conservación de originales. [Cuatro entregas e informes](#datos-43).
- [x] **4.4 · L · Pantallas de voz y árbol.** Separados el dictado, las aclaraciones y la confirmación, los gestos y la geometría del árbol, y la sesión, el audio y la presentación de la entrevista. Verificados cancelación, deshacer, interrupciones y recuperación. [Módulos y pruebas](#pantallas-44).
- [x] **4.5 · M · Componentes compartidos.** Separadas la interfaz común, la ficha personal y las secciones del recuerdo. Unificado el selector de modo manteniendo el diseño de Grabar, las preferencias y las rutas existentes. [Componentes, navegación y pruebas](#componentes-45).

### Inventario de limpieza

- [x] **4.6 · S · Dos elementos detectados por TypeScript.** Retirados la importación sin uso y el parámetro innecesario del recorrido de citas. Verificados los índices y destinos de cada enlace. [Cambios y pruebas](#limpieza-46).
- [x] **4.7 · S · Exportaciones candidatas.** Revisados los cinco símbolos. Se retiraron tres exportaciones internas de móvil y se conservaron dos de la API compartida. [Decisiones y comprobaciones](#exportaciones-47).

- [x] **4.8 · M · Dependencias y recursos.** Retirado el paquete sin uso de la raíz, trasladado ESLint a desarrollo y archivados los diseños originales. Verificadas la instalación limpia, la compilación web y la recuperación del ZIP cifrado. [Decisiones y pruebas](#dependencias-48).
- [x] **4.9 · M · Calidad continua.** La [integración continua](../.github/workflows/ci.yml) comprueba el formato sin escritura, genera los tipos de navegación y ejecuta pruebas sintéticas de activación y cuatro recorridos con Chromium. Retiradas seis conversiones de rutas con `as never`. [Resultados, límites y comandos](#calidad-49).

**Cierre.** Cada extracción conserva los contratos, las pruebas críticas están automatizadas o tienen un procedimiento manual, y cada retirada tiene una justificación. No retirar migraciones, mecanismos de recuperación, cuotas ni compatibilidad por su baja frecuencia de uso.

<a id="fase-5"></a>
## Fase 5 · Evolución del producto

**Objetivo.** Que una conversación alimente el archivo, aclare el árbol y prepare la siguiente entrevista. Son propuestas para priorizar de una en una según la experiencia de las familias.

### Primer ciclo recomendado · De la duda a la respuesta

- [x] **5.1 · M · Bandeja de revisión.** Desde Recuerdos se pueden revisar las dudas por prioridad, filtrar por persona o rama, consultar el progreso y abrir cada fuente. Los datos aplazados y el historial de correcciones siguen disponibles. [Criterios y comprobaciones](#bandeja-51).
- [x] **5.2 · M · Preguntas pendientes.** Se pueden guardar dudas sobre una persona o una posible coincidencia, editar el contexto, aplazarlas, responder con un testimonio y reabrirlas. La respuesta conserva el enlace al fragmento y las fichas permanecen separadas. [Funcionamiento, almacenamiento y pruebas](#preguntas-52).
- [x] **5.3 · M · Preparar entrevistas.** Guion opcional por persona, con sugerencias a partir de recuerdos, fotos y dudas. Permite añadir, editar, quitar y ordenar preguntas. Tras la transcripción se propone revisar los fragmentos antes de confirmar cada respuesta. [Funcionamiento y pruebas](#entrevistas-53).
- [x] **5.4 · M · Contradicciones.** Comparar años de nacimiento o fallecimiento con su fecha, cita y procedencia. Elegir una fuente de referencia o mantener la duda con un historial reversible. [Prueba con 1932, 1933 y 1934](#contradicciones-54).

### Encontrar y comprender historias

- [x] **5.5 · L · Búsqueda universal.** Buscador compartido en Recuerdos, Archivo y Familia. Resultados agrupados con acceso a las fuentes y parentescos desde la referencia activa. [Pruebas con Granada, perspectivas, permisos y copia local](#busqueda-55).
- [x] **5.6 · M · Historial de preguntas.** Guardar, reabrir y editar consultas de Archivo IA. Compartir respuestas autorizadas con referencias, convertir dudas en tareas de 5.2 y gestionar el historial por cuenta. [Pruebas de permisos, aislamiento y borrado](#historial-56).
- [x] **5.7 · M · Capítulos y destacados.** Índice temático con intervalos, marcas manuales, destacados automáticos, títulos editables y acceso al audio desde el resumen. [Pruebas de duración, voces, edición y reproducción](#capitulos-57).
- [x] **5.8 · M · Resumen de descubrimientos.** Comparar audio conservado, historias, fichas nuevas y dudas antes y después de guardar. Acceder a las fuentes y evitar duplicados al reprocesar. [Criterios y pruebas](#descubrimientos-58).
- [x] **5.9 · M · Centro de actividad.** Consultar trabajos en curso, completados, fallidos y copias pendientes. Abrir la bandeja de revisión por separado. Actualizar y reintentar tras un corte sin duplicar solicitudes aceptadas. [Criterios y comprobaciones](#actividad-59).

### Experiencias opcionales

- [ ] **5.10 · M · Modo familiar simplificado.** Implementado y probado en local. Inicio opcional con «Grabar una historia», «Escuchar recuerdos» y «Ver mi familia». Se mantienen las opciones avanzadas, privacidad y salida del modo. Falta validar con personas mayores sin asistencia. [Capturas, pruebas y guion](#familiar-510).
- [x] **5.11 · M · Biografías.** Revisar la cronología con fotografías, voz y citas verificables. Comparar fechas dudosas y conservar las correcciones privadas al actualizar las fuentes. [Uso, límites y comprobaciones](#biografias-511).
- [x] **5.12 · L · Mapa familiar.** Desde la cronología familiar o personal, situar nacimientos, residencias, migraciones, historias y fotos. Confirmar las localidades, proteger la ubicación y consultar una lista equivalente. [Captura y comprobaciones](#mapa-512).
- [x] **5.13 · L · Libro de recuerdos.** Selección de piezas y personas, vista previa con cronología, citas y referencias de audio, comprobación de permisos y exportación manual en HTML imprimible. [Uso, límites y comprobaciones](#libro-513).

**Cierre por función.** Registrar un caso de uso completo con datos ficticios, una prueba de error y una de privacidad. Decidir si se mantiene, ajusta o aplaza antes de ampliar su alcance.

<a id="pruebas"></a>
## Matriz de pruebas transversal

Ejecutar los casos afectados por cada entrega. En cambios de conservación o sincronización, registrar también el estado de los archivos tras reiniciar. Usar cuentas y muestras sintéticas hasta completar las validaciones del proyecto.

| ID | Escenario | Resultado verificable |
| --- | --- | --- |
| P01 | Alta y primera grabación | La persona encuentra y reproduce el recuerdo correcto |
| P02 | Grabación de dos horas, pantalla bloqueada e interrupción | Duración, audio y marcas se conservan o se ofrece recuperación explícita |
| P03 | Disco lleno o cierre durante guardado | Se puede recuperar el original disponible, sin duplicados |
| P04 | Grabar sin red, reconectar y reenviar | Se mantiene la copia local y se respeta el consentimiento |
| P05 | Importar audio y cambiar título mientras sube | Un solo recuerdo con título actualizado y audio reproducible |
| P06 | Fallar al finalizar una entrevista y reintentar | Las respuestas se conservan y la entrevista aparece una sola vez |
| P07 | Corregir texto, cita y persona | Se distinguen versión original, corrección y confirmación |
| P08 | Resolver homónimo, editar vínculo y deshacer cuando proceda | Solo se modifica la ficha prevista y el árbol sigue coherente |
| P09 | Subir documento válido, duplicado, incompatible y excesivo | Mensaje y acción adecuados en cada caso |
| P10 | Exportar, cancelar, abrir y restaurar una copia | Contenido autorizado, archivos legibles y temporales controlados |
| P11 | Cambiar de cuenta, eliminar A y abrir B | B conserva sus datos y no muestra información de A |
| P12 | Editar desde dos dispositivos y recibir respuestas fuera de orden | No se reviven eliminaciones ni se pierden cambios silenciosamente |
| P13 | 500 recuerdos y 1.000 personas | Se cumplen los objetivos definidos en 2.2 |
| P14 | Texto al 200 %, contraste alto, movimiento reducido y lectores de pantalla | Las acciones principales siguen visibles, distinguibles y operables |
| P15 | Pregunta pendiente, entrevista y resolución | La respuesta conserva el vínculo con su pregunta y evidencia |
| P16 | Revocar acceso o retirar consentimiento | El comportamiento corresponde a los permisos vigentes y se comunica al usuario |

### Comprobaciones técnicas para futuras entregas

Desde la raíz, elegir las comprobaciones pertinentes. La suite completa y la construcción pueden crear archivos o necesitar servicios de prueba. Consultar [Configuración](CONFIGURACION.md) y [Validación](VALIDACION.md) antes de ejecutarlas.

| Comando | Uso |
| --- | --- |
| `git diff --check` | Detectar errores de espacios en los cambios rastreados |
| `npm run typecheck` | Comprobar los tipos de los espacios de trabajo |
| `npm run lint` | Revisar el cliente |
| `npm test` | Ejecutar las pruebas del servidor y lógica compartida |
| `npm run build:web` | Comprobar la construcción web |
| `npm run benchmark` | Medir las tres bibliotecas sintéticas en frío y caliente |
| `npm run security:voice:mac` | Validar voz en el entorno macOS preparado según la documentación |

Para cambios en voz, consultar también [Plan Oye Origins](PLAN-OYE-ORIGINS.md) y [Audio compartido](FASE-0-AUDIO-COMPARTIDO.md). Para cambios de IA, revisar [costes y modelos](AUDITORIA-IA-ORIGINS.md). Las pruebas automatizadas no sustituyen las evidencias físicas de publicación.

<a id="bitacora"></a>
## Bitácora de ejecución

Una fila por entrega. Usar «pendiente», «en curso», «bloqueada», «verificada» o «aplazada». Si una propuesta se descarta, registrar el motivo y conservar su identificador.

| Fecha | Tarea | Estado | Cambio o decisión | Pruebas y evidencia | Siguiente paso |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | 1.1 | Verificada | Separados los cuatro grupos de estado | [Tres pruebas nuevas](../apps/server/test/memory-filters.test.ts). Seis recuerdos, sin duplicados. Listos 1, locales 1, procesando 3 y requieren atención 1 | 1.2 · Estados vacíos |
| 2026-12-31 | 1.2 | Verificada | Mensajes y acciones según el estado de la biblioteca, la búsqueda y el filtro | [Cuatro pruebas nuevas](../apps/server/test/memory-filters.test.ts) y simulación de los botones | 1.3 · Alinear tarjeta y resumen |
| 2026-12-31 | 1.3 | Verificada | Estado individual de subida, reintento y resultados reales | [Seis pruebas nuevas](../apps/server/test/memory-status.test.ts) y simulación de dos subidas simultáneas | 1.4 · Cita original |
| 2026-12-31 | 1.4 | Verificada | Citas originales, migradas y corregidas diferenciadas | [Cuatro pruebas nuevas](../apps/server/test/review-quotes.test.ts) y comprobación de [procedencia tras migrar](../apps/server/test/sources-speakers.test.ts) | 1.5 · Botón de preguntas |
| 2026-12-31 | 1.5 | Verificada | Etiqueta y navegación del selector de grabación | Simulación de ida y vuelta con los mismos identificadores, motivo y conflictos | 1.6 · Categoría documental |
| 2026-12-31 | 1.6 | Verificada | Formatos y límites por categoría en cliente y servidor | [Cinco pruebas nuevas](../apps/server/test/document-file.test.ts), API local y simulación del formulario | 1.7 · Guardado confirmado con sincronización fallida |
| 2026-12-31 | 1.7 | Verificada | Separados guardado y actualización en cuatro flujos | [Dos pruebas nuevas](../apps/server/test/confirmed-save.test.ts) y simulación de los controles de reintento | 1.8 · Reproducir interrupciones |
| 2026-12-31 | 1.8 | Diagnóstico verificado | Reproducidas interrupciones en cinco flujos de audio | [67 escenarios y dos pruebas nuevas de reapertura](#interrupciones) | 1.9 · Unificar el ciclo de guardado |
| 2026-12-31 | 1.9 | Verificada | Guardado durante la sesión, reintento sin duplicados y descarte confirmado | [71 escenarios y 123 pruebas de regresión](#guardado-audio) | 1.10 · Recuperar tras reiniciar |
| 2026-12-31 | 1.10 | Verificada en pruebas automatizadas | Recuperación por cuenta, verificación del audio y descarte aislado | [18 reaperturas, 71 escenarios de guardado y 128 pruebas seleccionadas](#reinicio-audio) | 1.11 · Navegador compartido |
| 2026-12-31 | 1.11 | Verificada en Chromium | Cierre de sesión entre pestañas, borrado local por cuenta y evaluación del modo temporal | [Dos cuentas consecutivas y pruebas de limpieza](#navegador-compartido) | 1.12 · Información sobre proveedores |
| 2026-12-31 | 1.12 | Verificada en Chromium y API local | Avisos por función, envío manual y retirada del permiso de IA | [Proveedores y controles](#proveedores-112) | 1.13 · Copias pendientes |
| 2026-12-31 | 1.13 | Verificada en Chromium y API local | Duración, selección de envíos y ZIP cifrado | [Apertura, cancelación y reintento](#copias-113) | 1.14 · Evidencias de publicación |
| 2026-12-31 | 1.14 | Parcial · publicación bloqueada | Evidencias locales de Origins 0.3.0 y registro privado de control | [Matriz por plataforma y 27 entradas pendientes](#publicacion-114) | Completar preproducción, dispositivos y piloto |
| 2026-12-31 | 2.1 | Verificada | Tres bibliotecas sintéticas y comparación de API, búsqueda y árbol | [Dos pasadas, volúmenes y entorno](#banco-21) | 2.2 · Objetivos por operación |
| 2026-12-31 | 2.2 | Verificada | Objetivos conservadores por operación y comprobaciones de integridad | [120 observaciones, sondeo e interacción](#objetivos-22) | 2.3 · Consultar solo estados |
| 2026-12-31 | 2.3 | Verificada | Sondeo de audios y documentos activos sin reescribir la biblioteca | [Dos minutos, transiciones y parada](#estados-23) | 2.4 · Agrupar SQL |
| 2026-12-31 | 2.4 | Verificada | Consultas por familia y agrupación por origen | [Comparación de motores, 120 observaciones y control alternado](#sql-24) | 2.5 · Sincronización incremental |
| 2026-12-31 | 2.5 | Verificada | Sincronización por revisión y recuperación completa | [Transferencia, conflictos, dos cuentas y búsqueda sin conexión](#sync-25) | 2.6 · Índices reutilizables |
| 2026-12-31 | 2.6 | Verificada | Índices de biblioteca y distribución del árbol | [Comparación de resultados, rendimiento e interacción](#indices-26) | 2.7 · Búsqueda de recuerdos |
| 2026-12-31 | 2.7 | Verificada | Búsqueda local por texto, participantes y alias | [Pruebas, coste inicial y escritura](#busqueda-27) | 2.8 · Aislar el grabador |
| 2026-12-31 | 2.8 | Verificada | Reloj del grabador y actualización de controles | [Renderizados, memoria y audio guardado](#grabador-28) | 2.9 · Listas extensas |
| 2026-12-31 | 2.9 | Verificada | Listas virtualizadas de Recuerdos y Archivo IA | [Recorrido completo y rendimiento](#listas-29) | 2.10 · Árbol grande |
| 2026-12-31 | 2.10 | Verificada | Árbol de 1.000 personas con fichas visibles | [Mediciones, navegación y cierre de fase](#arbol-210) | 3.1 · Priorizar la acción principal |
| 2026-12-31 | 3.1 | Verificada | Inicio y avisos previos a la grabación | [Pantallas y pruebas](#inicio-31) | 3.2 · Participantes |
| 2026-12-31 | 3.2 | Verificada | Participantes opcionales en recuerdos locales y sincronizados | [Edición y separación de sesiones](#participantes-32) | 3.3 · Controles durante la grabación |
| 2026-12-31 | 3.3 | Verificada | Grabación en curso, marcas, consultas y descarte | [Controles y pruebas](#grabacion-33) | 3.4 · Calidad y recursos |
| 2026-12-31 | 3.4 | Verificada en simulación | Calidad de audio, espacio y simplificación de los controles | [Pruebas y límites](#calidad-34) | 3.5 · Notas con marca de tiempo |
| 2026-12-31 | 3.5 | Verificada en local | Notas con hora, recuperación y reproducción desde la ficha | [Comprobaciones y límites](#notas-35) | 3.6 · Resumen tras guardar |
| 2026-12-31 | 3.6 | Verificada en local | Confirmación, reproducción, progreso y resultados tras guardar | [Estados y pruebas](#resumen-36) | 3.7 · Organización |
| 2026-12-31 | 3.7 | Verificada en local | Orden, agrupación, favoritos, participantes, destacados y fragmentos | [Criterios y pruebas](#organizacion-37) | 3.8 · Acciones múltiples |
| 2027-01-01 | 3.8 | Verificada en local | Selección, favoritos en lote y copia cifrada de recuerdos | [Pruebas y alcance](#acciones-38) | 3.9 · Detalle del recuerdo |
| 2027-01-01 | 3.9 | Verificada en local | Ficha por secciones y reproductor fijo | [Pruebas y capturas](#detalle-39) | 3.10 · Reproducción sincronizada |
| 2027-01-01 | 3.10 | Verificada en local | Texto sincronizado y reanudación por cuenta, recuerdo y respuesta | [Pruebas y capturas](#reproduccion-310) | 3.11 · Lectura limpia |
| 2027-01-01 | 3.11 | Verificada en local | Lectura, regreso a la fuente y copia de texto con vista previa | [Pruebas y capturas](#lectura-311) | 3.12 · Confirmación directa |
| 2027-01-01 | 3.12 | Verificada en local | Confirmación directa sin IA y revisión de parentescos | [Pruebas y capturas](#confirmacion-312) | 3.13 · Acceso al testimonio |
| 2027-01-01 | 3.13 | Verificada en local | Acceso al testimonio y contraste de citas con su fuente | [Pruebas y capturas](#testimonio-313) | 3.14 · Aplazamiento persistente |
| 2027-01-01 | 3.14 | Verificada en local | Aplazamiento por cuenta y recuperación manual individual o conjunta | [Pruebas y capturas](#aplazamiento-314) | 3.15 · Explorar y editar |
| 2027-01-01 | 3.15 | Verificada en local | Búsqueda, escucha y edición separadas en Familia | [Pruebas y capturas](#familia-315) | 3.16 · Vistas del árbol |
| 2027-01-01 | 3.16 | Verificada en local | Vistas del árbol, generaciones, ramas plegables y recorrido aislado | [Pruebas y capturas](#vistas-316) | 3.17 · Homónimos |
| 2027-01-01 | 3.17 | Verificada en local | Identificación de homónimos en el explorador y la edición por voz | [Pruebas y capturas](#homonimos-317) | 3.18 · Ficha personal |
| 2027-01-01 | 3.18 | Verificada en local | Ficha personal con voz, fechas y vínculos enlazados a sus fuentes | [Pruebas y capturas](#ficha-318) | 3.19 · Archivo comprensible |
| 2027-01-01 | 3.19 | Verificada en local | Preguntas con origen y avisos, búsqueda por nombre o alias y aportación de archivos | [Pruebas y capturas](#archivo-319) | 3.20 · Importación documental |
| 2027-01-01 | 3.20 | Verificada en local | Vista previa, categoría sugerida, fecha aproximada, duplicados y lotes con reintento | [Pruebas y capturas](#importacion-320) | 3.21 · Fotografías y escaneo |
| 2027-01-01 | 3.21 | Verificada en local | Cámara, edición de copias, PDF multipágina y etiquetas de personas | [Pruebas y capturas](#escaneo-321) | 3.22 · Paleta y tipografía |
| 2027-01-01 | 3.22 | Verificada en local | Paleta por estado, contraste, selección y letra sencilla | [Pruebas y capturas](#paleta-322) | 3.23 · Navegación inferior |
| 2027-01-01 | 3.23 | Verificada en local | Altura reversible, cuatro etiquetas completas e indicador de selección centrado | [Pruebas y capturas](#navegacion-323) | 3.24 · Lectores de pantalla |
| 2027-01-01 | 3.24 | Pendiente de VoiceOver y TalkBack | Etiquetas de recuerdos, foco y avisos de error | [Pruebas locales y guion para dispositivos](#lectores-324) | 3.25 · Lenguaje |
| 2027-01-01 | 3.25 | Pendiente de usuarios | Fichas, vínculos familiares, coincidencias y actualización | [Pruebas y guion de lenguaje](#lenguaje-325) | 4.1 · Biblioteca y grabación |
| 2027-01-01 | 4.1 | Verificada en local | Biblioteca y grabación separadas, contrato compatible y reloj aislado | [Pruebas de 1.8 y 2.8](#biblioteca-41) | 4.2 · Rutas del servidor |
| 2027-01-01 | 4.2 | Verificada en local | 43 rutas separadas en siete dominios | [Contratos y accesos](#rutas-42) | 4.3 · Datos y procesamiento |
| 2027-01-01 | 4.3 | Verificada en local | Cuatro módulos del servidor separados y cuatro pruebas de regresión añadidas | [Datos y procesamiento](#datos-43) | 4.4 · Pantallas de voz y árbol |
| 2027-01-01 | 4.4 | Verificada en local | Tres pantallas separadas, con pruebas de geometría y recuperación | [Voz, árbol y entrevista](#pantallas-44) | 4.5 · Componentes compartidos |
| 2027-01-01 | 4.5 | Verificada en local | Componentes separados y selector compartido con vuelta a coincidencias | [Componentes y pruebas](#componentes-45) | 4.6 · Limpieza de TypeScript |
| 2027-01-01 | 4.6 | Verificada en local | Dos avisos de TypeScript resueltos y cuatro destinos comprobados | [Limpieza y citas](#limpieza-46) | 4.7 · Exportaciones candidatas |
| 2027-01-01 | 4.7 | Verificada en local | Tres exportaciones internas retiradas y dos contratos compartidos conservados | [Inventario y pruebas](#exportaciones-47) | 4.8 · Dependencias y recursos |
| 2027-01-01 | 4.8 | Verificada en local | Instalación limpia, 26 originales archivados y recuperación de la copia cifrada | [Dependencias y recursos](#dependencias-48) | 4.9 · Calidad continua |
| 2027-01-01 | 4.9 | Verificada en local | Formato, navegación tipada, activación y cuatro recorridos web | [Calidad continua](#calidad-49) | Fase 4 cerrada · 5.1 opcional |
| 2027-01-01 | 5.1 | Verificada en local | Bandeja, filtros, fuentes, aplazamientos e historial | [Bandeja de revisión](#bandeja-51) | 5.2 · Preguntas pendientes |
| 2027-01-01 | 5.2 | Verificada en local | Preguntas por cuenta, estados y respuestas vinculadas al testimonio | [Preguntas pendientes](#preguntas-52) | 5.3 · Preparar entrevistas |
| 2027-01-01 | 5.3 | Verificada en local | Preparación opcional, recuperación por turnos y confirmación de respuestas | [Preparar entrevistas](#entrevistas-53) | 5.4 · Contradicciones |
| 2027-01-01 | 5.4 | Verificada en local | Comparación de testimonios y documentos, referencia personal y reapertura de dudas | [Contradicciones](#contradicciones-54) | 5.5 · Búsqueda universal |
| 2027-01-01 | 5.5 | Verificada en local | Búsqueda en cinco categorías con parentescos y acceso a citas | [Búsqueda universal](#busqueda-55) | 5.6 · Historial de preguntas |
| 2027-01-01 | 5.6 | Verificada en local | Historial opcional, respuestas con referencias y preguntas pendientes | [Historial de preguntas](#historial-56) | 5.7 · Capítulos y destacados |
| 2027-01-01 | 5.7 | Verificada en local | Índice temático, marcas, corrección de títulos y saltos al audio | [Capítulos y destacados](#capitulos-57) | 5.8 · Resumen de descubrimientos |
| 2027-01-01 | 5.8 | Verificada en local | Comparación por recuerdo, enlaces a las fuentes y reanálisis sin duplicados | [Resumen de descubrimientos](#descubrimientos-58) | 5.9 · Centro de actividad |
| 2027-01-01 | 5.9 | Verificada en local | Seguimiento de audios y documentos, copias locales y reintentos tras cortes | [Centro de actividad](#actividad-59) | 5.10 · Modo familiar simplificado |
| 2027-01-01 | 5.10 | Pendiente de validación con personas mayores | Inicio opcional, tres accesos, privacidad y salida verificados en local | [Modo familiar](#familiar-510) | 5.11 · Biografías |
| 2027-01-01 | 5.11 | Verificada en local | Biografía privada, comparación de fechas, correcciones y revisión antes de exportar | [Biografías](#biografias-511) | 5.12 · Mapa familiar |
| 2027-01-01 | 5.12 | Verificada en local | Mapa de localidades confirmadas, migraciones, lista equivalente y borrado por cuenta | [Mapa familiar](#mapa-512) | 5.13 · Libro de recuerdos |
| 2027-01-01 | 5.13 | Verificada en local | Libro imprimible con revisión y permisos comprobados antes de exportar | [Libro de recuerdos](#libro-513) | Validar 5.10 con personas mayores |

**Comprobaciones de 1.1.** Pasaron 54 pruebas seleccionadas, TypeScript de móvil y servidor, ESLint del cliente y Prettier de los tres archivos de código modificados o añadidos. Una simulación de la pantalla con dependencias sustituidas comprobó los cinco botones, la selección accesible, la búsqueda y el retorno a «Todos». No se realizó una revisión visual en dispositivo. Para repetir las tres pruebas específicas, ejecutar `node --import tsx --test apps/server/test/memory-filters.test.ts` desde la raíz.

**Comprobaciones de 1.2.** Pasaron 58 pruebas seleccionadas, TypeScript de móvil y servidor y ESLint del cliente. La simulación de [Recuerdos](../apps/mobile/src/app/%28tabs%29/memories.tsx) con dependencias sustituidas comprobó las tres acciones y el retorno automático a «Todos» cuando desaparece el último fallo. No se realizó una revisión visual en dispositivo. Para repetir las siete pruebas de 1.1 y 1.2, ejecutar `node --import tsx --test apps/server/test/memory-filters.test.ts` desde la raíz.

**Comprobaciones de 1.3.** Pasaron 64 pruebas seleccionadas, TypeScript de móvil y servidor y ESLint del cliente. En una simulación con red y componentes nativos sustituidos, se iniciaron dos subidas, la primera terminó y la segunda falló. Se comprobó que la primera dejó de figurar como activa mientras la segunda seguía pendiente y que el indicador global se liberó al finalizar ambas. También se verificaron la acción de reintento, su ausencia cuando el servidor lo impide, el caso de solo transcripción y los resultados del análisis. No se realizaron transferencias reales ni una revisión visual en dispositivo. Para repetir las seis pruebas específicas, ejecutar `node --import tsx --test apps/server/test/memory-status.test.ts` desde la raíz.

**Comprobaciones de 1.4.** Pasaron 73 pruebas seleccionadas, TypeScript de móvil y servidor, ESLint del cliente y Prettier de los archivos nuevos. Con la API local y SQLite en memoria se corrigió una cita, se confirmó una afirmación distinta y se volvió a leer la biblioteca. Ambas versiones de la cita y de la transcripción permanecieron intactas. Una simulación de la pantalla comprobó los textos y el orden en cuatro escenarios. Queda fuera de esta comprobación la inspección visual en dispositivos y la ejecución en PostgreSQL. Para repetir las pruebas específicas con SQLite, sin una conexión externa configurada, ejecutar `node --import tsx --test apps/server/test/review-quotes.test.ts apps/server/test/sources-speakers.test.ts` desde la raíz.

**Comprobaciones de 1.5.** Se renderizaron ambas pantallas y los controles compartidos con React, simulando la navegación y los componentes nativos. Se comprobó que aparecen «Escuchar» y «Entrevistar» sin iniciar una grabación, que «Volver» recupera la misma coincidencia y que «Dejar pendiente» vuelve a la ficha. Con una grabación activa se verificó el aviso. También pasaron 64 pruebas de regresión seleccionadas, TypeScript de móvil y servidor y ESLint del cliente. Queda pendiente la comprobación en dispositivo físico.

**Comprobaciones de 1.6.** Pasaron 94 pruebas seleccionadas, TypeScript de móvil y servidor y ESLint del cliente. La API local con SQLite aceptó exactamente 20 MB y rechazó un byte adicional, categorías incompatibles, un MP4 falso y un TXT de 300 001 caracteres. Los rechazos no dejaron registros en la tabla de documentos. La simulación del formulario comprobó el recorrido fotografía → vídeo → fotografía, la cancelación, el bloqueo de envíos incompatibles, la conservación del título personalizado y el envío de un vídeo vinculado a una persona. Queda pendiente comprobar los selectores nativos en dispositivos físicos. Para repetir las cinco pruebas en un entorno local sin variables de conexión a PostgreSQL ni Supabase, ejecutar `node --import tsx --test apps/server/test/document-file.test.ts`.

**Comprobaciones de 1.7.** Pasaron 113 pruebas seleccionadas, TypeScript de móvil y servidor y ESLint del cliente. La prueba de integración utilizó la API local, SQLite en memoria y audio sintético. Se provocaron dos fallos de lectura consecutivos por cada operación confirmada. La tercera lectura recuperó los datos. El registro mostró tres peticiones `GET /library` por operación, sin nuevas escrituras. Se comprobó que había una entrevista, un documento y una entrada de historial por cada corrección y revisión. Una simulación de las pantallas comprobó el botón de reintento, el destino de cada ficha, el cierre de los editores y un rechazo inicial de documento.

Para repetir las pruebas específicas con FFmpeg instalado y sin variables de conexión a PostgreSQL ni Supabase, ejecutar `node --import tsx --test apps/server/test/confirmed-save.test.ts`. El aviso de actualización pendiente corresponde a la pantalla actual. Las pruebas no cubren un cierre forzado, una respuesta de guardado perdida antes de recibir confirmación, dispositivos físicos ni PostgreSQL.

<a id="interrupciones"></a>

### Comprobaciones de 1.8 · Interrupciones de audio

Antes de los cambios de 1.9 se ejecutaron 32 escenarios web y 35 con la plataforma nativa simulada. Cada flujo tuvo un control de guardado local sin fallos. En la entrevista por turnos se rechazó siempre el envío final para inspeccionar el borrador antes de su limpieza. Una copia sin enlazar contiene audio, pero la biblioteca o el borrador no apuntan a ella.

| Fallo provocado | Web | Ruta nativa simulada |
| --- | --- | --- |
| Parada del grabador convencional o por turnos | Sin referencia ni copia en IndexedDB. La grabación convencional sigue figurando activa. | Sin registro. Se desconoce si el grabador llegó a cerrar un archivo válido. |
| Cambio de modo tras parar o URI ausente | Sin copia persistente. En la grabación convencional ya desaparece el indicador de grabación. | Sin referencia en biblioteca o borrador. Si existe un archivo, la aplicación no lo localiza por el índice. |
| Registro inicial del original | No hay registro previo. | En la grabación convencional, el archivo de Documentos permanece fuera de la biblioteca incluso al reabrir. En turnos, las escrituras posteriores pueden salvar el borrador si el fallo es puntual. |
| Lectura del original o protección en grabación convencional | Si se revoca la URL, el audio es ilegible. Si se aborta IndexedDB, solo queda el original temporal hasta cerrar o recargar. | El índice apunta al original. Si falta, la referencia no sirve. Si se interrumpe el cifrado y sigue legible, la migración puede retomarlo. |
| Índice final de grabación convencional | Queda un audio en IndexedDB sin entrada en biblioteca. | Quedan el original registrado y una copia cifrada sin enlazar. Al reabrir se recuperó una sola ficha, se retiró el original y quedaron dos copias cifradas legibles. |
| Importación | Sin lectura o persistencia hay que volver a seleccionar el archivo. Si falla el índice queda una copia sin enlazar. | La caché del selector carece de registro previo. Si falla el índice queda además una copia protegida sin enlazar. El archivo externo pertenece al usuario. |
| Manos libres y entrevista en directo | Al recibir el fin sin URI no hay copia. Si falla la persistencia se ofrece reintento en la sesión. Si falla el índice también queda una copia sin enlazar. | Mismo resultado con un temporal de caché. El reintento depende de que el archivo siga legible. |
| Navegación tras confirmar el índice | La ficha ya existe en grabación e importación. En manos libres y directo, un solo reintento produjo dos fichas y dos audios. | Los cuatro flujos ya tienen una ficha y una copia protegida. En manos libres y directo, el reintento intenta leer el temporal ya eliminado y vuelve a fallar. |
| Entrevista por turnos con fallo de protección o lectura | El borrador guarda una URL `blob:` que deja de funcionar al recargar. Si ya era ilegible, ni siquiera se puede preparar el envío. | El borrador conserva la URI original, útil solo si el archivo sigue disponible. |
| Entrevista por turnos con fallo persistente del índice | Queda audio en IndexedDB sin borrador. | Si se registró el original, el borrador sigue apuntando a él y queda una copia cifrada sin enlazar. Si fallan todas las escrituras, quedan ambos archivos sin borrador. |

**Cómo repetirlo.** Desde la raíz, con las dependencias del proyecto, `playwright-core` y su Chromium instalado, ejecutar `node scripts/audio-interruptions/check.mjs`. Si Playwright está instalado aparte, indicar en `M0_TOOLS` el directorio que contiene su `node_modules`. El [diagnóstico](../scripts/audio-interruptions/check.mjs) imprime plataforma, flujo, fallo, referencias, número de copias, retirada del original, estado de voz e indicador de grabación. La etiqueta `ios` selecciona la rama nativa en Chromium. La tabla conserva los resultados anteriores al cambio. El script actual comprueba también los reintentos de 1.9.

**Alcance.** Se ejecutaron el proveedor de biblioteca, el control de voz y ambas entrevistas con grabador, selector, navegación, índice y red simulados. Se comprobó el contenido real de IndexedDB después de recargar. Para verificar por separado el cifrado, los fallos de escritura y la reapertura, ejecutar `node --import tsx --test apps/server/test/vault.test.ts`. Las [10 pruebas de bóveda](../apps/server/test/vault.test.ts) usan el código de almacenamiento de la app con archivos en memoria. Pasaron las 123 pruebas seleccionadas, incluidas esas 10, TypeScript de móvil y servidor y ESLint del cliente. Quedan pendientes los cierres forzados en dispositivos físicos, la reproducción real y las pruebas de publicación.

<a id="guardado-audio"></a>

### Comprobaciones de 1.9 · Guardado durante la sesión

La grabación convencional, manos libres, importación y entrevista en directo comparten [la operación de guardado](../apps/mobile/src/state/useAudioSave.ts) y [el panel de recuperación](../apps/mobile/src/components/AudioSavePanel.tsx). La [entrevista por turnos](../apps/mobile/src/app/interview.tsx) conserva su borrador de varias respuestas y comparte la [finalización del grabador](../apps/mobile/src/lib/audio-finalization.ts).

| Etapa | Comportamiento comprobado |
| --- | --- |
| Grabando y finalizando | El primer toque inicia la parada. Si falla, se puede reintentar. Cuando ya terminó, se vuelve a consultar la URI sin detener dos veces el grabador. Un error al restablecer el modo de audio genera un aviso y permite guardar. |
| Protección y guardado | Se conservan el identificador, la referencia al original y los datos de la toma. Si ya hay copia protegida, se reintenta solo el índice. La ficha se actualiza por identificador y el original se retira después de confirmar la escritura. |
| Pendiente de recuperación | El panel permite reintentar sin salir o confirmar el descarte. Cancelar la confirmación conserva la toma. Si se confirma, se retiran la entrada pendiente y sus copias. |
| Guardado | Si falla la navegación, «Abrir recuerdo» vuelve a abrir la ficha sin repetir la protección, la escritura ni el envío. El reintento en manos libres y directo dejó una sola entrada y un solo audio en ambas plataformas. |
| Entrevista por turnos | Cada respuesta mantiene su identificador al reintentar. Si falla la protección se puede continuar, terminar o confirmar el descarte. Con un original disponible se puede solicitar expresamente el envío sin proteger antes la última respuesta en el dispositivo. Se evita guardar URLs temporales de navegador en el borrador. |

**Pruebas reproducibles.** Ejecutar `node scripts/audio-interruptions/check.mjs` con los requisitos de 1.8. Pasaron 71 escenarios, 34 web y 37 con la rama nativa simulada. Se inyectaron dos fallos consecutivos, pulsaciones simultáneas y eventos de fin duplicados. Se comprobaron identificadores, número de copias, duración, participantes, descarte y contenido de IndexedDB después de recargar. Los casos de lectura imposible y fin sin audio comprueban que no se anuncia un guardado inexistente.

La [prueba de integración de entrevista](../apps/server/test/interview.test.ts) envió la misma entrevista tres veces a la API local con SQLite y audio sintético. El primer envío obtuvo 201 y los dos reintentos obtuvieron 200. Quedó un recuerdo con sus dos originales. Para repetirla con FFmpeg y sin conexiones externas, ejecutar `node --import tsx --test apps/server/test/interview.test.ts` en un entorno de prueba sin credenciales de PostgreSQL ni Supabase. Pasaron las 123 pruebas seleccionadas, TypeScript de móvil y servidor y ESLint del cliente.

**Límite observado en 1.9.** Al cerrar la sesión se perdía la referencia en memoria. Si el puente de voz terminaba sin audio o el borrador no llegaba a escribirse, podía faltar el original o quedar una copia sin enlazar.

<a id="reinicio-audio"></a>

### Comprobaciones de 1.10 · Recuperación tras reiniciar

Al abrir la cuenta, Origins consulta su [registro de guardado pendiente](../apps/mobile/src/lib/audio-recovery.ts) dentro del bloqueo del dispositivo. Antes de escribir el audio registra la toma y el destino previsto. En móvil se cifra el registro con la bóveda de la cuenta. En web se conserva la referencia de IndexedDB sin guardar la URL temporal del navegador. La recuperación de una toma local no inicia un envío automático.

| Situación al volver | Resultado y acción disponible |
| --- | --- |
| Se abre otra cuenta | La operación permanece en la cuenta de origen. Al volver a ella se puede recuperar, revisar más tarde o confirmar el descarte. Si se aplaza, se muestra de nuevo al intentar grabar o importar. |
| Queda un original móvil legible | Se reintenta la protección con el mismo identificador de recuerdo. Si ya hay copia protegida, se reutiliza. |
| Hay audio y falta la ficha | Se verifica el archivo y se completa la escritura. Si ya existe la ficha, se comprueban su referencia y sus datos sin volver a crearla. |
| Audio ausente, dañado o datos incompatibles | Se mantiene la operación pendiente y se interrumpe la limpieza. El usuario puede volver a intentarlo o confirmar el descarte. |
| Entrevista por turnos | Se avisa de que hay un borrador. En «Recuperar entrevista por turnos» se revisan las respuestas y se incorpora la última copia disponible sin duplicar la respuesta. |
| Descarte confirmado | La [limpieza local](../apps/mobile/src/lib/local-cleanup.ts) comprueba cuenta e identificador y excluye las referencias de bibliotecas, entrevistas y otras operaciones. Si se interrumpe la eliminación, se puede reintentar. |

**Antes de retirar el original.** La [verificación de audio](../apps/mobile/src/lib/verify-audio.ts) comprueba que la copia no esté vacía, abre la ruta de reproducción y exige que avance el reproductor silenciado. Compara la duración con el reloj de captura con una tolerancia del mayor valor entre 1,5 segundos y el 2 %. En importaciones sin duración inicial se usa la medida del reproductor. Se relee la ficha para comprobar identificador, referencia, duración, marcas, participantes e intervenciones del asistente. La prueba de reproducción cubre el inicio del audio. La escucha completa queda fuera de esta comprobación.

**Límites que se comunican antes de grabar.** El [aviso previo](../apps/mobile/src/components/RecordingNotice.tsx) indica que hay que mantener abierta la app o pestaña hasta confirmar el guardado. Cerrar mientras el grabador sigue activo o antes de registrar una referencia puede dejar la toma sin recuperar. En web, al cerrar o recargar se pierde el audio que solo existe en memoria. En móvil el sistema puede retirar la caché del selector o del puente de voz. Si falla todo acceso al almacenamiento, no se puede garantizar la recuperación tras el cierre.

**Evidencia reproducible desde la raíz**

- Con Chromium y Playwright configurados como en 1.8, `node scripts/audio-interruptions/check.mjs --restart-only` ejecuta [18 escenarios de reapertura](../scripts/audio-interruptions/restart.mjs), 10 web y 8 de la rama nativa simulada. Cada reapertura recrea la página y el proveedor. Se probaron dos cuentas, reintento doble, aplazamiento, descarte, entrevista interrumpida, alteración de duración, marcas y participantes, WAV, WebM generado con MediaRecorder y audio dañado. Se usaron IndexedDB y reproducción reales en Chromium.
- Sin `--restart-only`, la misma orden incluye los 71 escenarios de guardado de 1.9. Pasaron los 89 escenarios.
- `node --import tsx --test apps/server/test/vault.test.ts apps/server/test/local-cleanup.test.ts` ejecuta 24 pruebas de almacenamiento, incluidas las de cuenta ajena, migración, archivos compartidos, eliminación interrumpida y baja. Pasaron las 128 pruebas de regresión seleccionadas, TypeScript de móvil y servidor y ESLint del cliente.

**Pendiente para 1.14.** La rama nativa usa archivos y reproductor simulados en el navegador. La bóveda se comprobó por separado con archivos en memoria. Faltan cierre forzado del proceso, biometría, reproducción y limpieza en dispositivos físicos iOS y Android. Sigue bloqueada la publicación móvil.

<a id="navegador-compartido"></a>

### Comprobaciones de 1.11 · Navegador compartido

El [inventario web](PRIVACIDAD.md#navegadores-compartidos) documenta cada grupo de claves, los audios de IndexedDB y los pasos para retirar una copia. Se actualizaron la pantalla de acceso, [Ajustes](../apps/mobile/src/components/BrowserCopy.tsx) y el [aviso de privacidad](../apps/mobile/src/lib/privacy.json) que también genera la página pública.

| Caso | Resultado |
| --- | --- |
| Recargar y cerrar sesión en dos pestañas | La recarga restauró la sesión. Al salir, ambas pestañas volvieron a la pantalla de acceso y la biblioteca y los audios siguieron disponibles para su cuenta. |
| Alternar A, B y A en el mismo perfil | Cada cuenta mostró solo su propio recuerdo en la pantalla de recuerdos. Los datos locales de la otra cuenta siguieron en el navegador. |
| Cancelar el borrado | La sesión y la copia siguieron disponibles. La confirmación mostró el aviso de grabación sin enviar. |
| Confirmar «Borrar copia y cerrar sesión» en A | Desaparecieron las claves de A y sus audios exclusivos. Se conservaron B, sus audios, el archivo compartido y ambas cuentas del servidor. Se comprobó la revocación de la sesión de A. |
| Interrumpir la limpieza | Se conservaron los índices para reintentar. Las pruebas también cubren escrituras en curso y la conservación de preferencias generales y revocaciones pendientes. |

**Decisión sobre el modo temporal.** Se ha evaluado y se mantiene como opción futura. Un modo en memoria perdería los originales sin enviar y los borradores al cerrar o recargar. El cierre normal sigue permitiendo recuperar el material. La limpieza explícita requiere confirmación. Persisten los límites documentados para descargas, audios sin referencias y almacenamiento compartido del navegador.

**Repetición.** Desde la raíz y con las dependencias del proyecto, Chromium y `playwright-core`, preparar una exportación de prueba independiente. Si Playwright está instalado aparte, definir `M0_TOOLS` como en 1.8. Ejecutar sin credenciales de servicios externos.

```sh
salida=$(mktemp -d)
(cd apps/mobile && EXPO_PUBLIC_API_URL=https://origins.test/api EXPO_PUBLIC_DEMO_MODE=false ../../node_modules/.bin/expo export --platform web --clear --output-dir "$salida/dist")
node --import tsx scripts/check-shared-browser.mts "$salida/dist"
node --import tsx --test apps/server/test/local-cleanup.test.ts
```

La [prueba de navegador](../scripts/check-shared-browser.mts) usa una API local, SQLite en memoria y datos ficticios. El navegador solo accede a la exportación y a la API de prueba. Pasaron 146 pruebas seleccionadas, incluidas las 14 de limpieza, los 89 escenarios de audio y recuperación, TypeScript y ESLint. Se comprobó la generación de la página de privacidad. Las pruebas de navegador se realizaron en Chromium. Queda fuera de esta comprobación la validación en Safari y Firefox.

<a id="proveedores-112"></a>

### Comprobaciones de 1.12 · Proveedores

La [tabla de proveedores por función](PRIVACIDAD.md#proveedores-por-función) recoge los datos, el destinatario, el momento del envío y las acciones para detenerlo o eliminar copias. Se contrastaron las rutas del cliente y del servidor con los avisos de grabación, consentimiento, entrevistas, Mi voz y exportación. La [política compartida](../apps/mobile/src/lib/privacy.json) se publica también en la web.

| Comprobación | Resultado |
| --- | --- |
| Autorizar IA con envío manual | En Chromium, la cuenta conservó el envío automático desactivado. Se importó un WAV sintético y quedó disponible en la ficha local sin subirlo. |
| Activar envío automático y retirar el permiso | Se verificaron ambos cambios en SQLite. El permiso quedó retirado y el envío automático desactivado. Al intentar enviar el WAV apareció «El envío se ha detenido» sin ninguna subida a `/conversations`. |
| [Protección en el servidor](../apps/server/test/consent.test.ts) | Las 18 rutas protegidas devolvieron 403 con `AI_CONSENT` antes de autorizar y tras retirar el permiso. Se comprobó la pausa de la cola sin consumir intentos. Siguieron disponibles las exportaciones y la eliminación de la huella. |
| Regresión | 289 de 289 pruebas con `npm run security:voice:mac`, incluida la integración local de CAMPPlus con voces sintéticas. Pasaron TypeScript, ESLint, la exportación web y la prueba de navegador compartido. Se verificaron los títulos y textos de las 16 secciones del HTML generado. |

**Repetición.** Usar la exportación aislada de 1.11 y ejecutar `node --import tsx scripts/check-shared-browser.mts "$salida/dist" --providers`. Para la suite de macOS con datos temporales, indicar `VOICE_MODEL_DIR="$PWD/apps/server/.data/voice"` desde la raíz si los modelos están instalados allí.

**Alcance.** Se revisaron las integraciones con OpenAI y ElevenLabs en el código y con pruebas locales, sin enviar datos a los proveedores. Los plazos externos de conservación siguen pendientes. Las pruebas en dispositivos físicos corresponden a 1.14.

<a id="copias-113"></a>

### Comprobaciones de 1.13 · Copias pendientes

En **Ajustes → Archivo y copias → Sincronización**, la [lista de pendientes](../apps/mobile/src/components/PendingRecordings.tsx) muestra cantidad, duración total, fecha y duración individual. Solo cuenta grabaciones guardadas con estado local. Permite escuchar, seleccionar, enviar en serie y detener el lote tras el audio actual. El acceso a [Crear copia cifrada](../apps/mobile/src/components/StoragePanel.tsx) exige confirmar la contraseña. La selección solo afecta al envío. El ZIP reúne la biblioteca permitida y todos los pendientes del dispositivo, sin borradores de entrevistas. Véase [cómo abrir la copia](USO.md#antes-de-cambiar-de-teléfono).

| Prueba con cuenta ficticia en Chromium | Resultado |
| --- | --- |
| Importar tres WAV de dos segundos | Ajustes y la lista mostraron tres pendientes y 00:06. Se pudo seleccionar todo y quitar la selección. |
| Enviar el primero y el tercero | Se verificaron los dos identificadores en SQLite. El audio restante siguió local y el total bajó a 00:02. |
| Simular HTTP 503 en el segundo envío | El lote se detuvo con un envío confirmado y dos pendientes, 00:04. El reintento envió solo el seleccionado restante. |
| Cancelar la preparación del ZIP | Se retuvo la respuesta de la API hasta pulsar «Cancelar copia». Apareció «Copia cancelada» y hubo cero descargas. Al solicitar una descarga o cerrar el diálogo de compartir, la app avisa de que no puede confirmar el guardado. |
| Abrir la copia cifrada | Se bloquearon contraseña vacía y confirmación distinta. El ZIP descargado rechazó una contraseña incorrecta. Con la correcta se extrajo `Origins.zip`, se leyó el inventario y se compararon los tres WAV byte a byte. La exportación no subió ningún audio. |

**Repetición.** Usar la exportación web aislada y las dependencias de 1.11 para ejecutar los dos escenarios del [script de Chromium](../scripts/check-shared-browser.mts).

```sh
node --import tsx scripts/check-shared-browser.mts "$salida/dist" --pending
node --import tsx scripts/check-shared-browser.mts "$salida/dist" --pending --interrupt
```

Pasaron las 289 pruebas de `npm run security:voice:mac`, el escenario `--providers`, TypeScript, ESLint y la exportación de JavaScript para web, iOS y Android. En 1.14 queda comprobar el diálogo de compartir, la apertura desde el destino elegido y la limpieza de temporales en dispositivos físicos. No se validaron archivos cercanos al límite de 4 GB.

<a id="publicacion-114"></a>

### Comprobaciones de 1.14 · Evidencias de publicación

**Resultado local satisfactorio. Publicación bloqueada.** El [registro por plataforma](SEGURIDAD-FASE-4.md#registro-local-de-114) identifica la versión 0.3.0, las pruebas ejecutadas y sus límites. Pasaron 289 de 289 pruebas con CAMPPlus, 89 escenarios de audio, el ensayo de 31 migraciones y 71 tablas con seguridad por filas, TypeScript, ESLint y las exportaciones web, iOS y Android.

Se verificaron en navegador la falta de espacio simulada durante la escritura del índice y del audio, la recuperación, la baja rechazada y confirmada, el aislamiento de cuentas, la revocación, la apertura del ZIP y el reintento de envíos. La migración de la bóveda y la limpieza nativa se probaron con simulaciones. El paquete de voz con datos ficticios no sustituye al piloto interno.

El registro privado pasó dos controles generales. `security:release` devolvió código 1 con 27 entradas pendientes. Falta desplegar preproducción y acreditar los controles externos, probar en teléfonos reales la biometría, pantalla bloqueada, el disco lleno, la restauración, los temporales y el resto de H1–H8, descartar los incidentes y registrar el piloto. Se mantiene la casilla abierta según el criterio del plan.

<a id="banco-21"></a>
### Comprobaciones de 2.1 · Banco de pruebas

**Referencia inicial de Origins 0.3.0, 31 de diciembre de 2026.** El [generador](../scripts/benchmark/library.ts) crea tres bibliotecas deterministas en directorios temporales. El [ejecutor](../scripts/benchmark/run.mts) abre un proceso nuevo por tamaño, con una cuenta ficticia, sin heredar credenciales ni cargar archivos de entorno. Al terminar cada escenario se eliminan la base y los archivos temporales. Los informes solo conservan datos del entorno, recuentos, tiempos y huellas de comparación.

#### Volumen de los datos

| Biblioteca | Recuerdos | Personas | Relaciones | Eventos | Segmentos | Documentos | Recuerdos corregidos | Audios excluidos |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Pequeña | 10 | 20 | 19 | 10 | 234 | 2 | 2 | 1 |
| Mediana | 100 | 200 | 199 | 100 | 948 | 20 | 20 | 10 |
| Grande | 500 | 1.000 | 999 | 500 | 4.740 | 100 | 100 | 50 |

| Biblioteca | WAV de 30 min | WAV de 1 min | Duración total | Bytes de audio | Bytes de documentos | Bytes de SQLite al cerrar la preparación |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pequeña | 1 | 9 | 39 min | 37.440.440 | 36 | 872.448 |
| Mediana | 2 | 98 | 2 h 38 min | 151.684.400 | 378 | 1.531.904 |
| Grande | 10 | 490 | 13 h 10 min | 758.422.000 | 1.978 | 4.489.216 |

Cada recuerdo tiene una persona participante, una marca, una afirmación y un evento con fuente. Una de cada cinco grabaciones conserva la lectura inicial del segmento y la afirmación, las correcciones y una revisión del resumen. Cada documento tiene un texto inicial, una corrección y una afirmación. Los parentescos forman un árbol binario. Los WAV contienen silencio PCM mono de 8 kHz y 16 bits en archivos dispersos. La tabla indica el tamaño lógico. Las transcripciones sintéticas se generan aparte. Este banco mide el manejo de la biblioteca y no evalúa la precisión de la IA.

#### Método y resultados

Equipo Apple M5, 10 procesadores lógicos, 16 GiB de RAM, macOS 27.3 arm64, Node 26.12.1, SQLite 3.54.1 en disco con WAL. API local por HTTP en `127.0.0.1`, sin latencia añadida. Chromium 149.0.7827.55 a 390 × 844 px, con exportación web de 1.14 y tráfico de prueba redirigido al equipo. Se midió dos veces la misma versión para comprobar la repetibilidad. [Primera pasada](rendimiento/2.1-base.json) y [segunda pasada](rendimiento/2.1-repeticion.json). La columna «Después» de la fase se reserva para cambios reales de código.

| Biblioteca y caché | SQL por GET | Bytes de /library | HTTP ms | SQL acumulado ms | Abrir Recuerdos ms | Buscar en pantalla ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pequeña fría | 98 | 61.677 | 21,2 / 21,1 | 1,7 / 1,7 | 319 / 199 | 14 / 9 |
| Pequeña caliente | 98 | 61.677 | 3,6 / 3,4 | 1,6 / 1,6 | 97 / 92 | 5 / 4 |
| Mediana fría | 800 | 370.011 | 52,3 / 51,3 | 10,5 / 10,7 | 225 / 234 | 14 / 15 |
| Mediana caliente | 800 | 370.011 | 32,9 / 32,5 | 10,0 / 9,9 | 164 / 161 | 13 / 9 |
| Grande fría | 3.920 | 1.855.915 | 469,2 / 483,7 | 51,9 / 52,0 | 741 / 746 | 34 / 38 |
| Grande caliente | 3.920 | 1.855.915 | 445,2 / 443,9 | 49,4 / 49,2 | 738 / 888 | 31 / 50 |

Cada par muestra primera y segunda pasada, en ese orden. Las diferencias entre pasadas muestran variabilidad. Dos observaciones por estado no bastan para fijar objetivos ni un percentil 95.

- **[API](../scripts/benchmark/scenario.mts).** La lectura fría usa una conexión SQLite reabierta, `PRAGMA shrink_memory` y la primera petición de biblioteca del proceso. La caliente repite la secuencia sin cerrar la conexión. No se vacía la caché de disco del sistema. Se cuentan las llamadas a `Sql.all`, incluidas autenticación y operaciones dentro de transacciones. El tiempo SQL incluye la espera de esas llamadas. Los bytes son el cuerpo JSON. El informe también recoge decodificación y agrupación, búsqueda local, construcción del grafo e inventario de archivos.
- **[Cliente web](../scripts/benchmark/web.mts).** Tras el ensayo de API, se abre una sesión en un perfil de navegador limpio. La segunda navegación conserva la biblioteca local. El servidor ya está caliente en ambas y Playwright intercepta la red. Se mide hasta ver el recuento completo y el buscador. Se introduce «ferrocarril» de una vez y se espera a que queden 2, 20 o 100 tarjetas en el DOM. El coste incluye automatización. El tiempo de construir el grafo en Node no mide el dibujo del árbol.
- **Integridad.** Se validaron referencias, permisos, originales, correcciones, enlaces, resultados de búsqueda, archivos y recuentos. La huella del JSON de biblioteca y del inventario coincidió entre cachés, pasadas y modo sin navegador. Una referencia alterada fue rechazada. La [prueba del generador](../apps/server/test/benchmark.test.ts) decodificó con FFmpeg el último segundo del WAV de media hora. Pasaron 290 de 290 pruebas, TypeScript, ESLint y `git diff --check`.

#### Repetir antes y después de un cambio

Desde la raíz, `npm run benchmark` ejecuta la variante sin interfaz. Para incluir la pantalla real se necesitan Chromium y `playwright-core`. Si Playwright se instaló aparte, definir `M0_TOOLS` como en 1.11. Usar el mismo equipo, entorno, parámetros y tamaño de ventana para las dos mediciones.

```sh
salida=$(mktemp -d)
exportar_banco_origins() {
  (cd apps/mobile && EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_DEMO_MODE=false EXPO_PUBLIC_API_URL=https://origins.test/api ../../node_modules/.bin/expo export --platform web --clear --output-dir "$1")
}
exportar_banco_origins "$salida/antes"
npm run benchmark -- --web "$salida/antes" --out "$salida/antes.json"

# Tras aplicar el cambio que se quiera medir, en la misma terminal
exportar_banco_origins "$salida/despues"
npm run benchmark -- --web "$salida/despues" --compare "$salida/antes.json" --out "$salida/despues.json"
```

El comparador imprime las diferencias como valor nuevo menos referencia. Rechaza un entorno, perfil, volumen o respuesta incompatible. Los archivos de salida se crean sin sobrescribir informes existentes. Si el contrato cambia de forma deliberada, revisar las diferencias antes de generar otra referencia. Quedan para los apartados siguientes los objetivos por operación, el sondeo durante dos minutos, los renderizados al grabar, la memoria y la fluidez de listas y árbol.

<a id="objetivos-22"></a>
### Comprobaciones de 2.2 · Objetivos por operación

**Decisión del 31 de diciembre de 2026.** Se adoptó el criterio conservador. Se compara cada tamaño y estado de caché por separado. Una mejora de transferencia no compensa una pérdida de datos ni una operación más lenta. Esta entrega fija la referencia y los objetivos. No cambia la sincronización de la aplicación.

#### Referencia y límites de tiempo

Se repitió el [banco de 2.1](#banco-21) en el mismo equipo y entorno, con la misma exportación web. Fueron 20 procesos independientes por tamaño, con una medición fría y otra caliente en cada uno. Las 120 observaciones se agruparon en seis series. Cada celda temporal muestra **mediana / p95 en milisegundos**. La mediana usa las dos posiciones centrales si el tamaño es par. El [cálculo del percentil](../scripts/benchmark/statistics.ts) ordena las muestras y toma la posición superior de 0,95 × N, contando desde 1. Con 20 valores es la posición 19. Con menos de 20 se guarda `null` para el p95.

| Tamaño y caché | Abrir Recuerdos | GET /library | Buscar en pantalla | Consultas SQL | Bytes por respuesta |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pequeña fría | 200 / 220 | 21,344 / 22,464 | 9,5 / 12 | 98 | 61.677 |
| Pequeña caliente | 92,5 / 104 | 3,6825 / 3,874 | 4 / 5 | 98 | 61.677 |
| Mediana fría | 230 / 232 | 51,5435 / 52,506 | 14 / 14 | 800 | 370.011 |
| Mediana caliente | 156 / 174 | 32,37 / 32,579 | 13 / 16 | 800 | 370.011 |
| Grande fría | 734 / 840 | 479,8565 / 501,503 | 37 / 40 | 3.920 | 1.855.915 |
| Grande caliente | 743,5 / 875 | 449,6335 / 481,86 | 40,5 / 47 | 3.920 | 1.855.915 |

Los [agregados completos](rendimiento/2.2-series.json) incluyen además tiempo SQL acumulado, decodificación y agrupación, búsqueda en memoria, cálculo del grafo e inventario. Cada mediana y p95 es el límite inicial del indicador correspondiente. Ante un aumento temporal, repetir la serie en condiciones equivalentes y revisar la causa antes de aceptar el cambio. El comparador avisa de aumentos temporales y devuelve error si aumentan las consultas o los bytes frente a una serie de referencia. Los límites futuros de 2.3 y 2.4 se comprueban aparte al implementar esas tareas.

#### Prioridad de optimización

1. **Sondeo sin cambios, 2.3.** Se mantuvo un recuerdo sintético en transcripción durante 120 segundos reales, sin trabajador ni proveedor. El [recorrido de sondeo](rendimiento/2.2-sondeo.json) cuenta respuestas de API posteriores a la carga inicial, salvo autenticación, y escrituras de la clave local de biblioteca. Fueron 24 respuestas de 1.855.922 bytes y 24 escrituras. Se propone conservar como máximo la frecuencia actual, con un presupuesto de 1 KiB por respuesta para el estado y la revisión de ese trabajo. Ninguna descarga completa ni reescritura mientras todo siga igual. Verificar también que un cambio real se aplica y que el sondeo cesa al terminar.
2. **Lectura de biblioteca, 2.4.** Tomar las 98 consultas del caso pequeño como techo para los tres tamaños tras agrupar SQL. El objetivo es que añadir recuerdos no multiplique las consultas. Para una carga completa se mantiene como máximo el tamaño actual de cada perfil. La reducción inicial de bytes se centra en evitar descargas repetidas.
3. **Grabación y desplazamiento, 2.8–2.10.** En los [dos](rendimiento/2.2-interaccion-1.json) [recorridos](rendimiento/2.2-interaccion-2.json) de Chromium se desplazaron 500 tarjetas en 60 pasos, se grabó con micrófono sintético y 1.000 personas montadas durante cinco segundos y se arrastró el árbol en 60 pasos con la grabación pausada. Los límites de la tabla son provisionales, redondeados a partir de los máximos observados de memoria y los mínimos de fluidez, con un techo de referencia de 60 fps. Los dos recorridos registraron 20 actualizaciones de React durante la grabación. Son cambios confirmados en la raíz, no renderizados individuales de cada componente. La memoria corresponde al máximo observado del montón de JavaScript y la fluidez a la frecuencia de `requestAnimationFrame`. Quedan pendientes las mediciones nativas y por componente. No se calcula p95 con dos recorridos.

#### Integridad, privacidad y repetición

El [comparador](../scripts/benchmark/run.mts) verifica la respuesta completa y el inventario frente a 2.1. En series nuevas contrasta también huellas independientes de identificadores, permisos, fuentes, resultados de búsqueda y parentescos. En web se comprobó el orden de las tarjetas además de la cantidad. Las seis series coincidieron con la referencia. Los informes contienen agregados, entorno y huellas, sin nombres de personas, textos familiares, credenciales ni audio.

Con la función de exportación de 2.1, repetir sobre el mismo equipo y versiones. En un entorno distinto crear una referencia propia omitiendo `--compare` en la primera ejecución. Guardar cada informe en una ruta nueva.

```sh
salida=$(mktemp -d)
exportar_banco_origins "$salida/web"
npm run benchmark -- --web "$salida/web" --samples 20 --compare docs/rendimiento/2.2-series.json --out "$salida/serie.json"
npm run benchmark -- --web "$salida/web" --journey poll --out "$salida/sondeo.json"
npm run benchmark -- --web "$salida/web" --journey interactions --out "$salida/interaccion.json"
```

Los [recorridos adicionales](../scripts/benchmark/journeys.mts) se ejecutan por separado con la biblioteca grande. Comparar sus resultados con la tabla de objetivos. Pasaron 293 de 293 pruebas, incluidas las [pruebas estadísticas y de integridad](../apps/server/test/benchmark-statistics.test.ts), TypeScript, ESLint y la revisión del diff. Se comprobó que una referencia con límites de consultas y bytes reducidos artificialmente produce código de salida 1.

<a id="estados-23"></a>
### Comprobaciones de 2.3 · Consultar solo estados

**Resultado del 31 de diciembre de 2026.** Con 500 recuerdos, 1.000 personas y un audio en transcripción durante 120 segundos, se redujeron un **99,99 %** los bytes de respuesta del sondeo. Se cuentan los cuerpos de las respuestas de API tras la carga inicial, salvo autenticación. Se excluyen cabeceras y cuerpos de petición.

| Medición | [Antes](rendimiento/2.2-sondeo.json) | [Después](rendimiento/2.3-sondeo.json) |
| --- | ---: | ---: |
| Respuestas en dos minutos | 24 | 23 |
| Bytes por respuesta | 1.855.922 | 143 |
| Bytes acumulados | 44.542.128 | 3.289 |
| Descargas completas | 24 | 0 |
| Escrituras de la biblioteca local | 24 | 0 |

El intervalo sigue siendo de cinco segundos. Según cuándo termine la última respuesta, en la ventana de medida caben 23 o 24. El [recorrido de sondeo](../scripts/benchmark/journeys.mts) exige ese intervalo de recuentos, un máximo de 1 KiB por respuesta para el trabajo único y cero descargas completas o escrituras.

#### Comportamiento y límites

- La [API](../apps/server/src/processing-status.ts) acepta en `POST /library/status` [lotes de hasta 100 identificadores con su tipo](../packages/shared/src/processing-status.ts). Consulta la familia autenticada con una sentencia por tipo presente, además de la gestión de sesión y familia. Devuelve tipo, identificador, estado y revisión. Omite títulos, contenido y texto de errores.
- El [cliente](../apps/mobile/src/lib/processing-status.ts) consulta únicamente trabajos en cola, transcripción, lectura o extracción. Descarta respuestas desfasadas y evita solapar ciclos. Los cambios de etapa se muestran en memoria. Si se cierra la app antes de terminar, la siguiente sincronización recupera la etapa actual.
- Al terminar, fallar o desaparecer un elemento, o cambiar su aviso, permiso de medios o conservación del audio, se recupera una copia completa para actualizar también personas, fuentes y vínculos. La sincronización incremental queda en 2.5. Si un servidor antiguo responde 404 o 405, se usa la actualización completa por compatibilidad. Desplegar la API antes del cliente para obtener el ahorro.

#### Verificación y reproducción

La [prueba de la API y del cliente](../apps/server/test/processing-status.test.ts) cubre el aislamiento entre familias, la validación, los identificadores coincidentes entre tipos, revisiones, borrado, respuestas tardías y lotes. En [Chromium](../scripts/check-shared-browser.mts), un audio pasó de cola a extracción sin cambiar la copia local. Al completarse el audio y fallar el documento, se guardaron el nuevo título y el error tras una única actualización completa. Durante los 11 segundos siguientes no hubo más peticiones de biblioteca.

Para repetirlo, usar la exportación aislada de [2.1](#banco-21) y las variables de entorno de prueba, sin credenciales externas. La verificación se realizó en SQLite local y Chromium con datos sintéticos. Quedan fuera PostgreSQL y dispositivos físicos.

```sh
salida=$(mktemp -d)
exportar_banco_origins "$salida/web"
npm run benchmark -- --web "$salida/web" --journey poll --out "$salida/sondeo.json"
node --import tsx scripts/check-shared-browser.mts "$salida/web" --processing
```

Pasaron 294 de 294 pruebas, TypeScript, ESLint, la exportación web, cuatro recorridos adicionales de sesión, permisos y envíos pendientes y `git diff --check`. En el acceso a datos se verificó que un lote de 100 audios necesita una consulta de estados y uno de 99 audios y un documento necesita dos.

#### Control de regresiones

La [serie de 120 observaciones](rendimiento/2.3-series.json) mantuvo las consultas, los bytes y las huellas de integridad de 2.2 en los tres tamaños sin trabajos activos. **Los tiempos superaron la referencia histórica.** En la biblioteca grande, abrir en frío pasó de 734 a 1.012,5 ms de mediana y de 840 a 1.394 ms de p95. También subieron los tiempos de operaciones ajenas al sondeo.

Se alternaron cuatro pasadas por versión y tamaño, invirtiendo el orden en las pares. El control usó la exportación web anterior y una copia de la API con la ruta de biblioteca previa a 2.3. Cada celda muestra las medianas en milisegundos de **control → versión actual**, con las mismas huellas de contenido.

| Tamaño y caché | Abrir Recuerdos | GET /library | Buscar en pantalla |
| --- | ---: | ---: | ---: |
| Mediana fría | 357 → 359 | 73,28 → 72,33 | 18 → 18 |
| Mediana caliente | 214 → 209,5 | 46,33 → 46,75 | 17 → 19,5 |
| Grande fría | 1.037,5 → 1.002,5 | 640,73 → 644,90 | 49 → 45,5 |
| Grande caliente | 1.131 → 1.028 | 616,07 → 624,57 | 41,5 → 41 |

El control también superó los tiempos históricos. Estas cuatro pasadas permiten contrastar las medianas, pero no descartar regresiones pequeñas ni estimar el p95. Queda verificado el objetivo específico de sondeo de 2.3. Se mantienen los límites de 2.2 y queda pendiente repetir el control temporal al agrupar SQL en 2.4.

<a id="sql-24"></a>
### Comprobaciones de 2.4 · Agrupar SQL

#### Qué cambia al abrir la biblioteca

- [Lecturas agrupadas](../apps/server/src/library-rows.ts). Cada consulta se limita a la familia autenticada. Los segmentos, afirmaciones, voces, participantes e historiales se agrupan por conversación. Los documentos conservan por separado las personas vinculadas, sus nombres ordenados, las relaciones, las detecciones, las exclusiones y las aprobaciones. Las consultas de acontecimientos separan personas y afirmaciones para evitar multiplicar filas. Audio y documento tienen índices independientes aunque compartan identificadores.
- [Montaje de la biblioteca](../apps/server/src/store.ts). Los bucles de lectura reutilizan los grupos, incluso para determinar la visibilidad de las personas. Se mantienen los textos originales y sus correcciones, los permisos, las personas pendientes y las reglas de revisión. No se consultan grupos sin padres. La restauración puntual de propuestas archivadas sigue siendo una operación de escritura independiente. Sus escrituras quedan fuera del presupuesto de lectura normal.
- [Coincidencias de personas](../packages/shared/src/identity.ts). Se calcula un índice de nombres por carga con las personas visibles. Evita normalizar ambos nombres por cada pareja y conserva el orden de los candidatos explícitos y de los apodos sin duplicados. Se descarta con la carga. No se comparte entre familias.

#### Resultados de la API y la interfaz

La [serie de 120 observaciones en SQLite y Chromium](rendimiento/2.4-series.json) repite las condiciones de 2.2. Cada celda temporal muestra **mediana / p95 en milisegundos**. La comparación mantuvo las huellas de las respuestas, permisos, fuentes, resultados de búsqueda, grafo e inventario en todos los tamaños.

| Tamaño y caché | Consultas antes → después | GET /library | Abrir Recuerdos | Buscar en pantalla | Bytes sin cambios |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pequeña fría | 98 → 31 | 30,03 / 34,88 | 266 / 295 | 12 / 18 | 61.677 |
| Pequeña caliente | 98 → 31 | 3,71 / 4,86 | 128,5 / 138 | 6 / 7 | 61.677 |
| Mediana fría | 800 → 31 | 37,86 / 39,79 | 280 / 287 | 19,5 / 21 | 370.011 |
| Mediana caliente | 800 → 31 | 11,92 / 12,27 | 194 / 199 | 18 / 24 | 370.011 |
| Grande fría | 3.920 → 31 | 88,32 / 97,46 | 465 / 491 | 48,5 / 55 | 1.855.915 |
| Grande caliente | 3.920 → 31 | 56,08 / 57,44 | 496 / 581 | 45,5 / 54 | 1.855.915 |

Con 500 recuerdos y 1.000 personas se redujeron las consultas un **99,21 %**. La mediana HTTP bajó un 81,60 % en frío y un 87,53 % en caliente frente a 2.2. La apertura grande también mejoró. La búsqueda en pantalla, la apertura pequeña y mediana y la duración HTTP pequeña quedaron por encima de la referencia histórica. Se mantienen los objetivos conservadores de 2.2.

El [control alternado](rendimiento/2.4-control.json) usó cuatro pasadas por versión y tamaño, invirtiendo el orden en las pares. Con la versión previa a 2.4 en el mismo equipo, la apertura mediana en frío tardó 379,5 ms frente a 284,5 ms con la nueva y la grande pasó de 1.088 a 471 ms. En la pequeña, la mediana HTTP en frío **subió de 30,90 a 33,39 ms** pese a que el tiempo SQL bajó de 2,67 a 1,66 ms. En caliente pasó de 5,28 a 4,11 ms. La búsqueda varió entre −1 y +2,5 ms respecto al control. Las cuatro pasadas no permiten estimar el p95. Se cumple el objetivo de consultas y tiempos HTTP de la biblioteca grande. Queda por vigilar la carga pequeña en frío en 2.5 y revisar la búsqueda en 2.7.

#### Verificación por motor

Se usaron SQLite en memoria y PostgreSQL 19.0 local en un socket privado, con las 31 migraciones del proyecto. Se simularon los objetos de autenticación y almacenamiento necesarios para instalar el esquema. Las pruebas comparan la lectura de biblioteca del servidor. No validan los servicios alojados de Supabase ni sus políticas con usuarios reales. No hubo cambios de esquema en la aplicación.

La [comparación de ambos motores](rendimiento/2.4-motores.json) ejecutó la versión anterior de `library()` y la nueva sobre los mismos datos, dentro de una transacción revertida por caso. Se comparó el JSON completo, incluido el orden de las listas, y se conservaron las huellas SHA-256. En cada motor coincidieron las respuestas antes y después en los seis casos. Estos recuentos internos excluyen las dos consultas de autenticación y familia que incluye el banco HTTP en SQLite.

| Datos sintéticos | 10 recuerdos | 100 recuerdos | 500 recuerdos |
| --- | ---: | ---: | ---: |
| Banco de 2.1, antes → después | 96 → 29 | 798 → 29 | 3.918 → 29 |
| Caso ampliado, antes → después | 100 → 31 | 838 → 31 | 4.118 → 31 |

El caso ampliado añade voces, acontecimientos documentales con los mismos identificadores que los de audio, citas corregidas, detecciones, exclusiones, aprobaciones y apodos. Las dos consultas adicionales recuperan personas y afirmaciones de los acontecimientos documentales. Su coste en consultas se mantiene al crecer la colección.

En una pasada ampliada, PostgreSQL devolvió las relaciones manuales en distinto orden que SQLite. La consulta previa tampoco fijaba su orden. Se mantuvo ese comportamiento para conservar la respuesta de cada motor. Al repetir, las huellas completas coincidieron también entre motores. El informe incluye además una huella con las relaciones ordenadas por identificador únicamente para el contraste entre motores.

Pasaron 296 de 296 pruebas, la exportación web, TypeScript, ESLint, cuatro recorridos de Chromium sobre sesiones, permisos y envíos pendientes y `git diff --check`.

#### Repetir las comprobaciones

Para SQLite, desde la raíz y sin conexiones externas, ejecutar la [prueba de agrupación](../apps/server/test/library-rows.test.ts). Para medir la API con la interfaz, usar la función de [exportación de 2.1](#banco-21) y el mismo entorno que en [2.2](#objetivos-22).

```sh
DATABASE_URL='' node --import tsx --test apps/server/test/library-rows.test.ts
salida=$(mktemp -d)
exportar_banco_origins "$salida/web"
npm run benchmark -- --web "$salida/web" --samples 20 --compare docs/rendimiento/2.2-series.json --out "$salida/serie.json"
```

<a id="sync-25"></a>
### Comprobaciones de 2.5 · Sincronización incremental

#### Funcionamiento

- La [API](../apps/server/src/library-sync.ts) acepta en `POST /library/sync` los tres modos del [contrato compartido](../packages/shared/src/library-sync.ts). `index` devuelve una revisión, metadatos e identificadores ordenados por colección. `detail` pide hasta 100 identificadores de una colección. Un cambio de revisión o de cuenta invalida la petición de detalle con HTTP 409 y obliga a renovar el índice.
- El [cliente](../apps/mobile/src/lib/library-sync.ts) usa `offline` para recibir juntos los detalles que necesita. La primera sincronización incluye toda la biblioteca autorizada para poder buscar en títulos, resúmenes y transcripciones sin conexión. Después solo viajan altas y modificaciones por registro, identificadores eliminados, metadatos y, cuando hace falta, el orden. Un cambio en un recuerdo envía ese recuerdo entero, incluidos sus segmentos. La descarga selectiva por identificador queda disponible en la API.
- El servidor recalcula el índice sobre la vista autorizada para detectar también cambios de permisos, fuentes y relaciones derivadas. Guarda en memoria identificadores y huellas por familia y usuario. Cada revisión dura 30 minutos. Se conservan hasta 256 revisiones y 100.000 entradas por proceso. Si la revisión ha caducado, pertenece a otro usuario, se ha desalojado o la petición llega a otro proceso, el servidor devuelve una copia completa de la cuenta actual. No hay migraciones ni servicios nuevos.
- [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx) descarta respuestas tardías y guarda la revisión junto con los datos en la cola de escritura de la cuenta. Una respuesta sin cambios actualiza la hora en pantalla y omite la escritura. Si hay cambios se persiste la copia combinada completa. Los audios locales pendientes se conservan. Tras guardar un borrado remoto se retiran únicamente los archivos sin otras referencias en cuentas, borradores o tomas.
- La ruta `GET /library` sigue disponible. El cliente recurre a ella si la ruta nueva devuelve 404 o 405. Ante una desconexión conserva la última copia y permite reintentar desde **Actualizar recuerdos**. La prueba sin conexión parte de una sesión validada. Se mantiene la comprobación de sesión al abrir la aplicación desde cero.

#### Mediciones de transferencia

El [banco de sincronización](../scripts/benchmark/sync.mts) compara el contenido reconstruido con la lectura completa de la misma biblioteca en SQLite local. Los [resultados](rendimiento/2.5-sync.json) cuentan cuerpos de respuesta JSON, sin cabeceras ni peticiones. El índice y el detalle se probaron por separado. El cliente habitual realiza una petición por actualización.

| Tamaño | Primera copia con revisión | Solo índice | Detalle de un recuerdo corto | Sin cambios | Tras renombrar, antes → después |
| --- | ---: | ---: | ---: | ---: | ---: |
| 10 recuerdos | 61.750 B | 2.200 B | 2.325 B | 70 B | 61.678 → 2.483 B |
| 100 recuerdos | 370.084 B | 20.452 B | 2.325 B | 70 B | 370.012 → 2.483 B |
| 500 recuerdos | 1.855.988 B | 101.572 B | 2.325 B | 70 B | 1.855.916 → 2.483 B |

La primera copia cuesta 73 bytes adicionales frente a la lectura anterior. En la biblioteca grande se ahorra el **99,996 %** de los bytes al comprobar que nada cambió y el **99,87 %** tras renombrar el recuerdo corto. El ahorro depende del tamaño de los registros modificados. Los tres tamaños mantienen las 31 consultas de 2.4 por petición.

**Coste en servidor.** La transferencia es incremental. La lectura SQL y el cálculo de las huellas siguen recorriendo la biblioteca. En 20 repeticiones locales con 500 recuerdos, la mediana y el p95 HTTP fueron 42,72 / 83,83 ms para la lectura completa tras editar, 43,36 / 93,02 ms para la actualización incremental tras editar y 42,30 / 97,91 ms sin cambios. Los percentiles altos superaron al control. El criterio conservador de tiempos sigue abierto aunque baje el tráfico.

La [serie de 120 observaciones en Chromium y SQLite](rendimiento/2.5-series.json) mantuvo las huellas de contenido, permisos, fuentes, inventario, grafo y búsqueda. La medición directa de API de esta serie sigue usando `GET /library` como control. La interfaz usa la sincronización nueva. La mediana de apertura en frío de la biblioteca pequeña pasó de 266 a 275,5 ms frente a 2.4. En la grande pasó de 465 a 501,5 ms en frío y de 496 a 514,5 ms en caliente. La búsqueda grande dio 51 y 48,5 ms, respectivamente. Conviene volver a medir con los índices de 2.6 y 2.7. Se conservan las referencias originales.

#### Pruebas y reproducción

Las [pruebas de API y fusión](../apps/server/test/library-sync.test.ts) cubren cuentas y familias distintas, caducidad, detalle obsoleto, ediciones desde dos sesiones, reparación de cambios locales, orden, permisos y borrados. Si dos dispositivos editan un mismo título prevalece el último valor confirmado por el servidor. No se combinan automáticamente los textos.

El [recorrido de Chromium](../scripts/check-shared-browser.mts) interrumpe una petición y busca una palabra que solo aparece en la transcripción, retiene una respuesta mientras llega una versión más reciente, elimina un recuerdo remoto y comprueba el audio pendiente en IndexedDB. También simula una API anterior y cambia de cuenta. El recorrido de procesamiento de 2.3 ahora verifica una única actualización incremental al terminar los trabajos.

Pasaron 299 de 299 pruebas, TypeScript, ESLint, la exportación web, seis recorridos en Chromium y `git diff --check`. Se verificó en local con datos sintéticos. No se desplegó el cambio ni se validó esta entrega en PostgreSQL o dispositivos físicos.

Desde la raíz, con el entorno local aislado y la función de [exportación de 2.1](#banco-21), usar rutas de salida nuevas.

```sh
salida=$(mktemp -d)
exportar_banco_origins "$salida/web"
node --import tsx --test apps/server/test/library-sync.test.ts
node --import tsx scripts/benchmark/sync.mts "$salida/sync.json"
node --import tsx scripts/check-shared-browser.mts "$salida/web" --sync
node --import tsx scripts/check-shared-browser.mts "$salida/web" --processing
npm run benchmark -- --web "$salida/web" --samples 20 --compare docs/rendimiento/2.4-series.json --out "$salida/serie.json"
```

<a id="indices-26"></a>
### Comprobaciones de 2.6 · Índices reutilizables

#### Cambios y vigencia

- [Índices de biblioteca](../apps/mobile/src/lib/library-index.ts). Los mapas se construyen la primera vez que se consultan. Cada instancia de [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx) mantiene sus propias búsquedas. Al cambiar de usuario se descarta la caché. Los datos de demostración y los reales tienen objetos distintos. Cada nueva versión de la biblioteca obtiene índices nuevos. Se usan referencias débiles y los índices quedan fuera del almacenamiento y las exportaciones.
- [Sincronización](../apps/mobile/src/lib/library-sync.ts). Se copian los mapas que necesitan cambios. Se conservan las conversaciones si solo cambian otras colecciones y se mantienen las grabaciones locales fuera del orden recibido del servidor. Los cambios deben seguir creando objetos nuevos, sin modificar la versión anterior en memoria.
- [Parentescos](../apps/mobile/src/lib/family-route.ts), [fichas](../apps/mobile/src/lib/person-archive.ts) y [cronología](../apps/mobile/src/lib/timeline.ts). Se consultan las relaciones de ambos extremos en el orden original. Las afirmaciones y los segmentos se buscan dentro de su fuente. Un documento y una conversación pueden compartir identificadores sin mezclar citas. Las fichas de personas, documentos y recuerdos usan los mismos índices.
- [Distribución del árbol](../apps/mobile/src/components/family-layout.ts). Se agrupan los hijos por progenitor y se guardan las posiciones de las generaciones ya calculadas. Los grupos de parejas se consultan por identificador al orientar los bloques. El explorador evita filtrar la lista de personas cuando el selector de destino está cerrado.

#### Comparación antes y después

Se compararon las funciones previas de 2.5 y las nuevas sobre las mismas [bibliotecas sintéticas](../scripts/benchmark/library.ts) de 10, 100 y 500 recuerdos. Se comprobó la igualdad de los resultados serializados antes de medir. Los [resultados por tamaño](rendimiento/2.6-indices.json) recogen cuatro pasadas de calentamiento y 20 observaciones por versión alternando el orden. Las cifras siguientes son **mediana / p95 en milisegundos** para 500 recuerdos y 1.000 personas. Miden funciones en Node con los índices reutilizados. La primera construcción y el dibujo de la interfaz se evalúan aparte.

| Operación | Antes | Después |
| --- | ---: | ---: |
| Calcular posiciones del árbol | 20,905 / 21,244 | 0,794 / 0,903 |
| Buscar la ruta entre la primera y la última persona | 2,473 / 2,588 | 2,118 / 2,281 |
| Reunir las fuentes de la primera persona | 11,949 / 12,003 | 8,721 / 8,819 |
| Construir la cronología | 0,619 / 0,863 | 0,629 / 0,838 |
| Aplicar el cambio de nombre de una persona | 0,076 / 0,089 | 0,025 / 0,028 |
| Aplicar el cambio de título de un recuerdo | 0,064 / 0,072 | 0,043 / 0,049 |

El cálculo de posiciones tardó un **96,2 % menos** de mediana, con las mismas coordenadas. La cronología subió 0,010 ms de mediana y bajó en p95. En la biblioteca mediana aplicar un cambio de título pasó de 0,013 a 0,015 ms. Se mantienen los objetivos de 2.2.

La [serie de 120 observaciones en Chromium y SQLite](rendimiento/2.6-series.json) mantuvo 31 consultas, los mismos bytes y las huellas de contenido, permisos, fuentes, resultados de búsqueda, grafo e inventario en todos los tamaños. Recuerdos abrió en la biblioteca grande en 370,5 ms en frío y 363 ms en caliente de mediana. La búsqueda tardó 41 y 37 ms, con p95 de 47 y 53 ms. La búsqueda en frío y ambos p95 superan la referencia de 2.2. Se revisarán en 2.7. Los tiempos globales también dependen de la carga del equipo.

**Interacción y memoria.** Se alternó una [primera pasada de 2.6](rendimiento/2.6-interaccion-1.json), un [control con la exportación de 2.5](rendimiento/2.6-control.json) y una [segunda pasada de 2.6](rendimiento/2.6-interaccion-2.json). Las dos pasadas nuevas mantuvieron 500 tarjetas y 1.000 personas montadas. El árbol se desplazó a 59,5 y 59,7 fps. Su pico de memoria JS varió entre 438,7 y 515,4 MB frente a 466,8 MB en el control. La lista alcanzó 46,11 MB. Al grabar con el árbol abierto hubo 20 actualizaciones de React en cinco segundos y un pico de 372,9 MB frente a 362,5 MB en el control. Los objetivos provisionales de memoria siguen abiertos para 2.8–2.10. Estas pasadas no permiten atribuir el aumento a una causa concreta.

#### Verificación y reproducción

Las [pruebas de índices](../apps/server/test/library-index.test.ts) comparan la sincronización incremental con la lectura completa de SQLite tras fusionar personas, renombrar la ficha y eliminar una conversación y una persona. Cubren cambios de cuenta, homónimos, identificadores coincidentes, orden de las citas, vínculos y conservación de la versión anterior.

Pasaron **302 de 302 pruebas**, TypeScript, ESLint, exportación web, seis recorridos funcionales en Chromium y `git diff --check`. Se verificaron también la búsqueda sin red, las respuestas tardías, el audio pendiente y el fin del sondeo. Las pruebas fueron locales, sin despliegue ni medición en dispositivos físicos.

Para repetir la regresión y los recorridos con el entorno aislado de [2.1](#banco-21), usar desde la raíz una carpeta nueva.

```sh
DATABASE_URL='' node --import tsx --test apps/server/test/library-index.test.ts apps/server/test/library-sync.test.ts apps/server/test/family-graph.test.ts
salida=$(mktemp -d)
exportar_banco_origins "$salida/web"
npm run benchmark -- --web "$salida/web" --samples 20 --compare docs/rendimiento/2.5-series.json --out "$salida/serie.json"
npm run benchmark -- --web "$salida/web" --journey interactions --out "$salida/interaccion.json"
```

<a id="busqueda-27"></a>
### Comprobaciones de 2.7 · Búsqueda de recuerdos

#### Funcionamiento

- [Recuerdos](../apps/mobile/src/app/(tabs)/memories.tsx) reutiliza los resultados mientras se mantengan la biblioteca, la consulta y el filtro. Una consulta vacía o con espacios evita leer los segmentos incluso cuando desaparece el último elemento del filtro.
- [El buscador](../apps/mobile/src/lib/memory-filters.ts) normaliza mayúsculas y tildes al consultar cada recuerdo por primera vez. Conserva el orden y las coincidencias parciales en el título, el resumen y las frases entre segmentos. Busca también en el nombre y en cada alias de las personas visibles vinculadas mediante `participantIds`.
- [El índice](../apps/mobile/src/lib/library-index.ts) conserva los textos por objeto con referencias débiles y se reinicia al cambiar de cuenta. La sincronización incremental debe seguir sustituyendo los objetos modificados. Si cambia una persona, se consultan sus datos actuales sin reconstruir las transcripciones. El índice se descarta al cerrar la aplicación.

#### Rendimiento

El [banco de búsqueda](../scripts/benchmark/search.mts) comparó los once prefijos de «ferrocarril» en bibliotecas de 10, 100 y 500 recuerdos. Verificó las mismas coincidencias en el mismo orden y alternó las versiones durante cuatro rondas de calentamiento y 20 mediciones. La tabla muestra **mediana / p95 en ms de cálculo en Node** para 500 recuerdos, 4.740 segmentos y 1.000 personas. [Resultados completos](rendimiento/2.7-busqueda.json).

| Operación | 2.6 | 2.7 con construcción inicial | 2.7 con índice disponible |
| --- | ---: | ---: | ---: |
| Consultar la palabra completa | 0,157 / 0,178 | 0,946 / 1,339 | 0,048 / 0,060 |
| Escribir las once letras | 1,746 / 2,266 | 1,351 / 1,776 | 0,433 / 0,447 |

La primera consulta aislada cuesta 0,789 ms más de mediana. Escribir la palabra completa tarda un 22,6 % menos desde cero y un 75,2 % menos al reutilizar el índice. Con estos tamaños se mantiene el índice en memoria para evitar guardar otra copia de las transcripciones y gestionar su borrado. Revisar esta decisión si crece el coste inicial en dispositivos físicos.

La [serie de 120 observaciones en Chromium y SQLite](rendimiento/2.7-series.json) conservó las huellas de resultados, permisos, fuentes, inventario y grafo, las 31 consultas y los bytes de respuesta de cada tamaño. En la biblioteca grande la mediana de búsqueda en pantalla pasó de 41 a 40 ms en frío y de 37 a 38 ms en caliente frente a 2.6. Los p95 bajaron de 47 a 43 ms y de 53 a 49 ms. En la biblioteca de 100 recuerdos la búsqueda subió 1 ms en ambos modos. **Siguen abiertos los objetivos de 2.2** para la mediana en frío y ambos p95 de la biblioteca grande. La serie general construye el índice de búsqueda en cada observación, incluso con la biblioteca caliente.

#### Verificación y reproducción

Pasaron **306 de 306 pruebas**, TypeScript, ESLint, exportación web y los recorridos de Chromium. Las pruebas de [filtros](../apps/server/test/memory-filters.test.ts) y [búsqueda](../apps/server/test/memory-search.test.ts) cubren «Jose», «José», acentos descompuestos, cambios de participante, bajas, caché y cambio de cuenta. En [Chromium](../scripts/check-shared-browser.mts), tras cargar la biblioteca y desconectar la red, se encontró un recuerdo por un participante ausente de la transcripción y por su alias. Al reconectar y sincronizar, la búsqueda activa descartó el alias anterior y reconoció el nuevo nombre. También se verificaron el audio pendiente y el fin del sondeo. Sin despliegue ni pruebas en dispositivos físicos.

Desde la raíz, con el entorno aislado de [2.1](#banco-21), ejecutar en una carpeta nueva.

```sh
salida=$(mktemp -d)
node --import tsx --test apps/server/test/memory-filters.test.ts apps/server/test/memory-search.test.ts
DATABASE_URL='' SUPABASE_URL='' node --import tsx scripts/benchmark/search.mts "$salida/busqueda.json"
exportar_banco_origins "$salida/web"
node --import tsx scripts/check-shared-browser.mts "$salida/web" --sync
npm run benchmark -- --web "$salida/web" --samples 20 --compare docs/rendimiento/2.6-series.json --out "$salida/serie.json"
```

<a id="grabador-28"></a>
### Comprobaciones de 2.8 · Aislar el grabador

#### Cambios

- [useLibraryRecording](../apps/mobile/src/state/useLibraryRecording.ts) mantiene una referencia estable al [reloj](../apps/mobile/src/lib/recording-clock.ts). Consulta el grabador cada 250 ms solo durante una toma convencional y elimina el intervalo al terminar o desmontarse. Lee la duración directamente del grabador antes de detenerlo. [Manos libres](../apps/mobile/src/state/useListenVoice.tsx) utiliza su propio reloj alimentado por los eventos de voz.
- [La pantalla de grabación](../apps/mobile/src/app/recording.tsx) escucha los cambios de pausa. Solo la onda necesita cada muestra de nivel y tiempo. El contador y la [barra minimizada](../apps/mobile/src/components/ui.tsx) leen segundos enteros. Las muestras idénticas no generan avisos. Iniciar, guardar y descartar siguen siendo cambios de estado compartidos.
- La extracción de [4.1](#biblioteca-41) conservó esta separación. La entrevista y las muestras de perfil ya tenían grabadores locales y quedan fuera de esta medición.

#### Resultados en Chromium

El [recorrido de interacción](../scripts/benchmark/journeys.mts) usó micrófono sintético, SQLite y una ventana de 390 × 844. Tras estabilizar la navegación, midió cinco segundos en Recuerdos con 500 tarjetas y otros cinco en Familia con 1.000 personas. El contador avanzó cinco segundos en cada intervalo. Se contaron las actualizaciones de la raíz de React y, como indicador de renderizado de cada pantalla, los cambios de identidad de las propiedades que entrega a la primera tarjeta o al mapa. La instrumentación de React se instala solo en el navegador de prueba.

| Medición durante la grabación | [Control 2.7](rendimiento/2.8-control.json) | [Convencional 2.8](rendimiento/2.8-grabacion.json) | Manos libres [1](rendimiento/2.8-voz-1.json) / [2](rendimiento/2.8-voz-2.json) |
| --- | ---: | ---: | ---: |
| Actualizaciones de React en cada intervalo | 20 | 5 | 5 / 5 |
| Renderizados de Recuerdos | 20 | 0 | 0 / 0 |
| Renderizados de Familia | 20 | 0 | 0 / 0 |
| Pico de memoria JS en Recuerdos | 230,8 MB | 74,1 MB | 102,3 / 93,4 MB |
| Pico de memoria JS en Familia | 373,5 MB | 105,7 MB | 144,8 / 136,4 MB |
| Fluidez con Familia abierta | 42,8 fps | 60,2 fps | 60,0 / 60,2 fps |

Se cumple el objetivo provisional de 2.2 durante la grabación. La comparación directa entre versiones corresponde al modo convencional. Los picos son del montón de JavaScript y varían con la recolección de memoria. El recorrido ahora incluye grabación en Recuerdos antes de navegar a Familia.

**Pendiente para 2.9 y 2.10.** Al desplazar la lista antes de grabar se alcanzaron 46,48 MB frente al objetivo de 46,1 MB. Al arrastrar el árbol en pausa se midieron 59,6 fps en modo convencional y 49,5 y 59,8 fps en manos libres. Una pasada quedó por debajo del objetivo de 59 fps. Repetir al limitar los nodos visibles. Las muestras no bastan para estimar un p95.

#### Verificación y reproducción

El contador se detuvo al pausar y avanzó al reanudar. Se comprobó la onda en ambos estados, se guardó el recuerdo y se decodificó el audio de IndexedDB. La diferencia entre la duración guardada y el audio fue inferior a 0,1 s en los cuatro informes. Pasaron **308 de 308 pruebas**, incluidas las [pruebas del reloj](../apps/server/test/recording-clock.test.ts), TypeScript, ESLint, las dos exportaciones web y los recorridos de sincronización, cuentas, audio local, exportación y fin del sondeo. Sin despliegue. Queda pendiente comprobar micrófono real, segundo plano y consumo nativo en dispositivos físicos.

Para repetir con el entorno aislado y la función de [2.1](#banco-21), ejecutar desde la raíz. La segunda exportación activa el piloto de voz únicamente para esa prueba.

```sh
salida=$(mktemp -d)
node --import tsx --test apps/server/test/recording-clock.test.ts
exportar_banco_origins "$salida/web"
npm run benchmark -- --web "$salida/web" --journey interactions --out "$salida/grabacion.json"
EXPO_PUBLIC_LISTEN_PILOT=web=wake exportar_banco_origins "$salida/voz"
BENCHMARK_HANDS_FREE=1 npm run benchmark -- --web "$salida/voz" --journey interactions --out "$salida/voz.json"
```

<a id="listas-29"></a>
### Comprobaciones de 2.9 · Listas extensas

#### Alcance

- [Screen](../apps/mobile/src/components/ui.tsx) admite una lista vertical en lugar del desplazamiento habitual. La cabecera de la aplicación y la barra de grabación quedan fuera de la lista. El contenido inicial forma parte de su encabezado y mantiene los campos montados. Se conservan márgenes, zonas seguras, ajuste al teclado y alturas variables. La lista empieza con seis filas y utiliza una ventana de cinco pantallas.
- [Recuerdos](../apps/mobile/src/app/(tabs)/memories.tsx) conserva el buscador, los filtros y los avisos. Identifica cada tarjeta por el ID de la conversación, indica el total de coincidencias y deja la actualización manual al pie. El reproductor permanece en la ficha.
- [Archivo IA](../apps/mobile/src/app/(tabs)/archive.tsx) muestra en una lista las coincidencias de personas, la acción de añadir un documento y los documentos familiares. Las claves distinguen los tipos de fila. Una búsqueda de persona vacía evita recorrer todas las personas. El título y la fecha del documento comparten línea cuando caben y se pueden ajustar a varias líneas. Esto reduce la diferencia de altura entre filas de personas y documentos. Los recuentos de ambas pantallas usan avisos de accesibilidad no intrusivos.
- **Afirmaciones.** El [generador](../scripts/benchmark/library.ts) crea una por recuerdo y una por documento. [Revisar recuerdos](../apps/mobile/src/app/review.tsx) presenta una cada vez. Se mantienen los editores y las citas de cada ficha. Si aparecen fuentes con muchas afirmaciones, medir su distribución y probar la edición de una cita fuera del área visible antes de virtualizarlas.

#### Recorrido completo

El [recorrido de listas](../scripts/benchmark/journeys.mts) avanza algo más de media pantalla por paso en Chromium a 390 × 844. Registra las filas que entran en la zona visible y verifica su orden, desde la primera hasta la última. La tabla muestra el máximo de filas de cada tipo montadas a la vez, incluidas las que quedan fuera de la vista.

| Lista | [Control 2.8](rendimiento/2.9-control.json) | [Pasada 1](rendimiento/2.9-listas-1.json) | [Pasada 2](rendimiento/2.9-listas-2.json) |
| --- | ---: | ---: | ---: |
| 500 recuerdos | 500 | 27 | 27 |
| 1.000 personas localizadas por alias | 1.000 | 44 | 44 |
| 100 documentos | 100 | 53 | 58 |

Al pasar de 1.000 coincidencias a la lista de documentos, el desplazamiento rápido saltaba algunas cartas con el diseño inicial. Tras compactar las tarjetas, los dos recorridos completos verificaron todas las filas en orden. Se comprobó el foco de ambos buscadores, borrar una consulta sin coincidencias, reproducir y pausar audio, conservar el filtro de texto y volver al recuerdo con 0 px de diferencia. Se abrió el último documento y se volvió a la lista.

#### Rendimiento

La [serie de 120 observaciones en Chromium y SQLite](rendimiento/2.9-series.json) conservó 31 consultas, los mismos bytes y las huellas de contenido, permisos, fuentes, resultados, grafo e inventario en los tres tamaños. Se comparó con la [última serie completa](rendimiento/2.7-series.json). Son medianas en milisegundos en frío / caliente.

| Recuerdos | Apertura anterior | Apertura 2.9 | Búsqueda anterior | Búsqueda 2.9 |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 212 / 94 | 208 / 91,5 | 9 / 4 | 11,5 / 5 |
| 100 | 228,5 / 147 | 212,5 / 106 | 16 / 15 | 11 / 6 |
| 500 | 378,5 / 362 | 251,5 / 144,5 | 40 / 38 | 12 / 8,5 |

En la biblioteca grande el p95 de apertura fue de 318 / 178 ms y el de búsqueda de 14 / 11 ms. **Cambió el criterio de fin de búsqueda** porque ya no se montan todos los resultados. El [banco web](../scripts/benchmark/web.mts) espera el recuento y la primera tarjeta correcta o todas las tarjetas si caben. Después recorre y verifica fuera del cronómetro cada coincidencia de «ferrocarril» en orden. Los tiempos de búsqueda anteriores incluían el montaje de la lista completa. En la pequeña la mediana subió 2,5 / 1 ms. También aumentó el p95 HTTP en frío de la grande de 70,2 a 84,5 ms, sin cambios de servidor.

#### Desplazamiento y grabación

En [dos](rendimiento/2.9-interaccion-1.json) [pasadas](rendimiento/2.9-interaccion-2.json) de 60 pasos por Recuerdos se midieron 60,2 y 59,7 fps y picos de memoria JS de 22,84 y 22,35 MB frente a 46,48 MB en [2.8](rendimiento/2.8-grabacion.json). El desplazamiento de 60 pasos usa la altura disponible en cada instante, que crece al montar filas. La cobertura completa se comprueba por separado. Una pasada quedó 0,3 fps por debajo del objetivo provisional de 60. Al arrastrar el árbol se registraron 52,3 y 59,8 fps. Revisar la variación en 2.10.

En ambas pasadas avanzó el contador cinco segundos sin renderizados adicionales de Recuerdos ni Familia. Se verificaron pausa, reanudación, guardado y decodificación del audio. La serie y la primera medición de interacción son anteriores al ajuste visual de las cartas de Archivo, que no interviene en esas pruebas.

Pasaron **308 de 308 pruebas**, TypeScript, ESLint, Prettier, exportación web y los recorridos de cuentas, audio local, sincronización sin red y fin del sondeo. Se comprobaron etiquetas y controles accesibles en Chromium. Queda pendiente la lectura con VoiceOver y TalkBack en dispositivos físicos. Sin despliegue.

#### Reproducción

Usar la función de [2.1](#banco-21) y Chromium con datos sintéticos. Para medir el control, repetir el recorrido `lists` con la exportación de 2.8 y un archivo de salida distinto.

```sh
salida=$(mktemp -d)
exportar_banco_origins "$salida/web"
npm run benchmark -- --web "$salida/web" --journey lists --out "$salida/listas.json"
npm run benchmark -- --web "$salida/web" --journey interactions --out "$salida/interaccion.json"
npm run benchmark -- --web "$salida/web" --samples 20 --compare docs/rendimiento/2.7-series.json --out "$salida/serie.json"
```

<a id="arbol-210"></a>
### Comprobaciones de 2.10 · Árbol grande

#### Implementación

[FamilyTreeMap](../apps/mobile/src/components/FamilyTreeMap.tsx) conserva el grafo, las posiciones, los parentescos y las rutas completas. [El filtro de fichas](../apps/mobile/src/components/tree-viewport.ts) convierte los límites de la pantalla en coordenadas del mapa con el zoom y el desplazamiento vigentes. Incluye las fichas parcialmente visibles y añade un margen de 96 unidades de pantalla por lado para anticipar el arrastre. Antes de medir el área no monta fichas. El recorrido del filtro es lineal en el número de personas.

[FamilyArt](../apps/mobile/src/components/FamilyArt.tsx) reutiliza las fichas que conservan sus propiedades. Las conexiones SVG siguen dibujándose aunque sus dos extremos estén fuera de la vista. «Ver todo el árbol» puede montar las 1.000 fichas porque todas quedan dentro del encuadre. Cuando el zoom baja del 1 % el indicador muestra «<1%».

#### Comparación con 2.9

El [banco de interacción](../scripts/benchmark/journeys.mts) usó Chromium a 390 × 844, SQLite, 500 recuerdos, 1.000 personas y 999 conexiones. Se grabó durante cinco segundos con Familia abierta y se arrastró el mapa en 60 pasos con el audio pausado. Se repitió el recorrido convencional dos veces y se comprobó también manos libres. La memoria es el pico del montón JavaScript de la página en cada intervalo.

| Medición | [Control 2.9](rendimiento/2.10-control.json) | [2.10 convencional 1](rendimiento/2.10-interaccion-1.json) | [2.10 convencional 2](rendimiento/2.10-interaccion-2.json) | [2.10 manos libres](rendimiento/2.10-voz.json) |
| --- | ---: | ---: | ---: | ---: |
| Fichas montadas al acabar el arrastre | 1.000 | 1 | 1 | 1 |
| Memoria durante la grabación | 74,88 MB | 24,46 MB | 24,56 MB | 48,38 MB |
| Memoria durante el arrastre | 336,64 MB | 35,11 MB | 35,18 MB | 42,41 MB |
| Fluidez durante el arrastre | 59,6 fps | 59,7 fps | 59,7 fps | 60,3 fps |
| Duración de los 60 pasos automatizados | 2.989 ms | 1.005 ms | 1.006 ms | 996 ms |

El pico de memoria durante el arrastre convencional bajó aproximadamente un 89,5 %. La referencia inicial está en una zona poco poblada. Estas cifras corresponden a ese encuadre, sin extrapolarlas a la vista completa. La duración incluye la automatización y las muestras son insuficientes para calcular un p95. El reloj provocó cinco actualizaciones de React y ningún renderizado adicional de Familia. El audio guardado se decodificó con menos de 0,1 s de diferencia respecto a su duración registrada.

#### Comprobaciones funcionales

- El [recorrido de navegación](rendimiento/2.10-arbol.json) localizó por búsqueda una persona que no estaba montada. Se contaron cinco fichas en la zona elegida y seis tras arrastrar. La ficha seleccionada salió del área y volvió al pulsar el control de centrado. El trazado de descendencia permaneció idéntico. Se probaron acercar, alejar, encuadrar las 1.000 personas, cambiar de perspectiva, abrir y cerrar pantalla completa, volver a la referencia propia y abrir la ficha.
- Las [pruebas de límites](../apps/server/test/tree-viewport.test.ts) verifican intersecciones, margen, diferentes tamaños y escalas, orden, líneas sin extremos visibles y parentescos en ambos sentidos. El plegado se simuló omitiendo posiciones de una rama y restaurándolas. El control de plegado y su validación interactiva se completaron en [3.16](#vistas-316).
- Pasaron **312 de 312 pruebas**, TypeScript, ESLint, las exportaciones web y los recorridos de grabación, cambio de cuenta, cancelación, audio local, exportación, búsqueda sin red, sincronización y fin del sondeo. Sin despliegue. Queda pendiente probar gestos táctiles, lectores de pantalla y consumo nativo en teléfonos físicos.

#### Reproducción

Con la función y el entorno de [2.1](#banco-21), ejecutar desde la raíz en una carpeta nueva.

```sh
salida=$(mktemp -d)
node --import tsx --test apps/server/test/tree-viewport.test.ts apps/server/test/tree-paths.test.ts
exportar_banco_origins "$salida/web"
npm run benchmark -- --web "$salida/web" --journey tree --out "$salida/arbol.json"
npm run benchmark -- --web "$salida/web" --journey interactions --out "$salida/interaccion.json"
EXPO_PUBLIC_LISTEN_PILOT=web=wake exportar_banco_origins "$salida/voz"
BENCHMARK_HANDS_FREE=1 npm run benchmark -- --web "$salida/voz" --journey interactions --out "$salida/manos-libres.json"
```

#### Balance de la fase 2

- **Mejoras.** La biblioteca grande pasó de 3.920 a 31 consultas. La sincronización sin cambios pasó de 1.855.915 a 70 bytes y evitó la escritura local. Se redujeron el trabajo del grabador, la memoria de las listas y el número de fichas montadas en el árbol.
- **Sin cambios.** La respuesta completa de la biblioteca grande conserva sus 1.855.915 bytes. Siguen disponibles la lectura completa y la compatibilidad con el servidor anterior. En 2.10 no se modificaron el servidor ni la sincronización.
- **Seguimiento.** Se mantienen los objetivos conservadores de 2.2. Vigilar la primera búsqueda, las variaciones de tiempos en bibliotecas pequeñas y la fluidez en equipos reales. El cambio de criterio de medición de búsqueda se detalla en [2.9](#listas-29). La fase se cierra con pruebas locales. La validación en preproducción y dispositivos físicos de 1.14 sigue abierta.

<a id="inicio-31"></a>
### Comprobaciones de 3.1 · Priorizar la acción principal

**Diseño recuperado.** Se retiró el rediseño compacto y se recuperó la distribución anterior. El botón circular muestra «Grabar» y el lector de pantalla anuncia «Grabar conversación» o «Empezar entrevista». El permiso y el destino del audio vuelven al bloque con el escudo, debajo de «Importar audio». A 320 × 640 hay que desplazarse para leerlos. El texto distingue el envío manual del automático y explica qué se comparte durante la entrevista según la configuración. Las consultas por voz conservan su confirmación adicional.

Capturas a 390 × 844 con datos sintéticos y el piloto de voz habilitado en [Escuchar](interfaz/3.1-escuchar.png) y [Entrevistar](interfaz/3.1-entrevistar.png).

| Prueba | Resultado local |
| --- | --- |
| [Inicio y grabación](../scripts/check-mobile-web.mts) con y sin piloto de voz | Con letra normal, el botón de ambos modos queda entero por encima de las pestañas sin desplazarse a 320 × 640 y a 360, 375, 390, 393, 414, 430 y 768 px de ancho por 844 de alto. Se comprobó el orden de las acciones secundarias. |
| Accesibilidad | Se revisaron letra muy grande, modo sencillo, contraste y tema oscuro. En la pantalla más pequeña puede hacer falta desplazarse. Se comprobó la apertura y el cierre del selector de participantes. El corte en la barra inferior queda registrado en 3.23. |
| Privacidad y estado | Se comprobaron los avisos con envío manual, automático y entrevista sin conservar audio, la selección de participantes al cambiar de modo y la confirmación del asistente. La prueba diferencia la lectura de sincronización mediante `POST /library/sync` de las escrituras. |
| Continuidad | Pasaron la grabación sin conexión, pausa, reanudación, reintento y sincronización. También pasaron los recorridos de navegador compartido, importación, cancelación y cambio de cuenta. |
| [Entrevista y voz](../scripts/check-live-web.mts) antes de recuperar el diseño | Se simularon un fallo de conexión y su reintento, preguntas, silencio y guardado. Las consultas manuales y manos libres se probaron al minimizar, navegar, pausar, continuar y descartar. |
| Calidad | Pasaron `npm run typecheck`, `npm run lint` y, antes de recuperar el diseño, las 312 pruebas de `npm run security:voice:mac`. |

Para repetir los recorridos desde la raíz, usar la función y el entorno aislado de [2.1](#banco-21), con Playwright en `M0_TOOLS` y Chrome instalado.

```bash
salida=$(mktemp -d)
exportar_banco_origins "$salida/web"
EXPO_PUBLIC_LISTEN_PILOT=web=wake exportar_banco_origins "$salida/voz"
MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/web"
MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
node --import tsx scripts/check-live-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

**Alcance.** Verificación local sobre exportaciones web de Expo con datos sintéticos y servicios de voz simulados. Las pruebas en dispositivos físicos y preproducción siguen pendientes en 1.14. La asignación posterior y la separación de sesiones se verificaron en [3.2](#participantes-32).

<a id="participantes-32"></a>
### Comprobaciones de 3.2 · Participantes

**Uso.** En [Resumen de conversación](interfaz/3.2-participantes.png) y en la pestaña Resumen del recuerdo, «Participantes» muestra el total, hasta tres nombres y cuántos quedan. Al abrirlo se puede buscar por nombre o apodo, añadir y quitar personas del árbol. La identificación de voces sigue siendo independiente. El selector aparece cuando hay fichas disponibles.

**Guardado.** Los cambios de una grabación local se guardan en el dispositivo incluso sin conexión. El envío espera a las ediciones pendientes y usa la última selección guardada. Durante la subida se bloquea temporalmente la edición. Los recuerdos del servidor utilizan la revisión de la conversación correspondiente y requieren conexión. La entrevista conserva su propia selección al cambiar de modalidad y el borrador recuperado usa sus propios participantes.

| Prueba | Resultado |
| --- | --- |
| [Grabación y edición](../scripts/check-mobile-web.mts) | Se grabó sin participantes y sin conexión, se simuló falta de espacio y se reintentó el guardado. Se añadió una persona sin subir el audio. Se comprobó la selección tras recargar y sincronizar, y se quitó desde la ficha. Solo aparece una tarjeta de envío al editar. |
| Separación entre recuerdos | Se añadió y retiró una persona en un recuerdo del servidor, comprobando la asociación en SQLite. Una segunda grabación con participante conservó su selección, Inicio quedó a cero y el primer recuerdo siguió vacío. |
| [Entrevista y voz](../scripts/check-live-web.mts) | Volver desde la preparación de la entrevista limpia la selección. En directo simulado, tras un fallo y reintento, la persona elegida aparece en el recuerdo y no en la siguiente sesión. También pasaron pausa, navegación y descarte con y sin consultas por voz. |
| Diseño de Grabar | Las capturas de Escuchar y Entrevistar a 390 × 844 con el piloto de voz coinciden byte a byte con las de 3.1. Se probaron los ocho tamaños con el piloto activado y desactivado. |
| Regresión | Pasaron `npm run typecheck`, `npm run lint`, `git diff --check` y las 312 pruebas de `npm run security:voice:mac`. |

Para repetir, ejecutar los [recorridos de 3.1](#inicio-31) con exportaciones nuevas. Se usaron Chromium y Chrome, SQLite local, cuentas de prueba y audio simulado. La comprobación física y en preproducción sigue pendiente en 1.14.

<a id="grabacion-33"></a>
### Comprobaciones de 3.3 · Controles durante la grabación

**Histórico.** Las capturas y las pruebas siguientes corresponden a la primera versión de 3.3. En [3.4](#calidad-34) se retiraron los botones «Consultar» y «Destacar» por preferencia del usuario. Los recorridos automatizados actuales verifican su ausencia.

**[Grabación en curso](interfaz/3.3-grabacion.png).** El estado, la duración y la onda preceden a los controles. Si el grabador no proporciona nivel, se indica en pantalla. «Minimizar» permite navegar con la barra de grabación activa. «Consultar» abre la pestaña Archivo IA para escribir una pregunta y volver desde la barra. Las opciones de voz siguen disponibles cuando se activaron al iniciar la sesión. El descarte se separa de «Terminar y guardar recuerdo» y pide confirmación sin cambiar la pausa.

**[Momentos destacados](interfaz/3.3-marcas.png).** «Destacar» toma la hora del audio, sin contar las pausas, y se desactiva al pausar. Se ven las tres marcas más recientes y se puede desplegar el resto. Cada botón permite deshacer la marca de esa hora. Se mantienen el límite de 100 marcas y la separación mínima de dos segundos. Una orden de voz retrasada no puede borrar una marca manual.

| Prueba | Resultado local |
| --- | --- |
| [Grabación sin conexión](../scripts/check-mobile-web.mts) | Se rechazó una pulsación duplicada, se crearon cuatro marcas y se eliminó una intermedia. Tras simular falta de espacio, reintentar y recargar, las tres horas guardadas coincidieron con las de la pantalla. |
| [Minimizar y volver](../scripts/check-live-web.mts) | Con y sin consultas por voz, se navegó por Familia, árbol a pantalla completa y Recuerdos, se pausó y reanudó desde la barra y se consultó el Archivo. La marca se conservó al volver. Se comprobó que cancelar el descarte conserva el estado y que confirmarlo no guarda audio ni crea un recuerdo. |
| Diseño y accesibilidad | Los cinco controles principales caben con letra normal a 320 × 640, 390 × 844 y 768 × 844. Con letra muy grande a 320 px se apilan y requieren desplazamiento. Se probó el descarte en modo oscuro y alto contraste. Las capturas de Inicio a 390 × 844 con el piloto coinciden byte a byte con las de 3.1. |
| Regresión | Pasaron TypeScript, lint, formato de los archivos comprobados y las 313 pruebas de `npm run security:voice:mac`, incluida la [eliminación selectiva con una orden de voz retrasada](../apps/server/test/recording-actions.test.ts). |

Minimizar se refiere a navegar dentro de la aplicación. La ejecución en segundo plano y los dispositivos físicos quedan fuera de esta comprobación.

<a id="calidad-34"></a>
### Comprobaciones de 3.4 · Calidad y recursos

**[Pantalla de 3.4](interfaz/3.4-grabacion.png).** Se retiraron «Consultar» y «Destacar» y la acción manual que añadía marcas. Se puede acceder al Archivo al minimizar. Las consultas y las marcas por voz siguen disponibles cuando se activa el asistente. Las capturas de Inicio en Escuchar y Entrevistar coinciden byte a byte con las de 3.1 a 390 × 844.

**Avisos.** El [monitor](../apps/mobile/src/lib/recording-quality.ts) reutiliza el reloj de la grabación. Muestra un solo mensaje en la pantalla o en la barra minimizada, sin sonidos, diálogos ni pausas automáticas. La falta de espacio tiene prioridad. Estos umbrales iniciales son orientativos y requieren calibración con dispositivos físicos.

| Aviso | Cuándo aparece y cómo se retira |
| --- | --- |
| [Silencio prolongado](interfaz/3.4-silencio.png) | Nivel inferior a −65 dB durante 15 segundos de audio. |
| [Volumen bajo](interfaz/3.4-volumen.png) | Nivel inferior a −45 dB durante 20 segundos. Los dos avisos de nivel se limpian tras 2 segundos de recuperación. Se esperan al menos 60 segundos entre avisos. Pausas, huecos de más de 2 segundos y muestras ausentes interrumpen el recuento. |
| [Espacio disponible](interfaz/3.4-espacio.png) | Se consulta al comenzar y cada 30 segundos de audio. Se avisa por debajo de 64 MiB y se retira al recuperar 96 MiB. Es una advertencia, no una garantía de guardado. |
| [Cambio de entrada](interfaz/3.4-entrada.png) | Se comprueba cada 3 segundos de audio. El mensaje dura 8 segundos y se limita a uno cada 30 segundos. No se fuerza el cambio de dispositivo. |

**Disponibilidad según la plataforma.** Se revisaron las implementaciones instaladas de Expo 57 y el [código de consulta de recursos](../apps/mobile/src/state/useRecordingQuality.ts). Los valores de nivel no son directamente equivalentes entre dispositivos.

| Plataforma | Micrófono y nivel | Espacio |
| --- | --- | --- |
| Web | Estado del grabador y nivel RMS. Expo identifica la pista si el navegador publica el identificador y puede usar una entrada de reserva. No todos los cambios físicos alteran ese identificador. | Cuota estimada del sitio menos uso, si el navegador ofrece ambos datos. |
| iOS | Estado, potencia media y entrada indicada por la sesión de audio. | Espacio disponible mediante `Paths.availableDiskSpace`. |
| Android | Estado y amplitud máxima. Se avisa de cambios en la lista de entradas disponibles. La consulta de entrada activa de Expo puede fijar una preferencia al fallar, por lo que se evita durante la grabación. | Espacio disponible mediante `Paths.availableDiskSpace`. |
| Asistente por voz | Se reutiliza la pista del [asistente](../apps/mobile/src/lib/listen-audio.ts). Si existe un analizador activo se usa su nivel. Los cambios de entrada se comunican mediante un contador sin transmitir el identificador. | La aplicación comprueba el espacio de la plataforma correspondiente. |

**Verificación local.** Pasaron las [siete pruebas del monitor](../apps/server/test/recording-quality.test.ts), las 320 pruebas totales de `npm run security:voice:mac`, TypeScript, lint y las exportaciones de Expo para web, iOS y Android. En Chromium se simuló la transición de micrófono integrado a Bluetooth, se minimizó y volvió, se comprobó el silencio y su recuperación, se simuló volumen bajo en otra toma y se probó poco espacio con letra muy grande en modo oscuro. Chrome comprobó la navegación, pausa, descarte y guardado con micrófono simulado.

Para repetir con el entorno aislado de [3.1](#inicio-31) y una exportación web nueva con piloto de voz, ejecutar desde la raíz.

```bash
node --import tsx --test apps/server/test/recording-quality.test.ts
CHECK_QUALITY=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

**Límite físico.** El inventario de macOS indicó entrada y salida Bluetooth predeterminadas y una entrada integrada. Se respetó la indicación de no abrir el micrófono real ni modificar las preferencias del sistema. Para [1.14](#publicacion-114) queda la [validación en móvil](VALIDACION.md) con auriculares físicos, conexión y desconexión durante una toma, retorno al micrófono integrado y comprobación de continuidad y nivel en el resultado guardado.

<a id="notas-35"></a>
### Comprobaciones de 3.5 · Notas con marca de tiempo

**[Durante la grabación](interfaz/3.5-notas.png).** En Escuchar se puede escribir una fecha, un nombre u otro texto sin detener el audio. El [editor](../apps/mobile/src/components/RecordingNotes.tsx) fija la hora al empezar a escribir con el reloj de la toma. El tiempo en pausa no cuenta. Se puede confirmar con «+» o Intro y quitar una nota concreta con «×», incluso si varias tienen la misma hora. Al terminar se guarda también el borrador con texto. Se admiten hasta 100 notas de 200 caracteres por grabación. Inicio conserva el diseño de 3.1.

**[Al guardar](interfaz/3.5-guardado.png) y [al abrir el recuerdo](interfaz/3.5-recuerdo.png).** Las notas tienen un apartado propio. En Resumen, al pulsar la hora se escucha ese momento si el audio está disponible y no hay otra grabación en curso. El texto se conserva aunque solo quede la transcripción. Las notas no se insertan en el testimonio ni se pasan a la extracción de hechos o de momentos destacados.

**Persistencia y compatibilidad.** Las notas se guardan en la ficha local. Cuando se envía la conversación, viajan en el campo opcional `recordingNotes` de los [metadatos de la grabación](../packages/shared/src/recording-marks.ts). Forman parte de la biblioteca y de la exportación. Las grabaciones sin notas mantienen el formato anterior. Actualizar el servidor antes que el cliente, ya que el validador anterior rechaza el campo adicional.

**Límite de recuperación.** Mientras el micrófono está activo las notas están en memoria. Una vez que el guardado deja una copia de audio recuperable y sus metadatos, se comprueban las notas al recuperar la operación. Cerrar la aplicación o recargar la pestaña antes de ese punto puede perder tanto el audio como las anotaciones. Descartar la toma elimina las notas de esa sesión.

| Prueba | Resultado local |
| --- | --- |
| [Grabación sin conexión](../scripts/check-mobile-web.mts) | Se escribió un nombre mientras avanzaba el audio, se quitó una nota y se dejó una fecha en borrador durante la pausa. Se minimizó y volvió, se simuló falta de espacio al guardar el índice y se recargó antes de recuperar. Las dos notas se conservaron. Se reprodujo el audio desde la primera y se comprobó su ausencia en Transcripción y en la toma siguiente. |
| [Asistente de voz](../scripts/check-live-web.mts) | Se terminó desde la barra minimizada con una nota sin confirmar. Tras un fallo simulado de almacenamiento y un reintento, se guardó una sola vez con su hora y sin crear marcas de voz. |
| [Validación](../apps/server/test/recording-notes.test.ts), [API](../apps/server/test/api.test.ts) y [procesamiento](../apps/server/test/recording-voice.test.ts) | Pasaron la validación de textos y tiempos, el envío repetido, la apertura, la exportación y la separación de las anotaciones respecto a los segmentos del testimonio. Se verificó la recuperación de la operación en la [bóveda de prueba](../apps/server/test/vault.test.ts). |
| Regresión | Pasaron las 323 pruebas de `npm run security:voice:mac`, TypeScript, lint y las exportaciones de Expo para web, iOS y Android. Las capturas de Inicio a 390 × 844 con piloto de voz coinciden con las de 3.1. |

Para repetir desde la raíz con el entorno aislado y la exportación de voz de [3.1](#inicio-31), usar los siguientes comandos. El recorrido móvil sin `CHECK_QUALITY` fuerza la recarga antes de recuperar el guardado. Se usaron datos sintéticos, Chromium y Chrome sin abrir el micrófono real. Las pruebas físicas siguen en 1.14.

```bash
node --import tsx --test apps/server/test/recording-notes.test.ts
MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

<a id="resumen-36"></a>
### Comprobaciones de 3.6 · Resumen tras guardar

**[Guardado local](interfaz/3.6-local.png).** Al abrir la pantalla se comprueba que la copia local existe y tiene contenido. Si no puede verificarse, se evita confirmar el guardado y se ocultan la reproducción y el envío. El lápiz permite editar el título. Debajo aparecen la duración, los participantes y la opción de escuchar el audio. El [reproductor](../apps/mobile/src/components/AudioPlayer.tsx) se carga al solicitarlo y ofrece reintentar si no consigue abrir la fuente.

| Estado | Qué ve la persona |
| --- | --- |
| Copia local verificada | Puede salir y volver desde Recuerdos. Se indica que la única copia está en el dispositivo y se conserva la opción de envío manual. |
| Subida en curso | Se recomienda esperar antes de cerrar la aplicación. La indicación depende del identificador de esa grabación. |
| Recibido por el servidor | Puede salir y consultar el progreso en Recuerdos. La pantalla reutiliza el seguimiento de 2.3 para mostrar cola, transcripción y organización. Informa de los bloqueos que comunica el servidor. |
| [Análisis terminado](interfaz/3.6-resumen.png) | El panel de progreso da paso al resumen, los recuentos y las personas mencionadas. Si solo se conserva texto, la pantalla lo indica y omite los controles de audio. |
| [Análisis fallido](interfaz/3.6-fallo.png) | El diagnóstico del análisis aparece separado de la confirmación de guardado. Se permite reintentar cuando el servidor lo admite. |

**[Resultados y preguntas](interfaz/3.6-resultados.png).** Se muestran hasta seis personas mencionadas, tres momentos destacados, tres acontecimientos, tres dudas y dos preguntas. Se indica la certeza de cada acontecimiento. Las sugerencias se calculan con los datos del propio recuerdo sin una llamada adicional a la IA. Las notas escritas permanecen en su apartado. Desde un momento o una nota se puede reproducir el audio a partir de su hora si está disponible.

**Acciones.** «Ver recuerdo» abre la ficha completa. «Grabar otra conversación» vuelve a Inicio para elegir el modo y los participantes antes de encender el micrófono. Se mantienen los permisos de las grabaciones vinculadas a una persona. Las capturas de Inicio a 390 × 844 con el piloto de voz coinciden con las de 3.1.

**Pruebas locales.** En Chromium se recuperó una grabación pendiente, se editó el título y se verificó tras recargar. Se probaron reproducción local, notas, participantes y ambas acciones. Se simularon en SQLite las transiciones de estado y se comprobó su actualización sin recargar, la reproducción desde un momento, el caso de solo texto, el fallo con reintento disponible y la ficha inexistente. También se revisó el [modo oscuro a 320 × 640 con letra muy grande](interfaz/3.6-accesibilidad.png). En Chrome se probó el guardado de una entrevista simulada. Pasaron TypeScript, lint, las exportaciones web, iOS y Android de Expo y las 327 pruebas de `npm run security:voice:mac`. Las exportaciones móviles no sustituyen la comprobación física de 1.14.

Para repetir con el entorno de [3.1](#inicio-31), usar una exportación web nueva y el micrófono simulado. El recorrido respeta el límite de solicitudes de la API local.

```bash
node --import tsx --test apps/server/test/saved-memory.test.ts apps/server/test/memory-status.test.ts
CHECK_SAVED=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
node --import tsx scripts/check-live-web.mts "$salida/voz"
```

<a id="organizacion-37"></a>
### Comprobaciones de 3.7 · Organización de recuerdos

En **Recuerdos → Ordenar y filtrar** se pueden combinar las opciones. «Ver resultados» cierra el panel y deja visibles los criterios activos. [Panel de opciones](interfaz/3.7-opciones.png) · [Resultado con destacado desplegado](interfaz/3.7-resultados.png).

| Opción | Criterio aplicado |
| --- | --- |
| Grabación | Primero las grabaciones más recientes. La agrupación por periodo usa mes y año. |
| Fecha histórica | Se toma la primera fecha con evidencia de la cronología de cada conversación. El orden va de más antigua a más reciente y la agrupación usa décadas. Se avisa si es aproximada, inferida, pendiente o contradictoria. Los recuerdos sin fecha histórica quedan al final, sin asignarles el año de grabación. |
| Persona y entrevistado | Se usan los participantes registrados. El modelo no separa entrevistador de entrevistado. Las personas solo mencionadas quedan fuera. Una conversación con varias personas se muestra bajo cada una y cuenta una vez. Hay búsqueda por nombre o alias cuando se superan ocho participantes. |
| Favoritos | La estrella guarda la selección por cuenta en este dispositivo. Se utiliza el almacenamiento privado de la aplicación y se limpia al borrar la copia de la cuenta. No se sincroniza entre dispositivos. |
| Destacados | Se pueden filtrar los recuerdos con momentos y desplegar sus títulos y tiempos en la tarjeta. Si faltan los destacados automáticos se usan las marcas de la grabación. |
| Búsqueda y 1.1 | Los recuentos de estado corresponden a la biblioteca completa. Los filtros se combinan sin perder la consulta. «Quitar filtro» recupera las coincidencias. El fragmento visible conserva los acentos, admite frases entre segmentos y muestra el alias coincidente. |

**Verificación local.** Pasaron 332 pruebas de regresión, incluidos los cruces de estados, el aislamiento de favoritos, la limpieza por cuenta y las fechas con y sin evidencia. En Chromium se añadió un favorito, se recargó la página, se buscó «jaen» y se combinaron persona, década, favoritos, destacados y estados. Se comprobó el resultado vacío, la recuperación de la consulta y el ancho de 320 px. La captura de Grabar a 390 × 844 coincide con la de 3.6. TypeScript, lint, formato y exportaciones web, iOS y Android correctos. Las pruebas usaron datos sintéticos y micrófono simulado. Las exportaciones nativas no sustituyen las pruebas físicas de 1.14.

**Listas grandes.** El recorrido verificó en orden 500 recuerdos, 1.000 personas y 100 documentos. Al volver del detalle se conservó la consulta y la posición varió 0 px. Dos intentos iniciales saltaron documentos en Archivo IA. Se ajustó el [recorrido automático](../scripts/benchmark/journeys.mts) para esperar a que la lista mostrara el siguiente lote y contar solo los botones que abren recuerdos, excluyendo las estrellas. Se mantuvieron las comprobaciones de cantidad y orden.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
node --import tsx --test apps/server/test/{memory-search,memory-filters,local-cleanup,vault}.test.ts
CHECK_ORGANIZATION=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
npm run benchmark -- --web "$salida/voz" --journey lists --out "$salida/listas-37.json"
```

<a id="acciones-38"></a>
### Comprobaciones de 3.8 · Acciones múltiples

En **Recuerdos → Seleccionar**, elegir recuerdos uno a uno o marcar todos los resultados actuales. **Revisar** muestra la cantidad seleccionada y permite cambiar la selección antes de actuar. [Selección](interfaz/3.8-seleccion.png) · [Acciones](interfaz/3.8-acciones.png) · [Resultado parcial](interfaz/3.8-resultado.png).

| Operación | Comportamiento |
| --- | --- |
| Seleccionar | La lista conserva el orden de los resultados al abrirla y agrupa las repeticiones por identificador. Un recuerdo con varios participantes solo cuenta una vez. Cancelar devuelve a la búsqueda y los filtros anteriores. |
| Añadir o quitar favoritos | Los cambios se guardan en una única escritura privada por cuenta y dispositivo. Si un recuerdo ya tenía el estado deseado, se indica sin volver a escribirlo. Si falla el almacenamiento se conserva el estado anterior. |
| Preparar copia | El ZIP exige una contraseña de al menos 16 caracteres y su confirmación. Incluye títulos, fechas, audios y transcripciones disponibles. Las cuentas conectadas consultan el inventario del servidor para comprobar los permisos. Solo se descargan los audios seleccionados y permitidos. Los audios locales no se envían. |
| Alcance | Se excluyen notas, datos de cuenta, personas vinculadas, documentos, originales separados de entrevistas y rutas locales. La copia completa sigue disponible en Ajustes. Se mantiene el límite de 4 GB. |
| Fallo parcial | Se omiten los recuerdos inaccesibles o excluidos durante la preparación. Cada fila explica su resultado. «Revisar pendientes» conserva solo las incidencias. Si falla la lectura durante la creación del ZIP o cambia el inventario, se cancela el archivo entero para evitar entregar una copia dañada. |
| Cancelación | Cancelar la preparación impide iniciar la descarga y mantiene la selección. Cuando se abre el diálogo del sistema o se solicita la descarga, hay que comprobar el destino. Origins no puede confirmar que el archivo se haya guardado. |

**Pruebas locales.** Pasaron 338 pruebas, incluidas seis de [acciones múltiples](../apps/server/test/memory-batch.test.ts). En Chromium se comprobó la selección filtrada, el cambio de favoritos tras recargar, la cancelación sin descarga y la apertura del ZIP cifrado. De tres recuerdos seleccionados, entraron uno local y uno del servidor. El tercero quedó excluido por sus permisos. Se verificaron los bytes del audio remoto, el tamaño del audio local, la reproducción del original y la conservación de sus notas. Se simuló falta de espacio al quitar tres favoritos. Se conservaron los tres y el reintento tuvo éxito. También se comprobó la copia completa con tres WAV idénticos a los originales.

El recorrido de listas verificó 500 recuerdos y 1.000 personas. En el primer intento la prueba de Archivo IA detectó 87 de los 100 documentos. Al repetirla sin modificar el código ni los criterios, recorrió los 100 en orden. Queda registrada la intermitencia de esta prueba.

TypeScript, lint, formato y exportaciones web, iOS y Android correctos. La pantalla Grabar a 390 × 844 coincide con la de 3.7. Se usaron datos sintéticos, Chromium y micrófono simulado. Las pruebas físicas siguen pendientes en 1.14.

Para repetir con una exportación web nueva y el entorno de [3.1](#inicio-31), ejecutar desde la raíz.

```bash
node --import tsx --test apps/server/test/memory-batch.test.ts
CHECK_BATCH=1 CHECK_ORGANIZATION=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
node --import tsx scripts/check-shared-browser.mts "$salida/voz" --pending
npm run benchmark -- --web "$salida/voz" --journey lists --out "$salida/listas-38.json"
```

<a id="detalle-39"></a>
### Comprobaciones de 3.9 · Detalle del recuerdo

El [selector de secciones](../apps/mobile/src/components/MemorySections.tsx) y el [reproductor](../apps/mobile/src/components/AudioPlayer.tsx) permanecen visibles mientras se desplaza el contenido. Al cambiar de sección se conserva la posición y el estado de reproducción o pausa dentro de la ficha abierta. La reanudación tras salir de la ficha y el resaltado se completaron en [3.10](#reproduccion-310).

| Sección y captura | Qué se puede hacer |
| --- | --- |
| [Resumen](interfaz/3.9-resumen.png) | Revisar el estado del recuerdo, las notas y los momentos destacados. Abrir las opciones de corrección, historial y permisos. |
| [Texto](interfaz/3.9-fuente.png) | Abrir una cita directamente, escucharla, corregirla o pasar a la transcripción completa. |
| [Personas](interfaz/3.9-personas.png) | Distinguir participantes de personas mencionadas, abrir sus fichas e identificar voces. |
| [Datos](interfaz/3.9-datos.png) | Contrastar los datos interpretados con sus fuentes y abrir el fragmento original. |
| [Más (…)](interfaz/3.9-opciones.png) | Acceder a las correcciones, el historial de la biblioteca familiar, los permisos y la gestión del recuerdo. |

**Pruebas en Chromium con datos sintéticos**

- Abrir una cita desde Archivo IA, pausar, volver al inicio y avanzar 15 segundos. Recorrer las cuatro secciones y Más sin perder ese punto. Reanudar y comprobar que el tiempo sigue avanzando al cambiar de sección.
- Abrir un dato, volver a su fuente y tocar el fragmento de 00:43. Comprobar el salto y el retroceso de 15 segundos. Abrir correcciones, historial y permisos y cancelar la eliminación sin escrituras inesperadas.
- Verificar la lectura sin audio y el [modo oscuro con contraste alto y texto al 130 %](interfaz/3.9-accesibilidad.png) a 320 × 640. Comprobar que el reproductor queda dentro de la pantalla y que la página no desborda horizontalmente.
- Con micrófono simulado, navegar durante una grabación y reproducir un destacado al terminar. La captura de Grabar a 390 × 844 coincide con la de 3.8.

Pasaron las 338 pruebas de regresión, TypeScript, lint, formato y las exportaciones web, iOS y Android. Las pruebas en dispositivos físicos siguen pendientes en 1.14.

Para repetir los recorridos con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
CHECK_DETAIL=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
npm run security:voice:mac
```

<a id="reproduccion-310"></a>
### Comprobaciones de 3.10 · Reproducción sincronizada

- **[Transcripción sincronizada](interfaz/3.10-texto.png).** Al tocar un fragmento, la escucha salta a su inicio. La selección sigue las [marcas temporales](../apps/mobile/src/lib/playback.ts) de cada fragmento, se mantiene en pausa y desaparece en los silencios. Si el texto se corrigió, se conserva la versión inicial debajo. La precisión depende de las marcas disponibles en la transcripción.
- **[Reanudación local](../apps/mobile/src/state/usePlaybackProgress.ts).** El dispositivo guarda el segundo de escucha por cuenta, recuerdo y pista al pausar, salir o pasar a segundo plano, con puntos de control cada cinco segundos de avance. La ficha se vuelve a abrir en pausa. Una cita o un destacado elegido por el usuario tiene prioridad. Al terminar el audio, la siguiente escucha comienza desde el principio. La posición no se sincroniza entre dispositivos y se elimina al borrar la copia de la cuenta.
- **[Entrevistas por turnos](interfaz/3.10-turnos.png).** La grabación completa y cada respuesta tienen posiciones independientes. Al reproducir una se pausa la anterior. El [servidor](../apps/server/src/routes/conversations.ts) ahora admite peticiones parciales de audio también para las respuestas originales, con las mismas comprobaciones de acceso y conservación del audio.

**Verificación local**

1. En Chromium, abrir una cita de Archivo IA, reproducir y pausar. Tocar el texto corregido en 00:43, volver a abrir la ficha y verificar el mismo segundo en pausa. Continuar hasta el cambio automático de fragmento en 00:45 y retroceder hasta el silencio.
2. Mantener la entrevista en 00:30, avanzar la primera respuesta a 00:15, abrir la segunda en 00:00 y volver a la primera. Comprobar que la posición de la entrevista sigue intacta. Repetir la lectura sin audio y comprobar el acceso a un destacado.
3. Probar límites, solapes, tiempos inválidos, aislamiento de cuentas y limpieza de la copia local. Verificar los rangos de bytes válidos y fuera de límites en ambas pistas con respuestas HTTP 206 y 416.
4. Pasaron 341 pruebas, TypeScript, lint, formato de los cambios y las exportaciones web, iOS y Android. La captura de Grabar a 390 × 844 coincide con 3.9. Se usaron datos sintéticos y micrófono simulado. Las pruebas físicas siguen en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz. El recorrido móvil espera a que se renueve la cuota local entre escenarios cuando es necesario.

```bash
npm run security:voice:mac
CHECK_DETAIL=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

<a id="lectura-311"></a>
### Comprobaciones de 3.11 · Lectura limpia

**[Leer historia](interfaz/3.11-lectura.png)** aparece en Resumen cuando hay texto o resumen disponible. La vista presenta la fecha, el título, el resumen y los párrafos de la transcripción actual sin controles de edición, permisos ni reproductor. Tocar un párrafo abre su fragmento original. Volver permite seguir leyendo.

**Fotografías relacionadas.** Se usa el [vínculo explícito por perfil multimedia](../packages/shared/src/media.ts). Tanto el recuerdo como la foto deben estar listos, tener uso multimedia autorizado y compartir al menos una persona vinculada. La foto se identifica como relacionada, sin atribuirla al suceso narrado. Se solicita una miniatura cada vez. Si el servidor detecta una revisión antigua o una autorización retirada, la foto no se muestra.

**[Vista previa para compartir](interfaz/3.11-vista-previa.png).** Solo está disponible con autorización de uso multimedia del recuerdo. Se revisa una copia en texto plano con título, resumen y transcripción actual. Quedan fuera las fotos, el audio, las notas privadas y las versiones anteriores. Al confirmar, el [servidor](../apps/server/src/media.ts) comprueba familia y permiso. La aplicación compara el contenido y la revisión con la vista previa. Si algo cambia o falla la conexión, no genera la copia. En web se descarga un TXT y en iOS y Android se abre el menú del sistema para elegir destino.

**Verificación local**

- En Chromium, abrir la lectura en modo de solo archivo, comprobar la ausencia de ajustes y de opciones de compartir, abrir la fuente de un párrafo corregido y volver a la historia y a la ficha.
- Con una foto de prueba autorizada, revisar la copia, cancelar y comprobar que no hay descarga. Confirmar una vez y comparar el TXT completo con el texto esperado. Modificar el resumen y después retirar la autorización con la vista previa abierta. Ninguno de los dos intentos genera otra copia.
- Probar fotos sin vínculo, excluidas, de archivo, con revisión antigua, con procesamiento fallido y documentos que no son imágenes. Comprobar el aislamiento entre familias y el acceso de un miembro de la familia.
- Pasaron las 341 pruebas, TypeScript, lint, formato y las exportaciones web, iOS y Android. La captura de Grabar a 390 × 844 coincide con 3.10. Se usaron datos sintéticos y micrófono simulado. La comprobación del menú de compartir en dispositivos físicos queda en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_DETAIL=1 CHECK_READING=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
```

<a id="confirmacion-312"></a>
### Comprobaciones de 3.12 · Confirmación directa

En Recuerdos, pulsar «Revisar datos pendientes» para abrir la [pantalla de revisión](interfaz/3.12-revision.png). Se muestran la afirmación y las citas disponibles.

| Opción | Resultado |
| --- | --- |
| Sí, es correcto | Para un dato simple se usa la [misma acción que en la ficha](../apps/mobile/src/lib/confirm-claim.ts). Una sola petición PATCH confirma la versión leída sin consultar a la IA. Si hay un vínculo, un bloqueo o una contradicción, se pide revisar la afirmación antes de confirmarla sin modificar el árbol. |
| Corregir | Permite escribir o grabar una aclaración. Se muestra el texto antes de enviarlo y la propuesta antes de guardarla. |
| No estoy seguro | El dato queda pendiente. Se puede aclarar, regresar a las opciones o aplazarlo sin alterar su grado de certeza. |
| Revisar más tarde | Pasa al siguiente dato. Desde [3.14](#aplazamiento-314) queda aplazado hasta que se recupere manualmente. |

**[Cambios de parentesco](interfaz/3.12-parentesco.png).** La propuesta identifica a las personas y compara el vínculo actual con el propuesto. «Seguir aclarando» no guarda cambios. «Confirmar dato y cambiar parentesco» aplica la modificación. El [servidor](../apps/server/src/routes/reviews.ts) comprueba el vínculo revisado y conserva las validaciones del árbol. Las versiones anteriores de la aplicación que no envían los datos del parentesco revisado recibirán un aviso al intentar cambiarlo.

**Verificación local**

- En Chromium, expresar una duda, escribir sin enviar, aplazar, recuperar el dato y volver a abrir la revisión. Confirmar con la IA desactivada y comprobar una sola escritura, sin pasar por interpretación ni transcripción.
- Simular la grabación, la transcripción y la propuesta de corrección. Editar el texto, comprobar que el vínculo sigue intacto al seguir aclarando y confirmar después el cambio de tía a hermana en la base de pruebas.
- En las [pruebas del servidor](../apps/server/test/consent.test.ts), vigilar las peticiones externas y rechazar la confirmación de otra familia, la confirmación duplicada y las versiones desactualizadas de texto, cita o certeza. Rechazar también el cambio sin revisión, con el parentesco anterior incorrecto o con las personas invertidas.
- Pasaron 342 pruebas, TypeScript, lint, formato de los archivos revisados y las exportaciones web, iOS y Android. Grabar a 390 × 844 coincide con 3.11. Se usaron datos sintéticos y micrófono simulado. Las pruebas físicas siguen en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_REVIEW=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
```

<a id="testimonio-313"></a>
### Comprobaciones de 3.13 · Acceso al testimonio

- **[Revisión de un recuerdo](interfaz/3.13-testimonio.png).** La afirmación se identifica como interpretación. Junto a ella aparecen el recuerdo, el momento, la voz disponible y las citas verificadas. «Escuchar en» inicia la reproducción desde la marca del fragmento sin salir de la revisión. «Ver fragmento original» abre la transcripción del recuerdo. Se puede volver sin confirmar ni aplazar el dato.
- **[Fuente documental](interfaz/3.13-documento.png).** El dato indica el documento de origen y su estado de confirmación. Se puede abrir el archivo privado junto a la afirmación. Si hay pasajes localizados se conserva la página y la zona, con enlace a la página para PDF compatibles.
- **[Contraste de citas](../apps/mobile/src/lib/review-quotes.ts).** La versión original se busca en el texto conservado y la corrección en el actual. Una interpretación, aunque esté confirmada por la familia, no sustituye a una cita ausente. Si solo se puede verificar una versión, se muestra esa y se avisa. Las citas de archivos migrados conservan su etiqueta. Se aplica el mismo criterio en los recuerdos, los documentos y las fuentes de las fichas personales.
- **Casos incompletos.** Si falta el audio, se mantiene el acceso al texto. Si falta el fragmento o la cita no aparece en la fuente, se explica junto al dato. La comprobación literal se hace sobre la transcripción o el texto extraído. La fidelidad al audio o a la imagen original requiere revisar esa fuente.

**Verificación local**

1. En Chromium, contrastar una interpretación corregida con sus dos citas, escuchar desde 00:02, pausar, abrir el fragmento y volver al dato. Retirar el audio y comprobar que sigue disponible la transcripción.
2. Verificar que una interpretación sin respaldo no se entrecomilla. Abrir la cita documental y el archivo privado de prueba, comparar su contenido y comprobar el aviso de una cita inexistente. Estas consultas no escriben datos en el servidor.
3. Repetir la confirmación directa, las dudas, el aplazamiento y la modificación de un parentesco con voz e IA simuladas. Las [pruebas de citas](../apps/server/test/review-quotes.test.ts) cubren también fragmentos ausentes, textos vacíos, versiones cruzadas, respaldo parcial y archivos migrados.
4. Pasaron 345 pruebas, TypeScript, lint, formato y exportaciones web, iOS y Android. La captura de Grabar a 390 × 844 coincide con 3.12. Se usaron datos sintéticos y micrófono simulado. Las pruebas en dispositivos físicos siguen pendientes en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_REVIEW=1 CHECK_TESTIMONY=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
```

<a id="aplazamiento-314"></a>
### Comprobaciones de 3.14 · Aplazamiento persistente

**Criterio elegido.** Recuperación manual, sin fecha de caducidad. «Revisar más tarde» retira el dato de la revisión activa sin confirmar la afirmación ni modificar su grado de certeza. Si falla el guardado, se muestra un error y el dato sigue disponible para reintentar.

- **[Recuerdos](interfaz/3.14-recuentos.png)** muestra por separado los pendientes y los aplazados. Al terminar la revisión se puede consultar la lista de aplazados aunque ya no queden datos activos.
- **[Datos aplazados](interfaz/3.14-aplazados.png)** identifica el recuerdo y la afirmación. «Revisar ahora» recupera el dato elegido y lo abre primero. Si hay varios, «Recuperar todos» los devuelve a la revisión. La [cola](../apps/mobile/src/lib/review-queue.ts) omite los datos confirmados o eliminados, incluso si otra persona de la familia hizo el cambio.
- **[Persistencia](../apps/mobile/src/state/useReviewDeferrals.ts).** Se guardan únicamente los identificadores por cuenta en este dispositivo. Se mantienen al cerrar sesión y volver a entrar. En iOS y Android se usa la bóveda privada existente. En web se usa el almacenamiento local del navegador. Borrar la copia local o eliminar la cuenta retira sus aplazamientos. No se sincronizan entre dispositivos.

**Verificación local**

1. En Chromium, simular falta de espacio, comprobar que el dato sigue visible, reintentar y recargar. Recuperar un dato y verificar que vuelve a la revisión tras otra recarga. Comprobar que solo la confirmación posterior escribe en el servidor.
2. Aplazar dos datos y cambiar de cuenta en el mismo navegador. La segunda cuenta de la misma familia ve ambos pendientes. Al regresar a la primera, ambos siguen aplazados. Recuperarlos juntos, recargar y verificar que los dos siguen sin confirmar en el servidor.
3. Probar [duplicados, datos dañados y exclusión de confirmados o eliminados](../apps/server/test/review-queue.test.ts), [aislamiento de la bóveda](../apps/server/test/vault.test.ts) y [limpieza por cuenta](../apps/server/test/local-cleanup.test.ts).
4. Pasaron 348 pruebas, TypeScript, lint, formato de los archivos revisados y exportaciones web, iOS y Android. Grabar a 390 × 844 coincide con 3.13. Se usaron datos sintéticos, Chromium y micrófono simulado. Las pruebas en dispositivos físicos siguen pendientes en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_REVIEW=1 CHECK_DEFERRALS=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
```

<a id="familia-315"></a>
### Comprobaciones de 3.15 · Explorar y editar

- En [Familia](interfaz/3.15-familia.png), «Buscar» permite abrir una ficha, centrar el mapa o cambiar la perspectiva. «Volver a mí» restablece la referencia después de centrar o cambiar de perspectiva. Si aún no hay referencia, se ofrece «Vista inicial».
- «Escuchar historias» busca por título, resumen, transcripción o participante. Permite escuchar un recuerdo, abrirlo o elegir otro sin perder la búsqueda. Se omiten los recuerdos sin audio disponible. Durante una grabación se bloquean la escucha y la edición por voz.
- El [menú Editar](interfaz/3.15-edicion.png) reúne el alta de familiares, los datos personales, las coincidencias, la edición por voz y las propuestas de parentesco. [Los accesos](../apps/mobile/src/components/FamilyActions.tsx) reutilizan las fichas y los formularios existentes. «Fusionar fichas» solo ofrece coincidencias pendientes y conserva la confirmación explícita. Los avisos y el reintento de sincronización permanecen fuera del menú.

**Verificación local**

1. En Chromium, buscar a Rosa, cambiar de perspectiva y volver a la referencia. Repetir al centrar el mapa. Abrir la ficha desde los resultados. Buscar «jaen» en una transcripción con «Jaén», reproducir, pausar y volver a la búsqueda.
2. Abrir el alta, los datos personales y la revisión de propuestas. Comprobar la lista vacía de coincidencias y salir de una coincidencia simulada conservando ambas fichas. Simular un error 503, cerrar el aviso y reintentar la sincronización con el menú abierto. Verificar que la exploración no escribe cambios en el servidor.
3. Probar los bloqueos durante una grabación simulada con y sin consultas por voz. La captura de Grabar a 390 × 844 coincide byte a byte con la de 3.14.
4. Pasaron 348 pruebas, TypeScript, lint, comprobación de formato de los archivos seleccionados y exportaciones web, iOS y Android. Se usaron datos sintéticos y micrófono simulado. Las pruebas en dispositivos físicos siguen pendientes en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_FAMILY=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

<a id="vistas-316"></a>
### Comprobaciones de 3.16 · Vistas del árbol

- En **Familia → Herramientas → [Vistas del árbol](interfaz/3.16-vistas.png)** se puede elegir el árbol completo, los ascendientes, los descendientes o la familia cercana. El punto de partida es la ficha centrada, la perspectiva elegida o la referencia. Si faltan las tres, se utiliza la primera ficha. La familia cercana incluye progenitores, hermanos, parejas actuales e hijos.
- **Generaciones y ramas.** «Limitar» empieza con una generación y permite aumentar o reducir el alcance. «Plegar rama» conserva la ficha elegida y oculta la continuación de esa rama. Una ficha compartida sigue visible si otra rama abierta llega a ella en el mismo número de pasos. Antes de aplicar se muestra el recuento. Se puede desplegar cada rama o restablecer la vista completa.
- **[Recorrido entre dos personas](interfaz/3.16-recorrido.png).** En «Ver recorrido entre personas», elegir el destino y pulsar «Mostrar solo este recorrido». El mapa presenta la secuencia de fichas y la clase de cada vínculo en el orden calculado por [familyRoute](../apps/mobile/src/lib/family-route.ts). El panel original conserva las citas y los avisos sobre la evidencia.
- Los [filtros](../apps/mobile/src/lib/tree-views.ts) son temporales y se comparten con la pantalla completa. Cambiar el centro o la perspectiva restablece la vista. Las fichas ocultas siguen disponibles en el buscador y los avisos de revisión se calculan sobre el árbol completo.

**Verificación local**

1. En Chromium con cuatro generaciones sintéticas, plegar la rama de Rosa, comprobar en pantalla completa que Clara queda oculta y desplegarla. Probar las tres vistas parciales y variar el límite entre una y dos generaciones.
2. Aislar el recorrido Eva → Rosa → Clara y comprobar que Leo queda fuera. Buscar a Leo, centrarlo y volver a la referencia. Comparar las fichas, las relaciones manuales y documentales y la referencia antes y después. Los registros coincidieron y no hubo solicitudes de escritura.
3. Las [pruebas de vistas](../apps/server/test/tree-views.test.ts) cubren límites, hermanos por progenitor común, ramas compartidas, familias desconectadas y restauración sin mutaciones. Pasaron 352 pruebas, TypeScript, lint, formato de los archivos nuevos y del recorrido web, y las exportaciones web, iOS y Android.
4. Se comprobó la navegación con grabación simulada. La captura de Grabar a 390 × 844 coincide byte a byte con la de 3.15. Las pruebas en dispositivos físicos siguen pendientes en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_VIEWS=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

<a id="homonimos-317"></a>
### Comprobaciones de 3.17 · Homónimos

- El [explorador](interfaz/3.17-explorador.png) y la [edición por voz](interfaz/3.17-voz.png) comparten el selector de fichas. El [índice de la biblioteca](../apps/mobile/src/lib/library-index.ts) detecta nombres repetidos en toda la familia, aunque cambien las tildes, las mayúsculas o los espacios. Al filtrar por alias, año o lugar se conserva la etiqueta completa.
- Las [etiquetas](../apps/mobile/src/lib/person-labels.ts) combinan el parentesco respecto a la ficha de referencia, el año de nacimiento, los alias y el lugar de nacimiento disponibles. Para el año se prioriza la fecha válida de la ficha. De las conversaciones y documentos procesados solo se toman nacimientos confirmados de una sola persona. Se omite cada dato que tenga valores incompatibles entre esos nacimientos.
- Solo las fichas que siguen empatadas muestran un sufijo del identificador. Se amplía si coinciden los últimos seis caracteres. La selección usa el ID original. Los nombres guardados y los datos enviados al dictado permanecen intactos.

**Verificación local**

1. En Chromium, buscar a dos personas llamadas Ana Ruiz. Una tiene parentesco, año y lugar de nacimiento. La otra tiene alias y lugar, sin año. Buscar «Linares» y comprobar el ID de la ficha abierta. Buscar «1932» en el recorrido y verificar el destino.
2. En «Editar con voz», cambiar de hablante y seleccionar cada ficha por separado. Comprobar que la etiqueta elegida permanece visible y que la navegación no genera escrituras.
3. Las [cuatro pruebas específicas](../apps/server/test/person-labels.test.ts) cubren fechas parciales, prioridad del cumpleaños, datos contradictorios, sucesos compartidos, alias reordenados y sufijos coincidentes. Pasaron 356 pruebas, TypeScript, lint, formato de los archivos seleccionados y exportaciones web, iOS y Android.
4. Se utilizaron datos sintéticos y micrófono simulado. La captura de Grabar a 390 × 844 coincide byte a byte con la de 3.16. Las pruebas en dispositivos físicos siguen pendientes en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_NAMES=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

<a id="ficha-318"></a>
### Comprobaciones de 3.18 · Ficha personal

- La [cabecera](interfaz/3.18-ficha.png) reúne nombre, alias, parentesco respecto a la referencia, fechas y voz. La miniatura usa una fotografía autorizada y vinculada únicamente a esa ficha. Si falta o no se carga, aparecen las iniciales. «Escuchar su voz» inicia el recuerdo en el primer fragmento asignado a la persona de una grabación autorizada y disponible. Se respetan las correcciones de hablante y se oculta la acción durante una grabación.
- Las [fechas](../apps/mobile/src/lib/person-profile.ts) de nacimiento y fallecimiento enlazan al fragmento o la cita documental de la cronología. Las discrepancias se marcan «Por revisar» y abren la cronología para comparar versiones. Un cumpleaños introducido a mano sin fuente se muestra como texto.
- Historias, cronología y archivos aparecen cuando hay contenido. Los acontecimientos vinculados que quedan fuera de la cronología se conservan en una sección aparte. La [ficha parcial](interfaz/3.18-parcial.png) mantiene las opciones de aportación y edición. Las dudas sobre apellidos o coincidencias solo aparecen si están pendientes.
- En [Familia cercana](interfaz/3.18-vinculos.png) se puede abrir la ficha del familiar y consultar las citas localizables del vínculo. La ficha y el explorador comparten la [comprobación de las citas](../apps/mobile/src/lib/family-route.ts). Los vínculos deducidos se indican como tales y las fuentes excluidas del perfil no se ofrecen.

**Verificación local**

1. En Chromium a 390 × 844, comprobar la miniatura sintética de color liso y el parentesco. Reproducir y pausar la voz. Abrir la fecha de nacimiento y verificar el identificador del fragmento original. Consultar historias y archivos y abrir la cronología.
2. Abrir el parentesco y comprobar el identificador de la cita documental. Pasar a la ficha de Rosa a 320 × 640 y verificar que no hay desbordamiento horizontal ni acciones de voz o cronología vacías. La consulta no generó escrituras en el servidor.
3. Las [pruebas específicas](../apps/server/test/person-profile.test.ts) cubren permisos, fotos de grupo, correcciones de voz, discrepancias entre fechas, hechos colectivos y coincidencias de identificadores entre documentos y audios. Pasaron 360 pruebas, TypeScript, lint, formato y exportaciones web, iOS y Android.
4. Se utilizaron datos sintéticos y micrófono simulado. La captura de Grabar a 390 × 844 coincide byte a byte con la de 3.17. Las pruebas en dispositivos físicos siguen pendientes en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_PROFILE=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

<a id="archivo-319"></a>
### Comprobaciones de 3.19 · Archivo comprensible

- **[Preguntar](interfaz/3.19-preguntar.png)** distingue respuestas de conversaciones, documentos y consultas al árbol. Las [citas](../apps/mobile/src/components/ArchiveAnswer.tsx) abren el fragmento del recuerdo o la cita del documento. Los avisos explican cuándo hay una deducción, una hipótesis, un dato aproximado o [pendiente de revisión](interfaz/3.19-pendiente.png), una corrección o una contradicción.
- **[Consultar el árbol](interfaz/3.19-arbol.png)** admite «¿Qué familiares tiene Eva Pérez en el árbol?» con nombre completo o alias. Si hay homónimos se pide elegir la ficha. Las [respuestas](../apps/mobile/src/lib/archive-responses.ts) distinguen vínculos registrados y deducciones. «Ver vínculos y fuentes» abre la familia cercana de la persona. Las preguntas habituales y las limitadas a un recuerdo conservan la búsqueda de citas.
- **[Explorar](interfaz/3.19-explorar.png)** busca personas por nombre o alias sin distinguir mayúsculas ni tildes. Desde [5.5](#busqueda-55) también busca por parentesco y en las demás fuentes. Al borrar la consulta vuelve la lista de documentos. Se mantienen los nombres diferenciados de 3.17.
- **[Aportar](interfaz/3.19-aportar.png)** permite elegir una de las seis categorías y abre el formulario con esa opción seleccionada. Cambiar de sección conserva la pregunta y la búsqueda. La previsualización y el tratamiento de duplicados quedan en 3.20.

**Verificación local**

1. En Chromium, consultar una familia con una relación documentada y otra deducida. Abrir la ficha, seguir una cita documental y reproducir un fragmento de conversación. Comprobar el aviso de revisión a 320 × 640 y la ausencia de escrituras durante estas consultas.
2. Buscar «madre», «eva perez» y «evita». Verificar el estado vacío, el nombre sin tilde y el alias, abrir la ficha y volver sin perder la consulta. Elegir «Carta» en Aportar, comprobar la categoría en el formulario y volver sin subir archivos.
3. El recorrido de listas verificó 500 recuerdos, 1.000 personas y 100 documentos en orden. Al volver del recuerdo se conservó la búsqueda y la posición varió 0 px.
4. Pasaron 364 pruebas, incluidas [cuatro específicas](../apps/server/test/archive-responses.test.ts), TypeScript, lint, formato de los archivos revisados y exportaciones web, iOS y Android. Se usaron datos sintéticos y micrófono simulado. La captura de Grabar a 390 × 844 coincide byte a byte con la de 3.18. Las pruebas físicas siguen pendientes en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_ARCHIVE=1 MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
npm run benchmark -- --web "$salida/voz" --journey lists --out "$salida/listas-319.json"
```

<a id="importacion-320"></a>
### Comprobaciones de 3.20 · Importación documental

**Importación individual**

- El [formulario](../apps/mobile/src/app/relic.tsx) muestra una [vista previa local](interfaz/3.20-previa.png) antes del envío. Incluye nombre, formato y tamaño cuando está disponible. Muestra imágenes y extractos de TXT, Markdown y GEDCOM. La versión web también permite previsualizar MP4 y PDF identificados por el navegador. Para DOCX y formatos sin visor se muestran los datos del archivo.
- La [sugerencia de categoría](../apps/mobile/src/lib/document-import.ts) usa el formato y el nombre del archivo. Se acepta de forma explícita. Cada documento admite una fecha aproximada opcional en texto libre de hasta 80 caracteres, por ejemplo «Primavera de 1960». La ficha distingue esta fecha del día de incorporación.
- Con la protección de duplicados activa, el servidor compara el contenido dentro de la misma familia y categoría al guardar. Si hay coincidencia devuelve el identificador de la copia más antigua y permite [abrir el original](interfaz/3.20-duplicado.png). No se crea otro documento ni se encola otro análisis. La comprobación requiere enviar el archivo.

**Selección múltiple**

- Al elegir varios archivos se puede revisar cada uno, corregir sus datos y guardar uno o todos los que estén listos. El [progreso del lote](interfaz/3.20-lote.png) indica el total guardado y el estado de cada archivo. El envío es secuencial. Los errores se pueden reintentar por separado mientras el formulario siga abierto.
- Los archivos guardados y repetidos quedan fuera de los siguientes envíos del lote. Un cambio de cuenta, un problema de autorización o el límite de solicitudes detienen la cola. Se mantiene el límite de diez solicitudes de importación por minuto.

**Verificación local**

1. Pasaron 366 pruebas, incluidas las de [formatos y límites](../apps/server/test/document-file.test.ts), [sugerencias y validación](../apps/server/test/document-import.test.ts) y [fecha y duplicado en la API](../apps/server/test/api.test.ts). Se aceptó un PDF de 20 MB exactos y se rechazó otro con un byte adicional.
2. En Chromium a 320 × 640, con letra muy grande y contraste alto, se importó una carta, se comprobó su fecha y se seleccionó un lote de tres archivos. El primero era la misma carta, el segundo falló por un corte simulado y el tercero se guardó. Tras reintentar el segundo se comprobaron cuatro envíos del lote, dos documentos nuevos y el enlace a la carta original.
3. Pasaron TypeScript, lint, formato de los archivos revisados, comprobación del diff y exportaciones web, iOS y Android. La captura de Grabar a 390 × 844 coincide con la de 3.19. Se usaron datos sintéticos y micrófono simulado. Las pruebas físicas siguen pendientes en 1.14.
4. SQLite incorporó la columna al abrir una base anterior y conservó el autor tras dos aperturas. Antes de desplegar el servidor se debe aplicar la [migración de PostgreSQL](../supabase/migrations/202701010001_document_dates.sql). No se modificó ninguna base remota.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_ARCHIVE=1 CHECK_IMPORT=1 MOBILE_SHOTS="$salida" MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
```

<a id="escaneo-321"></a>
### Comprobaciones de 3.21 · Fotografías y escaneo

**Uso**

1. En Archivo IA → Aportar, elegir una categoría de imagen o documento y abrir «Cámara y escáner». También se puede elegir un archivo de imagen y pulsar «Editar foto o escanear». El [selector](../apps/mobile/src/lib/scan-picker.ts) pide permiso de cámara al pulsar «Hacer foto» en móvil. En web, el navegador decide si ofrece cámara o selector de archivos.
2. En el [editor](../apps/mobile/src/components/PhotoStudio.tsx), girar en pasos de 90°, marcar dos esquinas opuestas para [recortar](interfaz/3.21-recorte.png) o las cuatro en sentido horario para [corregir la perspectiva](interfaz/3.21-perspectiva.png). Se puede deshacer un punto, cancelar el ajuste o restaurar la imagen de origen.
3. Elegir «Usar fotografía» o añadir y [ordenar páginas](interfaz/3.21-paginas.png) antes de preparar un PDF. El editor trabaja en local y devuelve el resultado a Importar. Guardar sigue siendo una acción explícita. Las copias se procesan con un lado máximo de entrada de 1.800 píxeles y el archivo final admite hasta 20 MB.
4. El archivo seleccionado queda intacto. Las capturas son temporales y no se añaden automáticamente a la galería. Para archivar también las imágenes de origen junto a la copia o al PDF, activar «Añadir originales» antes de volver al formulario y guardar los archivos del lote.
5. En la ficha de una foto, abrir [Etiquetar personas y revisar permisos](interfaz/3.21-etiquetas.png). Buscar por nombre o alias, vincular o quitar fichas y guardar. El [etiquetado manual](../apps/mobile/src/components/MediaAccess.tsx) funciona en «Solo archivo» y no activa la autorización de uso multimedia.

**Verificación local**

- Pasaron 370 pruebas, incluidas las de [permisos y cancelación](../apps/server/test/scan-picker.test.ts) y [geometría](../apps/server/test/scan-geometry.test.ts). Se comprobaron el permiso denegado, la galería sin permiso de cámara, la conservación de píxeles, el recorte inverso, la proyección y el rechazo de esquinas cruzadas.
- En [Chromium](../scripts/check-mobile-web.mts), girar, restaurar, recortar y cancelar dejó la biblioteca sin nuevas copias. Se guardó un PDF de dos páginas tras corregir la perspectiva y cambiar el orden. Se reabrió el PDF para comprobar las proporciones de ambas páginas. El JPEG original coincidió byte a byte con la entrada y se detectó la copia repetida. Se corrigió la etiqueta de Eva a Rosa, se recargó la ficha y se verificó que seguía en «Solo archivo».
- Pasaron TypeScript, lint, formato de los archivos revisados, comprobación del diff y exportaciones web, iOS y Android. Se revisó la configuración de permisos de Expo. Grabar a 390 × 844 coincide con 3.20. El código Hermes exportado aumentó aproximadamente 1 MB por plataforma móvil.
- Se usaron imágenes sintéticas, cámara simulada y micrófono simulado. Los nuevos módulos de cámara y edición requieren una nueva compilación de desarrollo. Quedan en 1.14 la prueba real de permisos, la orientación y calidad de capturas y el rendimiento en dispositivos físicos.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_SCAN=1 MOBILE_SHOTS="$salida" MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
```

<a id="paleta-322"></a>
### Comprobaciones de 3.22 · Paleta y tipografía

**Cambios de interfaz**

- La [paleta](../apps/mobile/src/components/theme.ts) define el texto y el fondo de avisos, errores, éxitos, información, datos pendientes, conflictos, grabación y acciones destructivas. Los [componentes compartidos](../apps/mobile/src/components/ui.tsx) usan el tema activo en tarjetas, insignias, campos de texto y botones. Las tarjetas conservan el fondo elegido para su función al cambiar de tema.
- Los controles de [selección en Archivo IA](interfaz/3.22-seleccion.png), Recuerdos e Importar comparten los colores del estado activo e inactivo. Los [avisos de finalización](../apps/mobile/src/components/DeviceNotices.tsx) distinguen el éxito del error. La [confirmación de borrado](interfaz/3.22-eliminar.png) mantiene el color de peligro al aumentar el contraste. Se corrigió el singular de persona y relación en los documentos del archivo.
- La opción «Letra sencilla» aplica Plus Jakarta Sans a títulos, citas con cursiva explícita, campos, etiquetas y pestañas. Se conservan las jerarquías de tamaño y peso. Comparar el mismo ejemplo en [claro](interfaz/3.22-claro.png), [oscuro](interfaz/3.22-oscuro.png), [claro con alto contraste y letra sencilla](interfaz/3.22-claro-alto.png) y [oscuro con alto contraste y letra sencilla](interfaz/3.22-oscuro-alto.png).

**Verificación local**

1. Las [cinco pruebas de paleta y tipografía](../apps/server/test/theme.test.ts) exigen una relación mínima de 4,5 a 1 en los pares de texto y fondo evaluados, 7 a 1 con alto contraste y 3 a 1 en el borde del campo sobre la tarjeta. Estos umbrales se comprobaron en los colores base de los componentes.
2. En [Chromium](../scripts/check-mobile-web.mts), comprobar los estilos aplicados en los cuatro casos, cambiar de Preguntar a Explorar, abrir la confirmación de eliminación sin ejecutarla y verificar que el documento sigue disponible. Recargar con letra muy grande, contraste, letra sencilla y movimiento reducido.
3. Grabar conserva su distribución. En el tema claro predeterminado, siete de las ocho capturas entre 320 y 768 píxeles coinciden píxel a píxel con 3.21. En 320 × 640 solo variaron 21 píxeles de los bordes redondeados de Escuchar y Participantes, como máximo 5 niveles sobre 255 por canal. El ajuste de la barra inferior se aborda en 3.23.
4. Pasaron 375 pruebas, TypeScript, lint, formato de los archivos revisados, comprobación del diff y exportaciones web, iOS y Android. Se usaron datos sintéticos y micrófono simulado. Las pruebas físicas siguen pendientes en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_THEME=1 MOBILE_SHOTS="$salida" MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
```

<a id="navegacion-323"></a>
### Comprobaciones de 3.23 · Navegación inferior

**Cambios y decisión sobre el nombre**

- La [barra inferior](../apps/mobile/src/app/%28tabs%29/_layout.tsx) mantiene Grabar, Recuerdos, Familia y Archivo IA en ese orden. El [cálculo de tamaño](../apps/mobile/src/lib/tab-layout.ts) usa el ancho disponible, los márgenes seguros y las escalas de la app y del sistema. La altura depende de la configuración actual. En horizontal y tableta el icono se sitúa junto al texto cuando cabe.
- A 320 × 640, [antes](interfaz/3.23-antes.png) «Recuerdos» necesitaba 78,3 px y disponía de 70 px con letra muy grande. Al volver a Normal, la barra seguía midiendo 96 px en lugar de 70 px. [Ahora](interfaz/3.23-movil.png) las etiquetas disponen de 76 px y se ajustan a una línea. En ese ancho, la letra muy grande de la barra se limita a 14,21 px. El contenido de Grabar conserva su diseño.
- Se mantiene [Archivo IA](interfaz/3.23-archivo.png). Con la fuente real de la barra a 320 px y escala máxima de la app, «Archivo IA» ocupa 69 px, «Explorar» 57 px y «Preguntar» 68 px, redondeando hacia arriba. Caben las tres opciones. La pestaña agrupa Preguntar, Explorar y Aportar, por lo que conservar el nombre general evita destacar una sola función. Es una decisión de diseño basada en las medidas y en el recorrido, sin estudio con usuarios.
- El indicador verde sigue la pestaña activa al cambiar de sección y al volver desde Ajustes. Se comprobó su posición en las cuatro pestañas.

**Verificación local**

| Ventana en Chromium | Normal | Grande | Muy grande y letra sencilla | Vuelta a Grande | Vuelta a Normal |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Móvil de 320 × 640](interfaz/3.23-normal.png) | 70 px | 72 px | 75 px | 72 px | 70 px |
| [Tableta de 768 × 1024](interfaz/3.23-tableta.png) | 70 px | 72 px | 75 px | 72 px | 70 px |

1. En [el recorrido web](../scripts/check-mobile-web.mts), cambiar la escala y activar o desactivar Letra sencilla desde Ajustes → Accesibilidad. Verificar que la sesión de la página sigue abierta sin recarga y que se recuperan las alturas iniciales. Con letra muy grande, comprobar los anchos de 320, 360, 375, 390, 430, 640, 768 y 1024 px, el ancho real del texto, el alto de línea y los límites de cada pestaña.
2. Abrir Archivo IA y entrar en Explorar, Preguntar y Aportar. Recorrer Recuerdos, Familia y Grabar. Comprobar que el centro del indicador coincide con el de la pestaña seleccionada.
3. Pasaron 378 pruebas, incluidas [tres de navegación](../apps/server/test/tab-layout.test.ts) con márgenes seguros y escalas del sistema simuladas. También pasaron TypeScript, lint, formato de los archivos revisados, comprobación del diff y exportaciones web, iOS y Android. Las pruebas usaron datos sintéticos y micrófono simulado. La comprobación física sigue pendiente en 1.14.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_TABS=1 MOBILE_SHOTS="$salida" MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
```

<a id="lectores-324"></a>
### Comprobaciones de 3.24 · Lectores de pantalla

**Implementado y verificado en local.** La casilla queda abierta hasta escuchar los anuncios con VoiceOver y TalkBack. Las exportaciones móviles y el árbol de accesibilidad de Chromium no verifican la locución ni los gestos de los lectores nativos.

Antes, dos tarjetas con el mismo título y estado podían anunciarse igual. La [descripción compartida](../apps/mobile/src/lib/memory-status.ts) incluye título, estado actual, fecha y hora de registro, duración en palabras y disponibilidad del audio cuando corresponde. La fecha histórica sigue separada. Se aplica al abrir un recuerdo, usar favoritos y destacados, seleccionar por lotes y elegir grabaciones pendientes. Se conserva el diseño de Grabar.

**Pruebas con datos ficticios**

| Comprobación | Resultado local |
| --- | --- |
| Tres recuerdos «Verano» con estado «Listo» | En el árbol de accesibilidad se distinguieron el 12, 11 y 10 de julio de 2030, con «1 minuto, 1 segundo», «1 hora» y «Duración desconocida». Cada favorito identificó su recuerdo. |
| Teclado y botones de icono | Desde Buscar recuerdos, Tab llegó a la [primera tarjeta con foco visible](interfaz/3.24-teclado.png) y después a su favorito. Mayús + Tab volvió a la tarjeta e Intro abrió el identificador esperado. Ajustes y Actualizar recuerdos tenían nombre. Ningún botón expuesto en esa vista quedó vacío o con símbolos de la fuente de iconos. |
| Movimiento y errores | Con movimiento reducido, la transición del botón duró 0 s. Un error simulado de sincronización HTTP 503 actualizó la región de alerta web. Espacio cerró el aviso y retiró el mensaje. Android mantiene el anuncio prioritario e iOS solicita la lectura al cambiar el error. |
| Alternativas sin voz | Se probaron la búsqueda escrita y la apertura con teclado. También se recorrieron Familia y Recuerdos y se usaron pausa, continuación y descarte con botones y comandos simulados. Sin micrófono real. |
| Regresión | Pasaron 380 pruebas, incluidas las de [duración, estado y metadatos ausentes](../apps/server/test/memory-status.test.ts), TypeScript, lint y exportaciones web, iOS y Android. El recorrido de listas verificó 500 recuerdos, 1.000 personas y 100 documentos. La captura de Grabar a 390 px fue idéntica a la de 3.23. |

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_ACCESSIBILITY=1 CHECK_ORGANIZATION=1 CHECK_BATCH=1 MOBILE_SHOTS="$salida" MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 M0_TOOLS="$M0_TOOLS" node --import tsx scripts/check-live-web.mts "$salida/voz"
M0_TOOLS="$M0_TOOLS" npm run benchmark -- --web "$salida/voz" --journey lists --out "$salida/listas-324.json"
```

**Pendiente para cerrar 3.24 junto con las pruebas físicas de 1.14**

1. Repetir en iPhone con VoiceOver y en Android con TalkBack. Anotar dispositivo, sistema, versión de la app y lector. Usar una biblioteca de prueba con tres títulos iguales y fechas y duraciones distintas, sin abrir el micrófono.
2. Deslizar en ambos sentidos por las tarjetas y sus acciones. Escuchar fecha, duración y estado aun con las sugerencias desactivadas. Abrir la segunda con doble toque, volver y comprobar la posición del foco. Seleccionar solo esa grabación por lotes.
3. Activar reducción de movimiento, recorrer pestañas, identificar Ajustes y Volver, y aclarar un dato por escrito. Simular pérdida de conexión, comprobar que el aviso se anuncia una vez y que se puede cerrar y reintentar.
4. Registrar los resultados de ambos sistemas y corregir cualquier incidencia antes de marcar la casilla.

<a id="lenguaje-325"></a>
### Comprobaciones de 3.25 · Lenguaje

**Pendiente de validar con usuarios.** Los cambios se han probado en la aplicación. Aún falta observar cómo los entienden personas poco familiarizadas con genealogía. La tabla de 3.25 conserva los términos de la auditoría para poder comparar las variantes.

**Cambios y comprobaciones locales**

- En [Posible coincidencia](interfaz/3.25-coincidencia.png), la pregunta se refiere a si las dos fichas corresponden a una misma persona. Se puede dejar la revisión pendiente. Al hacerlo, las dos personas de prueba siguieron en la biblioteca.
- [Mi lugar en el árbol](interfaz/3.25-ficha.png) explica qué ficha representa al usuario. El buscador distingue [Centrar y Ver desde aquí](interfaz/3.25-buscar.png). Se eligió «Ver desde aquí» porque la acción aparece debajo del nombre de cada resultado. Al elegir a Rosa cambiaron los parentescos mostrados. «Volver a mí» recuperó la vista propia y «Centrar» solo desplazó el mapa.
- En Familia → Editar, «Revisar vínculos familiares» abre la revisión de propuestas. Se mantienen los términos específicos «Analizar transcripciones», «Ver fragmento» y «Añadir al árbol». «Perspectiva» se conserva en la corrección de imágenes. La [guía de uso](USO.md) recoge los nuevos nombres.
- Tras simular un fallo del servidor, «Volver a actualizar» permitió recuperar la información y desapareció al terminar. El recorrido ampliado agotó inicialmente el límite local de solicitudes. Se añadió una espera en la prueba sin modificar el servidor.
- En Chromium a 320 × 640 con los textos del diálogo al doble del tamaño calculado, [Centrar se partía en tres líneas](interfaz/3.25-antes.png). Los controles ahora se distribuyen según el espacio disponible y la explicación se desplaza junto con los resultados. [Buscador corregido](interfaz/3.25-ampliado.png). Esta simulación web no sustituye la prueba con tamaño de texto del sistema en dispositivos.
- Pasaron 380 pruebas, TypeScript, lint y exportaciones web, iOS y Android. El recorrido de árbol incluyó una vista completa de 1.000 personas. Las pruebas usaron datos ficticios y micrófono simulado.

Para repetir con el entorno de [3.1](#inicio-31) y una exportación web nueva, ejecutar desde la raíz.

```bash
npm run security:voice:mac
CHECK_FAMILY=1 MOBILE_SHOTS="$salida" MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
M0_TOOLS="$M0_TOOLS" npm run benchmark -- --web "$salida/voz" --journey tree --out "$salida/arbol-325.json"
```

**Guion para validar el lenguaje sin dar pistas**

Usar fichas y documentos ficticios. Alternar entre participantes qué versión de cada frase se enseña primero. Antes de pulsar, preguntar «¿Qué crees que ocurrirá?». Observar el primer intento sin explicar los botones. Después, pedir que describan qué cambió y qué quedó igual.

| Tarea que se lee al participante | Qué observar |
| --- | --- |
| Dos fichas se parecen y te faltan datos. Averigua qué puedes comprobar y sal sin unirlas. | Distingue una posible identidad compartida de un parentesco y sabe dejarla pendiente. |
| Indica quién eres en esta familia. | Encuentra su ficha y entiende que la elección se guarda. |
| Busca a Rosa y ponla en el centro. Después averigua quién sería su abuela. Vuelve a tu vista. | Distingue mover el mapa, cambiar desde quién se calculan los parentescos y cambiar su propia ficha. |
| Dos grabaciones sugieren que Ana es hermana de Eva. Comprueba qué se dijo antes de decidir. | Encuentra la propuesta y abre la cita sin añadir el vínculo por error. |
| La conexión ha vuelto. Comprueba si ya aparecen los últimos cambios. | Identifica el reintento y reconoce que ha terminado. |

Registrar por sesión y tarea el código anónimo, plataforma, tamaño de pantalla y texto, variante presentada, primera acción, resultado sin ayuda, dudas literales y cambio propuesto. Repetir las tareas que hayan causado confusión tras corregirlas. Cerrar 3.25 cuando se hayan documentado las observaciones y la decisión sobre cada alternativa. El cierre global de fase requiere además los recorridos indicados al final de la tabla de 3.25.
<a id="biblioteca-41"></a>
### Comprobaciones de 4.1 · Biblioteca y grabación

**Alcance.** [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx) tenía 775 líneas al iniciar esta tarea, frente a las 642 de la auditoría. Ahora tiene 135 y reúne los módulos que alimentan el contexto. Una comparación con el compilador de TypeScript confirmó las mismas 56 propiedades de `useLibrary()` y tipos asignables en ambos sentidos. No hubo que modificar las pantallas, el formato de almacenamiento ni la API del servidor.

| Responsabilidad | Dónde se mantiene ahora | Qué se conserva |
| --- | --- | --- |
| Combinación de datos | [library-changes.ts](../apps/mobile/src/lib/library-changes.ts) | Funciones puras para participantes, subidas, estados de procesamiento y relaciones de pareja. Se mantienen los identificadores que la sincronización debe volver a comprobar. |
| Persistencia | [library-store.ts](../apps/mobile/src/lib/library-store.ts) | Una cola por biblioteca desbloqueada. Las escrituras se publican tras guardarse. Un fallo llega a quien inició la operación y permite continuar la cola. Las etapas temporales pasan por la misma cola sin escribir en disco. |
| Sesión | [useLibrarySession.ts](../apps/mobile/src/state/useLibrarySession.ts) | Carga por cuenta, restauración de tomas y borradores, comprobación de revocación y seguimiento de bajas. Al cerrar una sesión se invalidan sus operaciones pendientes. |
| Sincronización | [useLibrarySync.ts](../apps/mobile/src/state/useLibrarySync.ts) | Se descartan respuestas antiguas, se respeta la cola de escritura y el sondeo se detiene al terminar el procesamiento. |
| Grabación y voz | [useLibraryRecording.ts](../apps/mobile/src/state/useLibraryRecording.ts) | Coordina [guardado](../apps/mobile/src/state/useAudioSave.ts), [voz](../apps/mobile/src/state/useListenVoice.tsx), notas, participantes y calidad. El reloj convencional conserva el intervalo de 250 ms y manos libres usa los eventos de voz. |
| Acciones y copias | [useLibraryActions.ts](../apps/mobile/src/state/useLibraryActions.ts) y [libraryExports.ts](../apps/mobile/src/state/libraryExports.ts) | Edición y envío, comprobación del consentimiento automático, limpieza de copias locales y exportación. |

**Repetición de 1.8.** Pasaron 71 escenarios de interrupción y control (34 web y 37 de la rama nativa simulada) y 18 de reapertura (10 web y 8 simulados). Se cubrieron grabación, importación, manos libres y entrevistas en directo y por turnos. El [simulador](../scripts/audio-interruptions/ports.jsx) ahora proporciona estado del grabador, entrada y espacio disponible. Abre la entrevista después de seleccionar participantes, igual que la app. Se mantuvieron las comprobaciones de copias, reintentos, borradores y aislamiento por cuenta.

**Repetición de 2.8.** En Chromium se midieron cinco segundos por pantalla con 500 recuerdos y 1.000 personas. Los dos modos conservaron el avance del contador, la pausa, la reanudación, la onda y el guardado del audio. La prueba decodificó la copia de IndexedDB. Se limpió la caché de Expo al activar el piloto de voz para que la segunda exportación incluyera manos libres.

| Modo | Renderizados de Recuerdos | Renderizados de Familia | Actualizaciones de React por intervalo | Duración guardada / decodificada |
| --- | ---: | ---: | ---: | ---: |
| [Convencional](rendimiento/4.1-grabacion.json) | 0 | 0 | 5 | 13,891 / 13,920 s |
| [Manos libres](rendimiento/4.1-manos-libres.json) | 0 | 0 | 5 | 13,734 / 13,740 s |

**Regresión.** Pasaron 384 pruebas, incluidas [cuatro nuevas](../apps/server/test/library-store.test.ts) de cola y combinación de datos. Se verificaron los siete recorridos de [navegador compartido](../scripts/check-shared-browser.mts), incluidos cambio de cuenta, revocación, respuesta tardía, fin del sondeo, baja, permisos, exportación y envío interrumpido. La captura de Grabar a 390 px coincide con la de 3.25. También pasaron TypeScript, lint, formato de los archivos modificados y exportaciones web, iOS y Android. Las pruebas usaron audio simulado. Las pruebas físicas de 1.14 siguen pendientes.

**Reproducción.** Usar Chromium, `M0_TOOLS` y la función `exportar_banco_origins` de [2.1](#banco-21) desde la raíz. Cada ejecución necesita un directorio de salida nuevo.

```bash
salida=$(mktemp -d)
npm run typecheck && npm run lint && npm run security:voice:mac
node scripts/audio-interruptions/check.mjs
exportar_banco_origins "$salida/web"
EXPO_PUBLIC_LISTEN_PILOT=web=wake exportar_banco_origins "$salida/voz"
npm run benchmark -- --web "$salida/web" --journey interactions --out "$salida/grabacion.json"
BENCHMARK_HANDS_FREE=1 npm run benchmark -- --web "$salida/voz" --journey interactions --out "$salida/manos-libres.json"
node --import tsx scripts/check-shared-browser.mts "$salida/web"
for opcion in sync processing deletion providers pending; do
  node --import tsx scripts/check-shared-browser.mts "$salida/web" "--$opcion"
done
node --import tsx scripts/check-shared-browser.mts "$salida/web" --pending --interrupt
MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-mobile-web.mts "$salida/voz"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
```

<a id="rutas-42"></a>
### Comprobaciones de 4.2 · Rutas del servidor

**Alcance.** [app.ts](../apps/server/src/app.ts) pasó de 1.654 líneas al iniciar esta tarea a 671. Las 1.622 líneas de la auditoría correspondían a una versión anterior. Se trasladaron 43 registros de rutas a siete módulos. Se mantuvieron `createApp(db)`, las URL, los métodos, los contratos de respuesta y la base de datos. La [guía de arquitectura](ARQUITECTURA.md) describe la separación entre descargas firmadas y operaciones con sesión.

| Módulo | Rutas trasladadas | Responsabilidad |
| --- | ---: | --- |
| [Exportaciones](../apps/server/src/routes/exports.ts) | 1 | Generar el JSON de la familia respetando las exclusiones del archivo. |
| [Conversaciones](../apps/server/src/routes/conversations.ts) | 7 | Subida, edición, hablantes, reintento, borrado y reproducción por rangos. |
| [Documentos](../apps/server/src/routes/documents.ts) | 9 | Importación, duplicados, archivos, revisión de fuentes, confirmación y borrado. |
| [Personas](../apps/server/src/routes/people.ts) | 9 | Fichas, búsquedas documentales, fusión y resolución de coincidencias. Se conservan tres puntos de registro para respetar el orden de las rutas. |
| [Relaciones](../apps/server/src/routes/relationships.ts) | 4 | Familiares, ficha propia, vínculos y cambios de pareja. |
| [Entrevistas](../apps/server/src/routes/interviews.ts) | 8 | Directo, turnos, guardado y voz compartida con Archivo y Familia. |
| [Revisiones](../apps/server/src/routes/reviews.ts) | 5 | Transcripción, propuestas, correcciones y respuesta para clientes antiguos. |

**Controles conservados.** Las descargas de audio, documentos y voz validan sus enlaces antes de la autenticación general. La [firma](../apps/server/src/routes/signed-media.ts) y la caché de preguntas siguen siendo propias de cada instancia. Las operaciones privadas se registran después de resolver la sesión y la familia, aplicar la cuota y comprobar el consentimiento de IA cuando procede. Se mantiene la reanudación del contexto de cuota tras la lectura de formularios multipart y el tratamiento común de errores al final.

**Resultados locales**

- Se empezó por `GET /export` con una prueba de acceso previo a la extracción. Tras cada dominio se repitieron las pruebas de acceso y se comparó el registro de Express con la versión inicial. Coincidieron las 113 rutas, su orden, los métodos y la secuencia de intermediarios. La comparación del código de las 67 declaraciones HTTP originales de `app.ts` tampoco encontró cambios funcionales en los manejadores.
- La [prueba de acceso](../apps/server/test/route-access.test.ts) utiliza dos familias ficticias y SQLite en memoria. Comprueba resultados permitidos, ausencia de sesión (401), consentimiento o firma ausentes (403), datos de otra familia (404), validación (400), conflictos (409), exceso de archivos (413) y límite de solicitudes (429). También verifica que agotar el límite de documentos no impide enviar una conversación.
- Pasaron 394 pruebas, TypeScript, lint, Prettier en los archivos TypeScript modificados y `git diff --check`. Pasaron los siete recorridos de Chromium de [4.1](#biblioteca-41) con el servidor actualizado, incluidos revocación, respuesta tardía, fin del sondeo, exportación y envío interrumpido. Se reutilizó el cliente web de 4.1. Sin despliegue ni cambios de datos reales.

Para repetir desde la raíz con el entorno local de 4.1, ejecutar los siguientes comandos y los siete recorridos de `check-shared-browser.mts` indicados en ese apartado.

```bash
node --import tsx --test apps/server/test/route-access.test.ts
npm run typecheck && npm run lint && npm run security:voice:mac
node_modules/.bin/prettier --check apps/server/src/app.ts apps/server/src/routes/*.ts apps/server/test/route-access.test.ts
git diff --check
```

<a id="datos-43"></a>
### Comprobaciones de 4.3 · Datos y procesamiento

Se mantuvieron los puntos de entrada del servidor y el esquema de datos. Cada entrega se comprobó con TypeScript y su grupo de pruebas antes de continuar. Los grupos comparten pruebas.

| Entrega | Responsabilidades separadas | Regresión comprobada |
| --- | --- | --- |
| 1 · [Biblioteca](../apps/server/src/store.ts) · 45 pruebas | [Consultas y restauración](../apps/server/src/library-query.ts) y [transformación sin SQL](../apps/server/src/library-view.ts). La biblioteca incorpora la evidencia antes de señalar conflictos. | [Restauración interrumpida](../apps/server/test/library-rows.test.ts). Se revierte la transacción, se conserva la propuesta y el reintento mantiene fuera del árbol a las personas sin confirmar. |
| 2 · [Correcciones](../apps/server/src/corrections.ts) · 27 pruebas | [Captura y diferencias](../apps/server/src/correction-snapshot.ts), [validación y vista previa](../apps/server/src/correction-plan.ts), [aplicación](../apps/server/src/correction-apply.ts) e [historial y deshacer](../apps/server/src/correction-history.ts). | [Fallo al registrar el historial](../apps/server/test/correction-apply.test.ts). Se conserva el texto anterior y la misma vista previa permite reintentar una sola edición. También se comprueba la conservación de [citas y transcripción](../apps/server/test/review-quotes.test.ts). |
| 3 · [Reconstrucción del árbol](../apps/server/src/tree-rebuild.ts) · 22 pruebas | [Fuentes](../apps/server/src/tree-sources.ts), [reserva y publicación](../apps/server/src/tree-jobs.ts), [análisis](../apps/server/src/tree-analysis.ts) y [revisión](../apps/server/src/tree-review.ts). | [Trabajo caducado](../apps/server/test/global-tree.test.ts). Se respeta la reserva vigente, se recupera al vencer y se publica una sola propuesta pendiente de confirmación. |
| 4 · [Documentos](../apps/server/src/documents.ts) · 29 pruebas | [Almacenamiento](../apps/server/src/document-storage.ts), [análisis y reintentos](../apps/server/src/document-analysis.ts) y [guardado transaccional de la extracción](../apps/server/src/document-extraction.ts). | [Fallo al insertar eventos](../apps/server/test/documents.test.ts). Se revierten personas y afirmaciones. El reintento conserva la ruta, reutiliza el texto sin releer el archivo y deja una sola afirmación con la cita original. |

**Comparación de la biblioteca**

Los informes de [antes](rendimiento/4.3-antes.json) y [después](rendimiento/4.3-despues.json) coinciden en contenido, identificadores, permisos, fuentes, búsqueda y grafo. En frío y en caliente se mantienen 31 consultas por carga y el mismo tamaño de respuesta para cada perfil (61.677, 370.011 y 1.855.915 bytes). El tiempo hasta disponer de la biblioteca grande en caliente pasó de 41,036 a 41,280 ms. Una ejecución por versión no permite atribuir las variaciones de tiempo al cambio.

**Validación local**

Pasaron las 398 pruebas sin omisiones, TypeScript, lint, Prettier en los archivos TypeScript de 4.3 y `git diff --check`. También pasaron los siete recorridos de Chromium de [4.1](#biblioteca-41) con el cliente web de esa entrega y el servidor actualizado, incluidos sincronización, fin del sondeo, cambio y baja de cuenta, proveedores, exportación y envío interrumpido. Se usaron SQLite, datos ficticios y proveedores simulados, sin micrófono real, PostgreSQL remoto ni despliegue.

Para repetir desde la raíz en macOS, utilizar una ruta de salida nueva para cada informe.

```bash
node --import tsx --test apps/server/test/{library-rows,correction-apply,global-tree,documents}.test.ts
npm run typecheck && npm run lint && npm run security:voice:mac
npm run benchmark -- --compare docs/rendimiento/4.3-antes.json --out /tmp/origins-4.3-control.json
git diff --check
```

<a id="pantallas-44"></a>
### Comprobaciones de 4.4 · Pantallas de voz y árbol

Se conservaron las rutas, los controles y el diseño de Grabar. La comparación usó el cliente web anterior de 4.1 y una exportación nueva contra la misma API local, con cuentas ficticias, SQLite en memoria y micrófono simulado.

| Pantalla | Separación | Verificación |
| --- | --- | --- |
| [Editar con voz](../apps/mobile/src/app/voice-tree.tsx) | [Dictado y audio temporal](../apps/mobile/src/state/useVoiceDictation.ts), [aclaraciones](../apps/mobile/src/state/useVoiceDialogue.ts), [vista previa](../apps/mobile/src/components/VoicePreview.tsx) y [confirmación y deshacer](../apps/mobile/src/state/useVoiceChanges.ts). | Descartar no envía audio. Una transcripción interrumpida se reintenta. La respuesta aparece en la vista previa y cancelar vuelve a Familia sin crear fichas. Cancelar el deshacer conserva la ficha y confirmarlo la retira. |
| [Mapa familiar](../apps/mobile/src/components/FamilyTreeMap.tsx) | [Gestos y seguimiento](../apps/mobile/src/components/useTreeGestures.ts), [geometría](../apps/mobile/src/components/tree-geometry.ts) y [representación](../apps/mobile/src/components/FamilyTreeCanvas.tsx). El contenedor conserva la selección y la pantalla completa. | [Tres pruebas](../apps/server/test/tree-geometry.test.ts) cubren el anclaje del zoom, los límites del arrastre y el encuadre. En Chromium se comprobaron plegado, generaciones, recorridos, centrado y pantalla completa sin escrituras. |
| [Entrevista](../apps/mobile/src/app/interview.tsx) | [Sesión y recuperación](../apps/mobile/src/state/useInterviewSession.ts), [audio y avance automático](../apps/mobile/src/state/useInterviewAudio.ts) y [presentación por turnos](../apps/mobile/src/components/InterviewTurns.tsx). La ruta conserva la selección inicial de participantes y el cambio de modo. | Tras un fallo en directo se pasa a turnos. Se interrumpe la lectura para responder, se recupera el borrador tras un corte y se repite el guardado tras perder la confirmación. Se conservan exactamente dos originales para dos respuestas. |

El nuevo [recorrido de voz y entrevista](../scripts/check-sessions-web.mts) pasó antes y después. Se simulan las respuestas de los proveedores y los cortes. La aplicación, el deshacer y el guardado utilizan el servidor local. También pasaron las 401 pruebas sin omisiones, TypeScript, lint, Prettier para los archivos modificados y `git diff --check`.

Pasaron los 89 escenarios de [interrupciones y reinicios](../scripts/audio-interruptions/check.mjs) con web e iOS simulados, incluidos fallos al detener, copiar e indexar respuestas. Se generaron las exportaciones de Expo para web, Android e iOS. Las pruebas no utilizaron dispositivos físicos, micrófonos reales ni servicios de voz externos.

**Reproducción local**

Usar Chromium y la función `exportar_banco_origins` de [2.1](#banco-21), con `M0_TOOLS` apuntando al directorio de Playwright.

```bash
salida=$(mktemp -d)
npm run typecheck && npm run lint && npm run security:voice:mac
EXPO_PUBLIC_LISTEN_PILOT=web=wake exportar_banco_origins "$salida/voz"
MOBILE_TOOLS="$M0_TOOLS" node --import tsx scripts/check-sessions-web.mts "$salida/voz"
MOBILE_TOOLS="$M0_TOOLS" CHECK_FAMILY=1 CHECK_VIEWS=1 node --import tsx scripts/check-mobile-web.mts "$salida/voz"
M0_TOOLS="$M0_TOOLS" CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
M0_TOOLS="$M0_TOOLS" node scripts/audio-interruptions/check.mjs
git diff --check
```

<a id="componentes-45"></a>
### Comprobaciones de 4.5 · Componentes compartidos

| Área | Cambios y comprobaciones |
| --- | --- |
| [Interfaz común](../apps/mobile/src/components/ui.tsx) | Se conserva el punto de importación y sus 12 exportaciones. Se separan [controles y textos](../apps/mobile/src/components/UiElements.tsx), [estilos](../apps/mobile/src/components/ui-styles.ts), [barra de grabación](../apps/mobile/src/components/RecordingBar.tsx) y [pantalla y navegación](../apps/mobile/src/components/Screen.tsx). Se comprobaron el foco por teclado, la grabación minimizada y las acciones de pausa y reanudación. |
| [Ficha personal](../apps/mobile/src/app/person/%5Bid%5D.tsx) | Se extraen [historias y cronología](../apps/mobile/src/components/PersonHistory.tsx), [familia cercana](../apps/mobile/src/components/PersonRelations.tsx), [coincidencias y apellidos](../apps/mobile/src/components/PersonMatches.tsx) y [búsqueda de fuentes](../apps/mobile/src/components/SourceResearch.tsx). Se probaron fichas completas y parciales, fotografía, voz, archivos, vínculo documentado y navegación a la fuente y de vuelta. |
| [Detalle del recuerdo](../apps/mobile/src/app/memory/%5Bid%5D.tsx) | Se separan [resumen](../apps/mobile/src/components/MemorySummary.tsx), [personas](../apps/mobile/src/components/MemoryPeople.tsx), [datos](../apps/mobile/src/components/MemoryFacts.tsx), [transcripción](../apps/mobile/src/components/MemoryTranscript.tsx) y [herramientas](../apps/mobile/src/components/MemoryTools.tsx). El reproductor y los borradores siguen en la pantalla principal. Se verificaron posición y continuidad del audio, texto original y corregido, cambio de pestaña con edición pendiente, historial, permisos y recuerdos sin audio. |
| [Selector de modo](../apps/mobile/src/components/RecordingModeSelector.tsx) | [Grabar](../apps/mobile/src/app/%28tabs%29/index.tsx) y [Modo grabación](../apps/mobile/src/app/conversation-mode.tsx) comparten opciones y selección. Se mantienen los botones compactos y las tarjetas explicativas. Las tarjetas indican la opción marcada mediante `aria-checked` en web. Elegir otro modo para una conversación respeta la preferencia guardada. |

**Rutas y diseño**

- Se conserva `/conversation-mode`. La acción «Elegir modo de grabación» de [coincidencias](../apps/mobile/src/app/candidate.tsx) sigue utilizándola desde 1.5. Se revisaron las referencias del repositorio y los esquemas [raices](../apps/mobile/app.json) y [raices-staging](../apps/mobile/app.config.js). El acceso directo web funciona. «Volver» recupera la coincidencia con su identificador o abre Inicio cuando no hay historial. No se retiró ninguna ruta.
- Se compararon capturas de Grabar con las de 4.1 en ocho anchos entre 320 y 768 px. Cuatro coincidieron píxel a píxel y las otras cuatro presentaron diferencias de 2 a 21 píxeles en los bordes, sin desplazamientos de los controles.

Pasaron las 401 pruebas sin omisiones, TypeScript, lint, Prettier en los archivos modificados y `git diff --check`. Se generaron las exportaciones web, Android e iOS. Los recorridos usaron Chromium, datos ficticios y audio simulado. No se probaron dispositivos físicos ni enlaces abiertos desde otras aplicaciones.

**Reproducción local**

Usar Chromium y la función de [2.1](#banco-21) con `M0_TOOLS` apuntando al directorio de Playwright. Los recorridos de [interfaz móvil](../scripts/check-mobile-web.mts) se ejecutan por separado con datos de prueba independientes.

```bash
salida=$(mktemp -d)
npm run typecheck && npm run lint && npm run security:voice:mac
EXPO_PUBLIC_LISTEN_PILOT=web=wake exportar_banco_origins "$salida/voz"
MOBILE_TOOLS="$M0_TOOLS" MOBILE_SHOTS="$salida" CHECK_MODE=1 CHECK_DETAIL=1 CHECK_THEME=1 node --import tsx scripts/check-mobile-web.mts "$salida/voz"
MOBILE_TOOLS="$M0_TOOLS" CHECK_PROFILE=1 node --import tsx scripts/check-mobile-web.mts "$salida/voz"
M0_TOOLS="$M0_TOOLS" CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/voz"
git diff --check
```

<a id="limpieza-46"></a>
### Comprobaciones de 4.6 · Limpieza de TypeScript

- En [audio-links.ts](../apps/server/src/audio-links.ts) se quitó la importación de `randomUUID`. Se mantienen los identificadores de los vínculos y sus citas.
- En [SourceResearch](../apps/mobile/src/components/SourceResearch.tsx) se recorren los índices originales de las citas. El resumen sigue ordenando una copia por posición en el texto. Cada [resultado](../apps/mobile/src/components/ResearchResult.tsx) recibe el índice de la respuesta original para abrir y revisar la fuente correcta.
- Se reprodujeron los dos diagnósticos TS6133 y se repitió TypeScript con ambas opciones en móvil, servidor (incluido el código compartido) y banco de rendimiento. Los tres proyectos terminaron sin diagnósticos.
- El [recorrido de ficha en Chromium](../scripts/check-mobile-web.mts) simula dos citas en orden inverso. Se verificaron los dos enlaces del resumen y los dos botones «Abrir fuente externa» interceptando la dirección solicitada sin visitar páginas externas. Pasaron las 401 pruebas sin omisiones, TypeScript, lint y `git diff --check`.

Para repetir desde la raíz se utiliza el entorno de [2.1](#banco-21) con Chromium.

```bash
for proyecto in apps/mobile apps/server scripts/benchmark; do
  node_modules/.bin/tsc -p "$proyecto" --noEmit --noUnusedLocals --noUnusedParameters || exit 1
done
npm run typecheck && npm run lint && npm run security:voice:mac
salida=$(mktemp -d)
EXPO_PUBLIC_LISTEN_PILOT=web=wake exportar_banco_origins "$salida/voz"
MOBILE_TOOLS="$M0_TOOLS" CHECK_PROFILE=1 node --import tsx scripts/check-mobile-web.mts "$salida/voz"
git diff --check
```

<a id="exportaciones-47"></a>
### Comprobaciones de 4.7 · Exportaciones candidatas

La búsqueda en código, pruebas, scripts y documentación encontró únicamente las declaraciones y el inventario inicial. Se revisaron las entradas de los paquetes, las reexportaciones, las importaciones dinámicas y el acceso por nombre. No se identificaron consumidores dinámicos en el repositorio. La [aplicación móvil](../apps/mobile/package.json) es privada y arranca desde Expo Router. El [paquete compartido](../packages/shared/package.json) también es privado, pero declara `src/index.ts` como interfaz para los demás paquetes.

| Símbolo | Decisión | Motivo y verificación |
| --- | --- | --- |
| [`probeCount`](../apps/mobile/src/lib/voice-pilot.ts) | Retirado | Nadie leía el contador. El piloto sigue recorriendo las cinco señales de prueba y calculando sus métricas. El resultado completo coincidió antes y después. |
| [`usernameAvailable`](../apps/mobile/src/lib/api.ts) | Retirado del cliente | El alta usa correo y código. Los formularios de cuenta no llaman a esta función. Se conserva la ruta [`GET /auth/username-available`](../apps/server/src/app.ts) para clientes compatibles. Pasaron las [pruebas de cuentas y duplicados](../apps/server/test/auth.test.ts). |
| [`demoFamilyGenerations`](../apps/mobile/src/lib/demo.ts) | Retirado | Era un agrupamiento estático sin uso. El [mapa](../apps/mobile/src/components/FamilyTreeCanvas.tsx) y la [ficha](../apps/mobile/src/components/PersonRelations.tsx) utilizan los padres y las parejas. La biblioteca de ejemplo y ambas colecciones coincidieron antes y después. |
| [`identityCandidates`](../packages/shared/src/index.ts) | Conservado | Es una función de la interfaz de `@raices/shared`. Se comprobó la coincidencia por nombre normalizado y alias, y el rechazo de un nombre parcial. |
| [`singleWordCorrection`](../packages/shared/src/index.ts) | Conservado | Forma parte de la misma interfaz. Se comprobó que devuelve la sustitución de una sola palabra y devuelve `null` cuando no hay cambios o cambian dos palabras. |

**Validación local**

Se retiraron 65 líneas de móvil. Pasaron 401 pruebas sin omisiones, TypeScript, lint y `git diff --check`. También se repitió la detección de elementos sin uso de [4.6](#limpieza-46) en los tres proyectos. Se exportó la demo web sin API y se comprobó en Chromium que aparecen 28 personas, que «Ver todo el árbol» ajusta la vista y que se puede abrir la ficha de Elena, entrar en «Familia cercana», abrir la de Manuel y volver a Elena. Solo se usaron datos locales y señales sintéticas.

Para repetir las comprobaciones generales y generar la demo desde la raíz en macOS, ejecutar lo siguiente.

```bash
npm run typecheck && npm run lint && npm run security:voice:mac
git diff --check
salida=$(mktemp -d)
(cd apps/mobile && EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_DEMO_MODE=true EXPO_PUBLIC_API_URL= ../../node_modules/.bin/expo export --platform web --clear --output-dir "$salida/demo")
```

<a id="dependencias-48"></a>
### Comprobaciones de 4.8 · Dependencias y recursos

| Elemento | Decisión y evidencia |
| --- | --- |
| `@supabase/server` | Retirado del [manifiesto raíz](../package.json). No había importaciones, carga dinámica ni comandos que lo usaran. El [bloqueo de versiones](../package-lock.json) perdió cuatro entradas, incluida la dependencia directa y sus dependencias exclusivas `@supabase/middleware`, `jose` y `std-env`. No cambiaron las versiones restantes. |
| `@supabase/supabase-js` | Se mantienen las declaraciones existentes. [audio.ts](../apps/server/src/audio.ts) usa `createClient` para el almacenamiento. El cliente móvil no mostró una importación directa. Su retirada queda fuera de esta limpieza. |
| ESLint y `eslint-config-expo` | Pasaron a desarrollo en [móvil](../apps/mobile/package.json). Se siguen instalando para [lint](../apps/mobile/eslint.config.js) y la integración continua. Se comprobó su ausencia en el árbol de producción con `npm ls --omit=dev`. |
| `fflate` | Se conserva. [backup.ts](../apps/mobile/src/lib/backup.ts) crea el ZIP interior por bloques. El [servidor](../apps/server/src/digital-document.ts) también lo usa para leer DOCX. |
| `@zip.js/zip.js` | Se conserva. [encrypted-export.ts](../apps/mobile/src/lib/encrypted-export.ts) lo carga bajo demanda para cifrar el ZIP interior en una única entrada `Origins.zip`. Consolidar las bibliotecas requeriría mantener el procesamiento por bloques, la compatibilidad nativa y la lectura de copias anteriores. |
| Diseño | Se movieron al [archivo de diseño](archivo-diseno/README.md) las dos entregas de Stitch, `origins-logo.png` y `origins-voice.svg`. Se verificaron las 26 huellas SHA-256 antes y después. Se mantiene `origins-voice.png` en [la configuración de Expo](../apps/mobile/app.json). |

**Resultados locales**

- Instalación limpia en un directorio aislado, sin copiar `node_modules`, credenciales ni datos de usuario. Con Node 26.12.1 y npm 11.20.0 se instalaron 943 paquetes desde la caché. npm avisó de las versiones obsoletas de ESLint 9.39.5 y `uuid` 7.0.3 (transitiva de Xcode), y de scripts de instalación sin aprobación explícita para esbuild, fsevents y unrs-resolver. No se modificaron las políticas de instalación.
- Pasaron TypeScript, lint, 401 pruebas sin omisiones, la compilación web con sus páginas de privacidad y eliminación de cuenta, y las exportaciones de iOS y Android. Se usaron modelos locales y voces sintéticas. No se ejecutó en dispositivos físicos.
- En [Chromium](../scripts/check-shared-browser.mts) se canceló la copia sin descarga y se repitió con tres WAV sintéticos distintos. Se rechazó una contraseña errónea y se abrió la copia válida con comprobación de integridad. Se recuperaron los datos de cuenta, recuerdos e inventario en memoria. Cada identificador coincidió con su archivo, tamaño y contenido original. Se repitió el recorrido con interrupción del envío posterior. La [copia de consulta](CONFIGURACION.md) permite extraer los archivos y no ofrece reimportación automática en la app.

**Reproducción**

Usar una copia de trabajo aislada sin datos privados, los modelos de prueba de macOS y `M0_TOOLS` de [2.1](#banco-21). La opción `--offline` de npm solo procede si la caché está completa.

```bash
npm ci --no-audit --no-fund
npm ls --depth=0 --omit=dev
npm run typecheck && npm run lint && npm run security:voice:mac
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_DEMO_MODE=false EXPO_PUBLIC_API_URL=https://origins.test/api npm run build:web
M0_TOOLS="$M0_TOOLS" node --import tsx scripts/check-shared-browser.mts apps/mobile/dist --pending
M0_TOOLS="$M0_TOOLS" node --import tsx scripts/check-shared-browser.mts apps/mobile/dist --pending --interrupt
git diff --check
```

<a id="calidad-49"></a>
### Comprobaciones de 4.9 · Calidad continua

**Resultado local del 1 de enero de 2027.** Instalación limpia con `npm ci --offline`, tipos, ESLint, exportación web y `git diff --check` correctos. La ejecución de GitHub Actions en Ubuntu con Node 24 queda para el próximo envío autorizado.

| Control | Resultado y alcance |
| --- | --- |
| Navegación | Expo genera las declaraciones antes de `npm run typecheck` incluso sin caché. Se retiraron seis conversiones en Archivo, Recuerdos, cronología, ajustes y coincidencias. TypeScript rechazó una ruta inventada en la copia de prueba. |
| Formato | `npm run format:check` examina código, pruebas, scripts y flujos sin escribir. Se comprobó el rechazo de un archivo mal formateado y se comparó su contenido byte a byte. |
| Servidor | 400 pruebas superadas y una omitida en la instalación limpia. Con el modelo local de CAMPPlus y las voces sintéticas de macOS pasaron las 401. |
| [Activación](../scripts/check-wake-phrase.mts) | Las 30 secuencias de referencia activaron el detector. El silencio y los tonos de 440 y 1000 Hz no lo activaron. Esto verifica la coherencia del detector con sus referencias. En la prueba acústica separada de macOS hubo 50 detecciones de 50 con cinco voces sintéticas y cero falsos positivos. |
| [Recorridos web](../scripts/test-web.mjs) | Los cuatro pasaron en Chromium 149 con cuentas ficticias, API local y audio simulado. [Móvil](../scripts/check-mobile-web.mts) cubre navegación, preferencias, grabación y recuperación. [Voz](../scripts/check-live-web.mts) cubre pausa, reproducción y reintento. [Sesiones](../scripts/check-sessions-web.mts) verifica dictado y guardado sin duplicados. [Navegador compartido](../scripts/check-shared-browser.mts) comprueba la restauración del ZIP y una subida interrumpida. |

**Formato pendiente.** Los [89 archivos heredados](../scripts/format-baseline.txt) se controlan por ruta. Mientras sigan en la lista, el control no distingue cambios de estilo dentro de esos archivos. Para corregirlos, trabajar por lotes separados de los cambios funcionales y retirar las rutas resueltas en la misma entrega. El control falla ante rutas nuevas con diferencias o entradas obsoletas. `npm run format:check:all` muestra todas las diferencias y devuelve un código de error mientras queden pendientes.

**Repetición local.** Usar una copia limpia, FFmpeg y un entorno sin credenciales de servicios. El navegador corresponde a la versión de Playwright fijada en el proyecto. En Ubuntu, CI añade `--with-deps` al instalar Chromium.

```sh
npm ci
npm run format:check
npm run typecheck && npm run lint
npm test && npm run test:wake
node_modules/.bin/playwright-core install --only-shell chromium
EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_DEMO_MODE=false EXPO_PUBLIC_API_URL=https://origins.test/api EXPO_PUBLIC_LISTEN_PILOT=web=wake npm run build:web
npm run test:web
git diff --check
```

**Fuera de la ejecución automática.** En macOS, `npm run test:wake:mac` requiere las voces de `say` y FFmpeg. `npm run security:voice:mac` incluye el modelo local. Los micrófonos físicos, Bluetooth, VoiceOver, TalkBack y las integraciones con proveedores reales requieren validaciones independientes. No se abrió el micrófono ni se enviaron datos a proveedores.

<a id="bandeja-51"></a>
### Comprobaciones de 5.1 · Bandeja de revisión

**Acceso.** En Recuerdos, abrir [Bandeja de revisión](../apps/mobile/src/app/inbox.tsx). Se conservan los accesos rápidos para revisar datos y recuperar aplazamientos. La pantalla Grabar no cambia.

- **Prioridad.** Las contradicciones aparecen primero. Siguen las posibles coincidencias, los parentescos, las incidencias de documentos, las voces sin identificar y los demás datos pendientes. Cada tarea enlaza con su fragmento, documento o ficha. La revisión de un dato desde la bandeja se limita al dato elegido.
- **Filtros.** Solo esta persona incluye los casos en los que interviene. Su rama añade los descendientes del árbol, sin incluir automáticamente a sus parejas. Las voces sin identificar se asocian a los participantes de la grabación. Los casos sin persona asociada se ven al elegir Cualquiera.
- **Recuento.** La [agrupación](../apps/mobile/src/lib/review-inbox.ts) diferencia audio y documento aunque coincidan sus identificadores. Un dato con varios vínculos cuenta una vez. Los años incompatibles de nacimiento o fallecimiento con cita literal se reúnen en una tarea con sus fuentes. Una pareja de fichas se cuenta una vez en ambos sentidos, los archivos idénticos forman un grupo y cada voz etiquetada cuenta una vez por grabación salvo excepciones explícitas por fragmento.
- **Progreso.** El recuento refleja las fuentes actuales con el filtro aplicado. El historial muestra datos confirmados y voces identificadas. Las incidencias que dejan de existir desaparecen del recuento. El historial de correcciones de toda la familia se consulta por separado bajo demanda. Los aplazamientos siguen vinculados a la cuenta y al dispositivo.
- **Alcance.** La bandeja se calcula con la biblioteca ya cargada. Abrirla no modifica registros ni solicita un nuevo análisis. Comparar fichas o consultar versiones no une personas ni cambia parentescos.

**Validación local.** Pasaron las 409 pruebas de la suite de macOS, los cuatro recorridos web, la exportación, TypeScript, ESLint, el control de formato y `git diff --check`. Ocho [pruebas específicas](../apps/server/test/review-inbox.test.ts) cubren duplicados, prioridad, fechas, aplazamientos, voces, candidatos y ramas con ciclos. En Chromium se comprobaron el filtro de Rosa y su hija Eva, el regreso a la bandeja con el filtro intacto, la apertura de citas y fragmentos, el acceso a la identificación de voz, las correcciones y el aislamiento de aplazamientos entre dos cuentas de la misma familia. Se usaron datos ficticios y micrófono simulado.

**Repetición.** Usar la exportación de [4.9](#calidad-49) y ejecutar desde la raíz, en orden, para que las pruebas no compartan puertos.

```sh
node --import tsx --test apps/server/test/review-inbox.test.ts
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
CHECK_REVIEW=1 CHECK_DEFERRALS=1 node --import tsx scripts/check-mobile-web.mts apps/mobile/dist
git diff --check
```

<a id="preguntas-52"></a>
### Comprobaciones de 5.2 · Preguntas pendientes

**Uso.** En Recuerdos → Bandeja de revisión → [Preguntas pendientes](../apps/mobile/src/app/questions.tsx), elegir «Nueva pregunta» y seleccionar una persona. También se puede pulsar «Preparar pregunta» en una ficha biográfica o en una coincidencia. En este último caso se propone una pregunta con los dos nombres y se incorpora el motivo de la comparación cuando está disponible.

- **Guardar y editar.** El texto es obligatorio. El contexto y el fragmento que originó la pregunta son opcionales. Se conservan las referencias a las fichas. Para la misma persona o pareja, se rechaza repetir la misma pregunta aunque se invierta el orden de las fichas.
- **Aplazar y reabrir.** Las pestañas muestran los recuentos de pendientes, aplazadas y respondidas. Al reabrir se conservan la última respuesta y su enlace. Si se guarda otra respuesta, esta sustituye a la anterior.
- **Responder.** Escribir la respuesta, buscar por título o palabras del recuerdo y elegir un fragmento de una transcripción terminada. «Abrir testimonio» lleva a ese fragmento. El [enlace](../apps/mobile/src/components/QuestionSource.tsx) guarda los identificadores del recuerdo y del segmento. Si falta la fuente, se avisa sin atribuir la respuesta a otro testimonio.
- **Alcance.** La [copia local](../apps/mobile/src/state/useQuestions.ts) pertenece a la cuenta en este dispositivo. En móvil utiliza la bóveda cifrada y en web el almacenamiento del navegador. No se sincroniza entre dispositivos. Borrar la copia local elimina también sus preguntas. Eliminar una pregunta individual exige confirmación y conserva el recuerdo. Ninguna de estas acciones une personas, altera el árbol o inicia una grabación.

**Comprobaciones locales.** Pasaron 414 pruebas en macOS, incluidas las de [preguntas](../apps/server/test/questions.test.ts), [bóveda](../apps/server/test/vault.test.ts) y [limpieza por cuenta](../apps/server/test/local-cleanup.test.ts). También pasaron TypeScript, ESLint, formato, exportación web y `git diff --check`.

En Chromium se simuló un fallo de escritura y se comprobó que el borrador se podía guardar al reintentar. Se editaron y aplazaron preguntas, se recargó antes y después de responder y se comprobó que la respuesta exigía un fragmento. Se abrió el segmento exacto, se reabrió la pregunta y se verificó que ambas fichas seguían separadas y que no hubo escrituras en la API. Se probó además la eliminación y la creación para una sola persona con un fragmento de origen. Se usaron cuentas ficticias y micrófono simulado.

**Repetición.** Usar la exportación de [4.9](#calidad-49). El recorrido de preguntas se incluye en `npm run test:web`. El ensayo de reinicio utiliza recargas del navegador y la reapertura simulada de la bóveda móvil.

```sh
node --import tsx --test apps/server/test/questions.test.ts apps/server/test/vault.test.ts apps/server/test/local-cleanup.test.ts
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
git diff --check
```

<a id="entrevistas-53"></a>
### Comprobaciones de 5.3 · Preparar entrevistas

**Antes de empezar.** En Entrevista familiar, elegir [Preparar entrevista](../apps/mobile/src/components/InterviewPreparation.tsx). Si solo se seleccionó un participante, aparece preseleccionado. Se puede elegir otra persona, que se añade a los participantes de la entrevista. Cambiar de persona vacía el guion en edición. Se puede cancelar la preparación o empezar directamente sin preguntas.

- **Sugerencias.** Se calculan en el dispositivo a partir de las preguntas pendientes de 5.2, fotos vinculadas con permiso de inclusión, recuerdos, acontecimientos y dudas sobre identidad o datos. También hay temas generales de infancia y familia. Se pueden añadir preguntas propias, cambiar el texto, subirlas, bajarlas o quitarlas. Editar el guion conserva el texto original de la pregunta en la bandeja.
- **Límites y proveedores.** Hasta diez preguntas de 8 a 240 caracteres, sin repetir texto. En directo, OpenAI recibe las preguntas como guía y puede adaptar la conversación. Por turnos, ElevenLabs las lee en el orden elegido. Al terminar el guion, se retoman las preguntas automáticas con el historial reciente. La preparación envía únicamente el texto de las preguntas seleccionadas, sin adjuntar fotos, fichas ni notas de contexto.
- **Recuperación.** El guion aplicado se conserva con el borrador por turnos desde el guardado de las respuestas. Recuperar un borrador utiliza su propio guion. Al guardar la entrevista se conserva el guion por cuenta y recuerdo en este dispositivo, con la bóveda cifrada en móvil. Se retira al eliminar el recuerdo desde la app o borrar la copia de la cuenta. La preparación previa a la grabación no se sincroniza ni se guarda como borrador independiente.
- **Revisión.** Con la transcripción disponible, abrir el resumen de guardado o la ficha del recuerdo. Las [sugerencias de respuesta](../apps/mobile/src/lib/interview-plan.ts) se basan en la duración de cada turno o en palabras compartidas en directo. Son aproximadas. El usuario puede elegir otro fragmento de esa entrevista o dejar la pregunta abierta. Solo [Confirmar respuesta](../apps/mobile/src/components/InterviewReview.tsx) guarda el texto y su enlace en 5.2. Una pregunta nueva pasa entonces a Respondidas. Si se ha borrado o modificado la pregunta original, la revisión no la recrea ni la sustituye.

**Verificación local.** Pasaron 420 pruebas en macOS, TypeScript, ESLint, formato, exportación web y `git diff --check`. Las [pruebas del guion](../apps/server/test/interview-plan.test.ts) cubren la selección de persona, fotos permitidas y excluidas, preguntas activas, orden, entrevista libre y respuestas dudosas. La [prueba de la API](../apps/server/test/interview-prepared-api.test.ts) envía un turno con audio sintético y comprueba la primera y segunda preguntas y el orden del guion en directo. También se ensayaron la bóveda y la limpieza independiente de dos cuentas.

**Repetición.** Usar la exportación de [4.9](#calidad-49). El recorrido por turnos se ejecuta con y sin preguntas. Incluye cortes de red, recarga y guardado sin duplicar. Con guion se comprueban además la edición, ordenación, retirada, conservación de una pregunta pendiente al cancelar y enlace al fragmento tras confirmar. La ejecución adicional de directo simula la conexión, un reintento y el guardado local. Se utilizaron cuentas ficticias, micrófono simulado y respuestas de proveedores simuladas. El comportamiento de la conversación con servicios reales y dispositivos físicos queda fuera de esta validación.

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
node --import tsx scripts/check-live-web.mts apps/mobile/dist
git diff --check
```

<a id="contradicciones-54"></a>
### Comprobaciones de 5.4 · Contradicciones

**Cómo revisar un caso.** En la bandeja o en Datos de un recuerdo, abrir [Comparar versiones](../apps/mobile/src/app/contrast.tsx). Cada año incluye la cita original, la fuente y las fechas disponibles. «Abrir cita» lleva al fragmento del testimonio o al pasaje del documento.

- **Criterio.** El [comparador](../packages/shared/src/claim-contrast.ts) agrupa por identificador de persona y por nacimiento o fallecimiento. Exige una sola persona en el acontecimiento y años distintos que aparezcan en citas literales de las fuentes originales. Distingue homónimos, señala fechas aproximadas y evita duplicar una misma evidencia. Otros tipos de contradicción quedan fuera de esta comparación.
- **Decisión.** Elegir una fuente, añadir un motivo opcional y pulsar «Guardar decisión» mueve el caso al Historial de la bandeja. «Mantener la duda» lo deja pendiente o lo reabre. Cambiar la elección conserva las decisiones anteriores, con fecha y motivo. Si cambia el conjunto de versiones y sigue habiendo contradicción, se pide otra revisión.
- **Alcance.** La referencia es personal. La ficha familiar, las citas y los acontecimientos originales se conservan. El [historial](../apps/mobile/src/lib/date-decisions.ts) queda en la cuenta de este dispositivo, cifrado en la bóveda móvil y local en el navegador. Se elimina al borrar la copia local de la cuenta y no se sincroniza entre dispositivos.

**Verificación local.** Pasaron las 426 pruebas en macOS, TypeScript, ESLint, exportación web y `git diff --check`. El control de formato mantuvo los 89 archivos pendientes de la lista previa. Las [pruebas de decisiones](../apps/server/test/date-decisions.test.ts) cubren duplicados, separación por persona, nuevas versiones e historial inválido. Una cita que incluye nacimiento y fallecimiento participa en las dos revisiones de forma independiente. También se comprobó el aislamiento y borrado por cuenta.

**Recorrido en Chromium.** La [prueba de sesiones](../scripts/check-sessions-web.mts) compara dos testimonios de 1932 y 1934 con un documento de 1933. Abre las fuentes, guarda 1933 como referencia, recarga, recupera el caso desde Historial y vuelve a dejar la duda abierta. Tras otra recarga se comprueban las tres versiones y los dos motivos. Se usaron cuentas ficticias, audio simulado y servidores locales, sin micrófono real ni pruebas en dispositivos físicos.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49).

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
git diff --check
```

<a id="busqueda-55"></a>
### Comprobaciones de 5.5 · Búsqueda universal

**Dónde buscar.** En Recuerdos, «Buscar en todo» amplía la consulta a toda la biblioteca. Al cerrar se recuperan la búsqueda y los filtros de Recuerdos. Familia ofrece el mismo acceso junto al título del árbol. En Archivo IA → Explorar se usa directamente el [buscador compartido](../apps/mobile/src/components/UniversalSearch.tsx). Borrar la consulta vuelve a mostrar los documentos.

- **Resultados.** El [motor local](../apps/mobile/src/lib/universal-search.ts) normaliza espacios, mayúsculas y tildes. Agrupa personas, recuerdos, fragmentos, documentos y acontecimientos en una lista virtualizada. Prioriza el parentesco solicitado, las coincidencias exactas y los prefijos frente a menciones parciales o vínculos indirectos. Una consulta vacía evita leer transcripciones.
- **Perspectiva.** «Mi abuela» usa la perspectiva temporal del árbol o, en su defecto, la persona de referencia. Centrar el mapa no cambia esa perspectiva. «Mi abuela materna» y «mi abuela paterna» distinguen las ramas cuando hay datos suficientes. Sin referencia no se deducen parentescos. Una mención literal en el relato puede hablar de la familia del narrador.
- **Fuentes y permisos.** Los fragmentos abren el momento de la grabación. Los documentos abren la cita cuando se identifica, o el documento si la coincidencia solo está en sus datos o texto. Los acontecimientos necesitan una cita comprobable en su propia fuente. Se usa la biblioteca de la cuenta activa y se omiten las piezas con política de exclusión en los resultados universales. Los originales siguen disponibles en sus listados según los permisos de la cuenta.
- **Sin conexión.** Se busca en los datos presentes en el dispositivo. Los cambios remotos de permisos o contenido se reflejan al sincronizar. Abrir archivos o reproducir audios sin copia local puede requerir conexión. La consulta no se envía al servidor ni se incorpora a un historial.

**Verificación local.** Pasaron 431 pruebas en macOS, TypeScript, ESLint, exportación web, formato y `git diff --check`. Se mantienen los 89 archivos de la lista previa de formato. Las [pruebas del buscador](../apps/server/test/universal-search.test.ts) cubren dos perspectivas, ambas ramas, ausencia de referencia, homónimos, orden, permisos, otra biblioteca y citas inexistentes o con identificadores compartidos entre audio y documento.

**Recorrido en Chromium.** La [prueba de sesiones](../scripts/check-sessions-web.mts) busca «Granada» en dos testimonios y un registro documental, comprueba los tres acontecimientos, abre el fragmento y la cita documental y verifica el regreso al filtro de Recuerdos. En Familia busca «mi abuela» y, tras desconectar la red, repite «Granada» y busca «mi madre». El recorrido de Archivo comprobó también los alias, la vuelta desde una ficha y la aportación de documentos. Se emplearon cuentas ficticias, audio simulado y servidores locales. No se usó el micrófono real ni se probaron dispositivos físicos.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49).

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
CHECK_ARCHIVE=1 node --import tsx scripts/check-mobile-web.mts apps/mobile/dist
git diff --check
```

<a id="historial-56"></a>
### Comprobaciones de 5.6 · Historial de preguntas

**Uso.** En Archivo IA → Preguntar, enviar una consulta y pulsar «Guardar consulta». Abrir [Historial de preguntas](../apps/mobile/src/components/ArchiveHistory.tsx) para reabrirla o continuar editando su texto. Las preguntas con nombres ambiguos vuelven a pedir la ficha si es necesario.

- **Privacidad.** El guardado automático empieza desactivado. Al activarlo se conservan hasta 50 consultas recientes, además de las guardadas expresamente. Repetir el mismo texto actualiza su fecha. Desactivar el guardado automático conserva las entradas anteriores. Se puede eliminar una consulta o vaciar todo el historial con confirmación.
- **Datos locales.** El [historial](../apps/mobile/src/lib/archive-history.ts) guarda el texto, la fecha y si la consulta se guardó manualmente. Las respuestas y citas se calculan de nuevo. Los datos se separan por cuenta y dispositivo, se cifran en la bóveda móvil y permanecen en almacenamiento local en la web. El borrado de la copia de la cuenta incluye el historial. No está disponible en el ejemplo.
- **Permisos y referencias.** Para reabrir una consulta de una cuenta conectada se actualiza la biblioteca. Sin conexión se puede recuperar el texto para editarlo. Las piezas excluidas se omiten en la búsqueda de citas. La [vista previa](../apps/mobile/src/components/ArchiveActions.tsx) exige una respuesta respaldada y permiso de inclusión en todas sus fuentes. Se vuelven a comprobar la cuenta, los permisos y el texto antes de compartir. Si la comprobación falla o cambia la respuesta, se detiene la salida. El texto incluye títulos, citas, minutos del audio y avisos de revisión. La web descarga un TXT y la app móvil abre el menú de compartir.
- **Preguntas pendientes.** Si falta una respuesta, «Crear pregunta pendiente» permite editar el texto y elegir a quién preguntar. Se reutiliza la lista de [5.2](../apps/mobile/src/app/questions.tsx) con su control de duplicados. Vaciar el historial no borra las tareas.

**Verificación local.** Pasaron 435 pruebas de macOS, TypeScript, ESLint, exportación web, formato y `git diff --check`. El control de formato mantiene los 89 archivos de la lista previa. Se comprobaron los [límites y permisos](../apps/server/test/archive-responses.test.ts), el [aislamiento entre cuentas](../apps/server/test/vault.test.ts) y la [limpieza local](../apps/server/test/local-cleanup.test.ts).

**Recorrido en Chromium.** La [prueba de sesiones](../scripts/check-sessions-web.mts) guarda una pregunta sobre Eva Pérez, recarga y abre la respuesta. Verifica el TXT con el testimonio y su minuto, retira el permiso tras la vista previa y comprueba que no hay una segunda descarga. Al restablecer y volver a retirar el permiso, verifica que la respuesta cambia en cada reapertura. También ensaya la edición, la creación de una tarea, la desactivación del guardado y el borrado del historial sin perder la tarea. Se usaron cuentas ficticias, servidores locales y audio simulado. No se enviaron datos a destinatarios externos ni se probó el menú de compartir en un teléfono físico.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49).

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
git diff --check
```

<a id="capitulos-57"></a>
### Comprobaciones de 5.7 · Capítulos y destacados

**Uso.** En Recuerdos → abrir un recuerdo → Resumen, el [índice de capítulos](../apps/mobile/src/components/ChapterIndex.tsx) muestra el inicio, el límite final, el origen y, cuando se reconoce, el tema. Tocar el título reproduce el audio desde el inicio del capítulo y continúa por el resto de la grabación. Si el audio no está disponible, los títulos siguen siendo legibles cuando hay una duración conocida. Se muestran seis entradas inicialmente y se puede ampliar la lista.

- **Origen.** Las marcas manuales tienen prioridad. Los destacados automáticos se apoyan en fragmentos de la transcripción. El [índice local](../apps/mobile/src/lib/chapters.ts) añade capítulos a partir de cambios de tema, pausas largas y reanudaciones tras intervenciones del asistente. Usa palabras clave en español y títulos extraídos del texto, sin llamadas adicionales a proveedores. Los temas son orientativos. Los capítulos generados localmente no alteran el filtro «Con destacados».
- **Tiempo y voces.** Se descartan inicios negativos, fuera del audio o coincidentes con las consultas de voz. Los capítulos terminan al comenzar el siguiente, al llegar a una intervención identificada del asistente o al final de la grabación. Se excluyen del índice los fragmentos mixtos que se solapan con los intervalos registrados. Sin esos intervalos ni etiquetas de voz no se puede identificar de forma fiable una intervención antigua. Si falta la duración registrada se espera a la lectura del reproductor. Se comprueba tanto el instante en que se hizo la marca como el comienzo del fragmento al que se ancló. Así se evita que una marca posterior al final convierta la última frase en un destacado manual.
- **Correcciones.** Pulsar «Editar títulos», elegir el minuto y guardar hasta 90 caracteres. Se puede cancelar o restaurar el original. La corrección de un destacado también aparece al desplegarlo en Recuerdos. Se conserva por cuenta y recuerdo en este dispositivo, cifrada en la bóveda móvil y en almacenamiento local en la web. Cambiar el instante, el origen manual o el título de partida evita reutilizar una corrección sobre otro fragmento. Eliminar el recuerdo desde la app o borrar la copia de la cuenta retira sus títulos locales. La transcripción y la página de Grabar permanecen intactas.

**Verificación local.** Pasaron 442 pruebas en macOS, TypeScript, ESLint, exportación web, formato y `git diff --check`. El control de formato mantiene los 89 archivos de la lista previa. Se comprobaron [duración, cambios de tema, marcas, solapamientos y correcciones](../apps/server/test/chapters.test.ts), [aislamiento por cuenta y recuerdo](../apps/server/test/vault.test.ts) y [limpieza local](../apps/server/test/local-cleanup.test.ts).

**Recorrido en Chromium.** La [prueba del reproductor](../scripts/check-live-web.mts) usa un audio sintético de 90 segundos. Verifica una marca manual a 00:10, un destacado automático a 00:49 y un capítulo de trabajo a 01:15. Comprueba los tres saltos, la exclusión de una intervención del asistente y de marcas fuera de duración, el rechazo de un título vacío, la persistencia tras recargar y la restauración del original. Además se verificó el título corregido en la lista de Recuerdos, la duración detectada por el reproductor en una importación sin duración registrada y el índice sin controles de reproducción al retirar el audio. Se emplearon cuentas ficticias, servidores locales y entradas de audio simuladas. No se abrió el micrófono real ni se usaron dispositivos físicos.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49).

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
git diff --check
```

<a id="descubrimientos-58"></a>
### Comprobaciones de 5.8 · Resumen de descubrimientos

**Uso.** Al guardar se muestra [Descubrimientos](../apps/mobile/src/components/DiscoverySummary.tsx). Para volver, abrir el recuerdo y pulsar «Ver descubrimientos» en Resumen. «Comparar antes y después» muestra la biblioteca previa y cómo queda al añadir únicamente la aportación actual de ese recuerdo. La pantalla Grabar conserva su diseño.

- **Audio e historias.** Cada identificador de recuerdo cuenta una vez, aunque tenga varios capítulos o se repita el análisis. Si se retira el audio, se mantiene la historia y se descuentan sus minutos. Las duraciones desconocidas se indican y se excluyen del total.
- **Personas y dudas.** Tras el análisis se distinguen menciones y fichas nuevas. Las identidades pendientes son dudas. Un dato y el acontecimiento que lo respalda cuentan una sola vez si comparten la duda. Los enlaces abren la ficha, la transcripción, el fragmento original o la sección de revisión cuando falta una cita.
- **Alcance.** El [cálculo](../apps/mobile/src/lib/discoveries.ts) conserva las cifras previas y los identificadores de fichas nuevas en la copia local de la cuenta. Las cifras se eliminan con el recuerdo y se excluyen de la exportación. Si falta el histórico en este dispositivo, solo se muestran los resultados del recuerdo. Un nuevo archivo con otro identificador cuenta como otra historia.

**Verificación local.** Pasaron 444 pruebas en macOS, TypeScript, ESLint, exportación web, formato y `git diff --check`. El control de formato conserva los 89 archivos pendientes previos. Las [pruebas del cálculo](../apps/server/test/discoveries.test.ts) cubren guardado fallido, primera descarga, cambios ajenos, duración desconocida, duplicados, retirada de audio y borrado.

**Recorrido en Chromium.** La [prueba de entrevista](../scripts/check-sessions-web.mts) parte de una historia y una persona. Tras guardar y analizar 75 segundos, verifica dos historias, dos personas y una duda. Abre la ficha y el fragmento, simula otro análisis con el dato repetido y comprueba que las cifras se mantienen al retirar el audio. Usa una sesión independiente con datos ficticios y audio simulado. Pasaron el recorrido web completo y la [prueba de guardado](../scripts/check-mobile-web.mts) con comparación tras recargar, aviso de histórico ausente, fases de análisis, reproducción, fallo y recuerdo inexistente.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49).

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
CHECK_SAVED=1 node --import tsx scripts/check-mobile-web.mts apps/mobile/dist
git diff --check
```

<a id="actividad-59"></a>
### Comprobaciones de 5.9 · Centro de actividad

**Uso.** Abrir Recuerdos → [Centro de actividad](../apps/mobile/src/app/activity.tsx). «Decisiones familiares» enlaza con la [bandeja de revisión](#bandeja-51). Una duda familiar puede seguir pendiente aunque el procesamiento haya terminado correctamente.

- **Estados.** «Todos» muestra primero los errores técnicos, después los trabajos en curso, las copias pendientes y los completados. Los filtros incluyen recuentos. Dentro de cada grupo se ordena por fecha de creación, con lo más reciente primero. Cada fila abre el recuerdo o documento correspondiente. Se muestra el estado actual de cada elemento, sin generar una entrada por intento.
- **Copias pendientes.** «Gestionar copias pendientes» abre Sincronización para crear un ZIP cifrado o enviar los audios elegidos. Durante la subida el audio pasa a «En curso». Actualizar la biblioteca no envía archivos locales.
- **Conexión y reintentos.** El centro reutiliza el seguimiento de trabajos activos. «Actualizar actividad» permite consultar cambios manualmente. Ante un fallo de sincronización, se conserva la última copia y se avisa. El [reintento compartido](../apps/mobile/src/state/useLibraryActions.ts) bloquea solicitudes simultáneas del mismo trabajo y comprueba su estado en el servidor antes de solicitar el análisis. Si el primer envío se aceptó pero se perdió la respuesta, al volver a pulsar se recupera el estado sin reenviar la orden. Los audios sin permiso de reintento no ofrecen esa acción.

**Verificación local.** Pasaron 446 pruebas en macOS, TypeScript, ESLint, exportación web, formato y `git diff --check`. El control de formato mantiene los 89 archivos pendientes previos. Las [pruebas de agrupación](../apps/server/test/activity.test.ts) cubren duplicados, identificadores iguales entre audio y documento, subidas, dudas familiares y restricciones de reintento.

**Chromium.** Con datos ficticios y audio simulado, la [prueba de actividad](../scripts/check-sessions-web.mts) corta la conexión antes de enviar y después de aceptar un reintento documental. Comprueba una única solicitud aceptada, un único trabajo en cola, actualización automática al terminar, reintento de audio y acceso a la bandeja. La [prueba de copias](../scripts/check-shared-browser.mts) verifica tres audios locales, actualización sin envío, ZIP restaurable y envío de dos audios seleccionados con uno pendiente. No se usaron cuentas reales ni micrófono físico.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49).

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
npm run test:web
git diff --check
```

<a id="familiar-510"></a>
### Comprobaciones de 5.10 · Modo familiar simplificado

**Uso.** En Ajustes, activar «Modo familiar» y pulsar «Ir al inicio familiar». La preferencia viene desactivada y se guarda en el dispositivo. Si lo comparten varias cuentas, todas usan el mismo tipo de inicio. No cambia los permisos, el envío de audio ni la configuración de accesibilidad.

- El [inicio familiar](interfaz/5.10-inicio.png) ofrece tres botones grandes. «Grabar una historia» abre la pantalla habitual de Grabar sin solicitar el micrófono. «Escuchar recuerdos» abre Recuerdos para elegir qué escuchar. «Ver mi familia» abre el árbol.
- La primera pestaña se llama «Inicio». Permite regresar al menú incluso desde la pantalla de preparación. Una grabación en curso conserva sus controles habituales.
- «Opciones avanzadas» abre Ajustes. «Privacidad y permisos» lleva a los controles de la cuenta. En la vista de ejemplo o sin cuenta se ofrece la política de privacidad. «Salir del modo familiar» restaura el inicio habitual sin cerrar la sesión. También se puede desactivar en Ajustes.
- En la [vista de 320 × 640 con texto muy grande](interfaz/5.10-texto.png) las tres acciones principales quedan visibles. Al desplazarse se accede a privacidad y salida.

**Verificación local.** Pasaron 447 pruebas en macOS, TypeScript, ESLint, exportaciones web, iOS y Android, formato y `git diff --check`. Las exportaciones móviles se generaron sin ejecutar la aplicación en dispositivos físicos. El control de formato conserva los 89 archivos pendientes previos. La [prueba de preferencias](../apps/server/test/device-preferences.test.ts) cubre los ajustes antiguos, valores inválidos y la conservación del tamaño, la letra y el contraste. El [recorrido de Chromium](../scripts/check-shared-browser.mts) comprueba los tres destinos, el regreso a Inicio, los accesos secundarios, la persistencia tras recargar y la salida. Si falla la escritura local, aparece un aviso, el modo permanece activo y se puede reintentar. Se usaron cuentas ficticias y se comprobó que abrir Grabar no solicita el micrófono.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49). El recorrido específico también está incluido en `npm run test:web`.

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
node --import tsx scripts/check-shared-browser.mts apps/mobile/dist --family-home
npm run test:web
git diff --check
```

**Pendiente de validación sin asistencia.** Preparar una cuenta de prueba con un audio sintético y un árbol ficticio. Usar el tamaño de letra habitual de cada participante. Empezar con el modo activado y leer una tarea cada vez sin señalar controles ni anticipar los pasos.

| Tarea para la persona participante | Qué observar |
| --- | --- |
| Prepara la app para contar una historia y vuelve al inicio sin grabar. | Encuentra la pantalla correcta, distingue preparar de grabar y regresa sin activar el micrófono. |
| Busca el recuerdo de prueba, escúchalo y páralo. | Llega a la reproducción y puede detenerla sin ayuda. |
| Averigua dónde aparece tu familia y vuelve al principio. | Abre el árbol y localiza Inicio. |
| Busca quién puede encontrarte y después dónde cambiarías el tamaño de letra. | Localiza privacidad y ajustes avanzados sin alterar permisos. |
| Vuelve a la presentación habitual de la aplicación sin cerrar la sesión. | Distingue salir del modo de cerrar la sesión. |

Registrar por tarea el primer intento, las dudas, la necesidad de ayuda y el resultado, sin datos personales. Si se necesita una pista, anotar la tarea como asistida. Antes de cerrar 5.10, documentar las sesiones y repetir sin ayuda las tareas que requieran correcciones.

<a id="biografias-511"></a>
### Comprobaciones de 5.11 · Biografías

**Uso.** Desde Familia, abrir una ficha y pulsar «Ver biografía». «Perfil multimedia e historia» → «Abrir borrador privado» conduce al mismo [borrador](../apps/mobile/src/app/biography.tsx). Se necesita conexión para abrirlo, actualizarlo y guardar cambios. Se conserva la selección de los borradores anteriores.

- **Fuentes y fechas.** La [cronología](../packages/shared/src/media.ts) se construye con citas comprobadas en la transcripción o el documento original, de piezas autorizadas y vinculadas a la ficha. Cada párrafo permite abrir el fragmento o la cita. Solo se muestra un año cuando la cita respalda el año del acontecimiento. Se avisa de incertidumbre, revisiones y versiones contradictorias. Los párrafos sin fecha quedan al final.
- **Comparación.** En caso de años de nacimiento o fallecimiento incompatibles, «Comparar versiones» lleva a [5.4](#contradicciones-54) cuando todas las fuentes de la comparación están autorizadas y vinculadas. La referencia elegida en el dispositivo se indica junto a las versiones en conflicto.
- **Imágenes y voz.** Se puede recorrer y abrir las fotografías vinculadas. «Escuchar su voz» reproduce el audio desde un fragmento atribuido a esa persona cuando se conserva la grabación. Una mención por otra persona no basta para atribuirle la voz.
- **Correcciones.** «Corregir párrafo» permite guardar, modificar o retirar una aclaración personal de hasta 800 caracteres. Se muestra junto a la cita sin cambiar el original. El [borrador privado](../apps/server/src/story-draft.ts) conserva la corrección por cuenta y persona. Si el análisis cambia el identificador, solo se recupera mediante una cita idéntica y única en la misma fuente. Si se retira el acceso o la coincidencia es ambigua, la corrección queda fuera de la biografía.
- **Lectura y exportación.** Incluir o excluir párrafos y pulsar «Leer biografía» para ver la selección. Guardar la selección antes de actualizar o descartarla explícitamente. Las correcciones guardadas se mantienen al actualizar. La [exportación](../apps/server/src/media.ts) requiere revisar las fuentes y autorizar la selección vigente. El TXT incluye citas, referencias, advertencias y correcciones. Las fotos y la voz se consultan en la aplicación.

**Verificación local.** Pasaron 448 pruebas en macOS, TypeScript, ESLint, formato, `git diff --check` y las exportaciones web, iOS y Android. El control de formato mantiene los 89 archivos pendientes previos. Las [pruebas del servidor](../apps/server/test/m4.test.ts) cubren aislamiento entre cuentas, actualización con identificadores nuevos, citas ambiguas, retirada de correcciones, revisión caducada y revocación de permisos.

**Chromium.** Con una ficha ficticia, una imagen de prueba y audio sintético se comprobaron los dos accesos al borrador, reproducción y pausa, fechas de 1952 y 1953, elección de referencia y apertura de ambas citas. El [recorrido](../scripts/check-shared-browser.mts) guarda una corrección, cambia el título de la fuente, actualiza y recarga. Verifica la lectura de la selección, la descarga revisada y la desaparición del párrafo y la voz al retirar el permiso. Pasaron el recorrido web completo y la prueba adicional de la ficha personal, incluida una ficha sin fotografía ni voz. Se comprobó el ancho de 320 píxeles. No se utilizó el micrófono real ni se ejecutó la app en dispositivos físicos.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49). El recorrido específico está incluido en `npm run test:web`.

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
node --import tsx scripts/check-shared-browser.mts apps/mobile/dist --biography
CHECK_PROFILE=1 node --import tsx scripts/check-mobile-web.mts apps/mobile/dist
npm run test:web
git diff --check
```

<a id="mapa-512"></a>
### Comprobaciones de 5.12 · Mapa familiar

**Uso.** Abrir Recuerdos → Cronología familiar → Mapa familiar. Desde una ficha, abrir Cronología personal → Mapa familiar para limitar la vista a esa persona. El [mapa de ejemplo](interfaz/5.12-mapa.png) muestra un traslado entre Jaén y Madrid con datos ficticios.

1. Elegir una categoría o «Sin ubicar». Abrir la cita, historia o fotografía para comprobar la fuente. Solo aparecen piezas listas y autorizadas para incluirse. Los acontecimientos requieren una cita localizable. En la vista personal también se comprueba la vinculación a la ficha.
2. Pulsar «Revisar lugar», buscar una localidad y comprobar la región y el país. Incluso una coincidencia única exige seleccionarla y pulsar «Confirmar localidad». Cancelar conserva el estado anterior. En migraciones se puede indicar el origen además del destino.
3. «Acercar», «Siguiente lugar» y «Ver conjunto» permiten recorrer las marcas. Los números corresponden a la lista. Las líneas unen los centros de las localidades y solo representan la relación entre origen y destino. «Solo lista» mantiene los filtros, fechas, dudas, fuentes y controles de edición. «Quitar del mapa» elimina la ubicación de esa entrada sin modificar la fuente.

**Privacidad y alcance.** El [catálogo local](../apps/mobile/assets/atlas/README.md) contiene 7.342 localidades y límites simplificados de [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). La aplicación web carga la cartografía al abrir el mapa. No se solicita GPS ni se envían búsquedas a un geocodificador. El catálogo es parcial. Si falta un municipio, se puede dejar sin ubicar. El mapa representa centros urbanos aproximados y no guarda domicilios.

El [registro del mapa](../apps/mobile/src/lib/family-map.ts) guarda identificadores por cuenta en este dispositivo. Las confirmaciones no se sincronizan entre dispositivos. En móvil se usa la bóveda de la cuenta y en web el almacenamiento local del navegador. En un navegador compartido, utilizar «Borrar copia y cerrar sesión» para retirar también esas marcas. Al actualizar la biblioteca, las fuentes excluidas dejan de aparecer en el mapa y la lista.

**Verificación local.** Pasaron 451 pruebas en macOS, TypeScript, ESLint, formato, `git diff --check` y las exportaciones web, iOS y Android. El control de formato mantiene los 89 archivos pendientes previos. Se comprobaron [categorías, citas y ambigüedades](../apps/server/test/person-profile.test.ts), [cifrado por cuenta](../apps/server/test/vault.test.ts) y [borrado interrumpido y reanudado](../apps/server/test/local-cleanup.test.ts).

**Chromium.** El [recorrido del mapa](../scripts/check-shared-browser.mts) verifica la elección entre Jaén en España y en Perú, cancelación, confirmación, traslado, fotos, historias, recarga, lista, enlace al fragmento, retirada manual y cambio de permisos. Comprueba que una dirección ficticia no se propone como localidad, las búsquedas no salen en las peticiones y el mapa cabe en 320 píxeles. Se utilizaron datos de prueba sin micrófono real. No se ejecutó en dispositivos físicos con VoiceOver o TalkBack.

**Repetición.** Usar la exportación web aislada de [4.9](#calidad-49). El recorrido específico también está incluido en `npm run test:web`.

```sh
npm run typecheck && npm run lint && npm run format:check
npm run security:voice:mac
node --import tsx scripts/check-shared-browser.mts apps/mobile/dist --family-map
npm run test:web
git diff --check
```

<a id="libro-513"></a>
### Comprobaciones de 5.13 · Libro de recuerdos

**Decisión.** Mantener la exportación manual como archivo HTML autónomo. Se puede leer sin conexión, imprimir en A4 o guardar como PDF desde el navegador. La vista previa y la exportación requieren conexión.

1. En **Recuerdos → Libro de recuerdos**, escribir un título y elegir historias, fotos y documentos en el orden de lectura. Solo aparecen piezas preparadas y autorizadas para incluirse. La selección se descarta al salir.
2. En **Personas**, elegir los nombres de portada entre quienes estén vinculados a las piezas seleccionadas. Quitar un nombre de la portada no borra menciones en el texto ni rostros en las fotos. Revisar cada capítulo y retirar cualquier pieza que no deba salir.
3. Preparar la vista previa y revisar la cronología, las versiones discrepantes, las citas y sus fuentes. Las fotos se integran en JPEG de hasta 1080 píxeles. Las referencias de audio indican el minuto y segundo cuando se conserva la grabación. El archivo omite las grabaciones y las notas privadas.
4. Marcar **He revisado el libro** y solicitar la descarga en web o abrir el selector del sistema en móvil. La app vuelve a consultar los permisos y comprueba que la selección coincide con lo revisado. No hay envío automático. Retirar permisos después no elimina las copias ya descargadas.

**Pruebas reproducibles con datos ficticios**

- Ejecutar `node --import tsx --test apps/server/test/memory-book.test.ts` para comprobar la exclusión de material ajeno, notas e identificadores, la disponibilidad del audio y la invalidación por cambios de contenido o permisos.
- Sobre la exportación web aislada de 4.9, ejecutar `node --import tsx scripts/check-shared-browser.mts apps/mobile/dist --book` sustituyendo la ruta si procede. Comprobar el índice, fechas discrepantes, foto, citas, texto con etiquetas literales, lectura a 320 px e impresión en A4.
- En la misma prueba, retirar el permiso de una pieza entre la vista previa y la descarga y repetir con un corte de red. Solo se genera el primer archivo autorizado. Las piezas excluidas y las que no se seleccionaron quedan fuera.

**Resultado local.** Pasaron las 453 pruebas de `npm run security:voice:mac`, el control de tipos, lint, formato (89 archivos pendientes ya registrados) y `git diff --check`. Se completaron los escenarios de `npm run test:web` en Chromium tras repetir los cinco de `check-shared-browser.mts` con un ajuste para esperar las peticiones pendientes antes del cierre. Expo generó los paquetes de iOS y Android. Queda sin probar el selector de archivos en dispositivos físicos.

### Plantilla para una entrega con varias comprobaciones

```md
### Entrega — [ID y título]
- Fecha, versión y plataforma:
- Problema reproducido o necesidad observada:
- Alcance y dependencias:
- Cambios realizados:
- Casos Pxx ejecutados y resultado:
- Evidencia o enlace a la revisión:
- Métricas antes y después, si aplica:
- Cómo revertir el cambio sin perder datos:
- Riesgos, bloqueos y trabajo pendiente:
- Próxima tarea:
```

**Siguiente sesión sugerida.** Validar 5.10 con personas mayores sin asistencia y 3.25 con usuarios. Retomar 1.14 y 3.24 cuando haya preproducción y dispositivos físicos.
