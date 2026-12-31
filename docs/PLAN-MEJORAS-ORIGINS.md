# Origins · Plan de mejora por fases

**Fase 3 en curso** — 7 de 25 tareas verificadas en local. La siguiente tarea es **3.8**. La fase 2 está completada con 10 de 10 tareas. La fase 1 mantiene 13 de 14 tareas verificadas y **1.14 sigue abierta**. La publicación móvil continúa bloqueada. Este documento recoge la auditoría general de la versión 0.3.0 y sirve para registrar el avance.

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

El orden es una recomendación. Las mediciones de 2.1, las pruebas de 4.9 y las validaciones físicas pueden empezar en paralelo. Las propuestas de la fase 5 son opcionales. La publicación móvil depende de la [validación de seguridad](SEGURIDAD-FASE-4.md), no de completar todas las ideas de producto.

## Punto de partida

La auditoría inspeccionó unas 40.300 líneas del cliente, servidor y código compartido, incluidos cambios locales. Las observaciones de interfaz proceden del código. Falta contrastarlas en pantallas y dispositivos reales. Los riesgos de rendimiento son hipótesis hasta obtener mediciones.

| Comprobación durante la auditoría | Resultado |
| --- | --- |
| TypeScript de móvil y servidor, ESLint del cliente y comprobación de diferencias de Git | Correctos |
| Pruebas seleccionadas de árbol, apellidos, perspectivas, preferencias, acciones de grabación y diálogo de voz | 51 superadas de 51 ejecutadas |
| TypeScript con detección adicional de variables y parámetros sin uso | Dos incidencias recogidas en 4.6 |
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
- [x] **1.5 · S · Botón de preguntas.** En [coincidencias](../apps/mobile/src/app/candidate.tsx), «Elegir modo de grabación» abre el [selector](../apps/mobile/src/app/conversation-mode.tsx) sin iniciar la grabación. «Volver» recupera la misma coincidencia. Si ya hay una grabación en curso, se muestra un aviso en lugar del botón. Crear y guardar preguntas sigue pendiente en 5.2.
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
- [ ] **3.8 · M · Acciones múltiples.** Empezar por seleccionar recuerdos para organizar o preparar una copia. Mostrar cantidad seleccionada y resultado por elemento. Probar cancelación y fallo parcial sin alterar los originales.
- [ ] **3.9 · M · Detalle del recuerdo.** En [memory](../apps/mobile/src/app/memory/%5Bid%5D.tsx), agrupar resumen, texto, personas y datos. Mantener el reproductor accesible al cambiar de sección y conservar la posición. Dejar fuentes, correcciones, historial y permisos localizables.
- [ ] **3.10 · M · Reproducción sincronizada.** Revisar primero [AudioPlayer](../apps/mobile/src/components/AudioPlayer.tsx) y los saltos a fuentes existentes. Completar resaltado de frase, salto al tocar el texto y reanudación desde el último punto por cuenta y recuerdo. Probar audio ausente, pausas, transcripción corregida y entrevista por turnos.
- [ ] **3.11 · M · Lectura limpia.** Ofrecer una vista de historia con resumen, texto y fotografías autorizadas. Ocultar controles administrativos mientras se lee, conservando la opción de volver a la fuente. Compartir requiere una acción explícita y una previsualización.

### Revisión y evidencias

- [ ] **3.12 · M · Confirmación directa.** Reutilizar la acción ya disponible en el detalle para los datos simples. Ofrecer «Sí, es correcto», «Corregir», «No estoy seguro» y «Revisar más tarde». Mantener escritura y voz para aclaraciones. Comprobar que confirmar directamente no invoca proveedores de IA y que un cambio de parentesco exige revisar su efecto.
- [ ] **3.13 · M · Acceso al testimonio.** Mostrar origen, fragmento y acceso al audio o documento junto a la afirmación. Distinguir testimonio, corrección, interpretación y confirmación familiar. Si falta la fuente, explicarlo y evitar presentar una interpretación como cita.
- [ ] **3.14 · M · Aplazamiento persistente.** Hoy los omitidos están en el estado de [review.tsx](../apps/mobile/src/app/review.tsx). Definir si se aplazan hasta una fecha o hasta su recuperación manual. Comprobar que sobreviven al reinicio, no pasan a otra cuenta y vuelven a aparecer cuando corresponde.

### Familia y fichas

- [ ] **3.15 · M · Explorar y editar.** En [Familia](../apps/mobile/src/app/%28tabs%29/family.tsx) priorizar explorar, buscar, cambiar perspectiva, abrir fichas y escuchar historias. Agrupar alta, edición, fusión, voz y propuestas en un menú de edición. Mantener visibles los errores de sincronización y la vuelta a la referencia.
- [ ] **3.16 · M · Vistas del árbol.** Incorporar ramas plegables, generaciones visibles, ascendientes, descendientes y familia cercana. Reutilizar el cálculo de [FamilyExplorer](../apps/mobile/src/components/FamilyExplorer.tsx) para mostrar solo el recorrido entre dos personas. Verificar que ocultar una rama no modifica ningún dato.
- [ ] **3.17 · S · Homónimos.** Sustituir sufijos técnicos en [edición por voz](../apps/mobile/src/app/voice-tree.tsx) y explorador por parentesco, año, alias o lugar cuando estén disponibles. Reservar el ID para casos sin otra distinción. Probar dos personas con el mismo nombre y fechas incompletas.
- [ ] **3.18 · M · Ficha personal.** En [person](../apps/mobile/src/app/person/%5Bid%5D.tsx), ordenar fotografía, nombre, fechas, parentesco, voz, historias, cronología, archivos, familia cercana y dudas. Mostrar solo acciones disponibles. Comprobar que las fechas y relaciones conducen a su evidencia cuando exista.

### Archivo, documentos y accesibilidad

- [ ] **3.19 · M · Archivo comprensible.** Diferenciar preguntas, exploración y aportación de documentos en [Archivo IA](../apps/mobile/src/app/%28tabs%29/archive.tsx). Ajustar la promesa del buscador a nombres y alias hasta añadir parentescos reales. Identificar si cada respuesta procede del árbol, conversación, documento, deducción o dato pendiente. Enlazar la fuente y explicar la incertidumbre.
- [ ] **3.20 · M · Importación documental.** Previsualizar, sugerir categoría y ofrecer abrir el documento existente si la comprobación de duplicados lo permite. Añadir fechas aproximadas y, en otra entrega, selección múltiple con progreso y reintento por archivo. Probar formatos admitidos, tamaño límite y documento repetido.
- [ ] **3.21 · L · Fotografías y escaneo.** Separar captura con cámara, giro y recorte, perspectiva, escaneo multipágina y etiquetas manuales de personas. Solicitar permisos cuando se necesiten. Comprobar cancelación, conservación del original y corrección de etiquetas.
- [ ] **3.22 · M · Paleta y tipografía.** Sustituir colores fijos por funciones de la paleta para aviso, éxito, información, acción destructiva, texto secundario y selección. Revisar fondos claros personalizados y fuentes explícitas con modo oscuro, alto contraste y fuente sencilla.
- [ ] **3.23 · S · Navegación inferior.** Conservar cuatro pestañas. En [el diseño de pestañas](../apps/mobile/src/app/%28tabs%29/_layout.tsx), revisar la altura que conserva el máximo medido. Subir y bajar la escala sin reiniciar y comprobar que las etiquetas se ajustan en móvil y tableta. Probar «Explorar» y «Preguntar» antes de decidir si renombrar «Archivo IA». En 3.1 se reprodujo un corte de «Recuerdos» que deja la «s» sola en otra línea a 320 × 640 con letra muy grande y modo sencillo.
- [ ] **3.24 · M · Lectores de pantalla.** Incluir fecha, duración y estado en la etiqueta de cada recuerdo. Probar varios títulos idénticos con VoiceOver y TalkBack. Revisar orden del foco, botones solo con icono, anuncios de errores, reducción de movimiento, navegación web con teclado y alternativas sin voz.
- [ ] **3.25 · S · Lenguaje.** Probar las alternativas de la tabla con usuarios poco familiarizados con genealogía. Conservar el vocabulario técnico cuando sea necesario para precisar una acción.

| Texto actual | Alternativa que se va a probar |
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

- [ ] **4.1 · L · Biblioteca y grabación.** En [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx) (642 líneas), extraer primero funciones puras de combinación de datos. Después separar persistencia y sincronización, grabación, voz y sesión según lo que ya exista. Mantener una interfaz compatible mientras se migran consumidores. Conservar cola de escrituras, protección frente a respuestas antiguas, revocación y separación de cuentas. Conservar las suscripciones del [reloj de 2.8](#grabador-28) al extraer el grabador. Repetir 1.8 y 2.8.
- [ ] **4.2 · L · Rutas del servidor.** En [app.ts](../apps/server/src/app.ts) (1.622 líneas), extraer por dominio conversaciones, documentos, personas, relaciones, entrevistas, revisiones y exportaciones. Empezar por una familia de rutas con pruebas. Mantener orden de middleware, autenticación, permisos, límites, contratos y códigos de error. Probar acceso autorizado y denegado en cada extracción.
- [ ] **4.3 · L · Datos y procesamiento.** En [store.ts](../apps/server/src/store.ts) (797), separar consultas de transformación. En [corrections.ts](../apps/server/src/corrections.ts) (638), separar validación, aplicación e historial. En [tree-rebuild.ts](../apps/server/src/tree-rebuild.ts) (636), aislar fases de reconstrucción. En [documents.ts](../apps/server/src/documents.ts) (593), separar almacenamiento, análisis y extracción. Hacer una entrega por módulo. Verificar transacciones, reintentos, visibilidad y conservación de originales.
- [ ] **4.4 · L · Pantallas de voz y árbol.** En [voice-tree.tsx](../apps/mobile/src/app/voice-tree.tsx) (947), separar dictado, aclaraciones y confirmación. En [FamilyTreeMap](../apps/mobile/src/components/FamilyTreeMap.tsx) (937), aislar gestos, geometría y representación. En [interview.tsx](../apps/mobile/src/app/interview.tsx) (755), separar sesión, audio y presentación. Probar cancelación, deshacer, interrupciones y recuperación antes de retirar la implementación anterior.
- [ ] **4.5 · M · Componentes compartidos.** Dividir [ui.tsx](../apps/mobile/src/components/ui.tsx) (672), ficha personal (578) y detalle del recuerdo (513) por secciones reutilizables. Unificar el selector de [Inicio](../apps/mobile/src/app/%28tabs%29/index.tsx) y [modo de conversación](../apps/mobile/src/app/conversation-mode.tsx). Tras 1.5, revisar enlaces internos y externos antes de retirar una ruta. Conservar navegación atrás y preferencias de modo.

### Inventario de limpieza

- [ ] **4.6 · S · Dos elementos detectados por TypeScript.** Retirar la importación de `randomUUID` en [audio-links.ts](../apps/server/src/audio-links.ts) y evitar el parámetro sin usar `c` en el recorrido de citas de la ficha personal. Conservar el índice correcto y probar que cada enlace abre su resultado. Repetir TypeScript con `--noUnusedLocals --noUnusedParameters`.
- [ ] **4.7 · S · Exportaciones candidatas.** Buscar referencias en código, pruebas, scripts, exportaciones públicas y usos dinámicos. Registrar una decisión por símbolo. Retirar únicamente los que carezcan de consumidor y contrato vigente.

| Símbolo sin consumidor encontrado en la auditoría | Ubicación | Comprobación antes de retirarlo |
| --- | --- | --- |
| `probeCount` | [voice-pilot.ts](../apps/mobile/src/lib/voice-pilot.ts) | Piloto y métricas de voz |
| `usernameAvailable` | [api.ts](../apps/mobile/src/lib/api.ts) | Alta, edición de usuario y consumidores externos |
| `demoFamilyGenerations` | [demo.ts](../apps/mobile/src/lib/demo.ts) | Demo y generación del árbol |
| `identityCandidates` | [shared](../packages/shared/src/index.ts) | API compartida y coincidencias |
| `singleWordCorrection` | [shared](../packages/shared/src/index.ts) | Compatibilidad y correcciones |

- [ ] **4.8 · M · Dependencias y recursos.** Comprobar el uso real de `@supabase/server` en la raíz y distinguirlo de `@supabase/supabase-js`, que sí se utiliza. Evaluar mover ESLint y su configuración a desarrollo en móvil. Documentar la función de `fflate` y `@zip.js/zip.js` antes de consolidar. Probar instalación limpia, compilación web, copia cifrada y restauración. Revisar los dos directorios `stitch_ra_ces_memoria_familiar_app` y `stitch_ra_ces_memoria_familiar_app 2`, `origins-logo.png` y `origins-voice.svg`. Conservar originales de diseño y archivar por separado lo que siga teniendo valor.
- [ ] **4.9 · M · Calidad continua.** Revisar [CI](../.github/workflows/ci.yml) y los scripts [móvil web](../scripts/check-mobile-web.mts), [voz web](../scripts/check-live-web.mts) y [activación](../scripts/check-wake-phrase.mts). Incorporar pruebas reproducibles con datos sintéticos, distinguiendo las que requieren dispositivos o proveedores. Añadir comprobación de formato sin escritura. Separar el formateo masivo del trabajo funcional y revisar las conversiones de rutas con `as never` cuando estén disponibles los tipos.

**Cierre.** Cada extracción conserva los contratos, las pruebas críticas están automatizadas o tienen un procedimiento manual, y cada retirada tiene una justificación. No retirar migraciones, mecanismos de recuperación, cuotas ni compatibilidad por su baja frecuencia de uso.

<a id="fase-5"></a>
## Fase 5 · Evolución del producto

**Objetivo.** Que una conversación alimente el archivo, aclare el árbol y prepare la siguiente entrevista. Son propuestas para priorizar de una en una según la experiencia de las familias.

### Primer ciclo recomendado · De la duda a la respuesta

- [ ] **5.1 · M · Bandeja de revisión.** Depende de 3.12 a 3.14. Reunir contradicciones, duplicados, parentescos, datos pendientes, voces sin identificar y documentos con incidencias. Ordenar por consecuencias, filtrar por persona o rama y mostrar progreso e historial. Abrir la fuente desde cada tarea. Verificar que la misma duda no se cuenta dos veces.
- [ ] **5.2 · M · Preguntas pendientes.** Completar 1.5. Guardar pregunta, contexto, persona o coincidencia, fuente y estado. Permitir editar, aplazar, responder y reabrir. Ejemplo: «¿Antonio y Antoñito eran la misma persona?». Probar que sobrevive al reinicio y que su respuesta queda enlazada al testimonio sin fusionar personas automáticamente.
- [ ] **5.3 · M · Preparar entrevistas.** Al elegir entrevistado, proponer temas y preguntas relacionados con su historia, fotos y dudas. Permitir quitar, editar y ordenar preguntas antes de empezar. Al terminar, sugerir cuáles quedaron respondidas y pedir confirmación antes de cerrarlas. Probar también una entrevista sin preguntas previas.
- [ ] **5.4 · M · Contradicciones.** Comparar versiones con fuente y fecha. Ensayar dos testimonios de 1932 y 1934 frente a un documento de 1933. Permitir elegir una referencia o mantener la duda. Verificar que se conservan las tres versiones, su procedencia y el historial de decisiones.

### Encontrar y comprender historias

- [ ] **5.5 · L · Búsqueda universal.** Depende de 2.7 y 3.19. Compartir normalización y clasificación entre Recuerdos, Archivo y Familia. Agrupar personas, recuerdos, fragmentos, documentos y acontecimientos. Resolver parentescos desde la referencia activa. Buscar «Granada» y «mi abuela» desde varias perspectivas y comprobar fuentes, permisos y cobertura sin conexión.
- [ ] **5.6 · M · Historial de preguntas.** Recuperar, guardar y continuar consultas, compartir una respuesta autorizada con sus referencias o convertir una pregunta sin respuesta en tarea de 5.2. Permitir desactivar y borrar historial. Verificar aislamiento entre cuentas y revisión de permisos al reabrir.
- [ ] **5.7 · M · Capítulos y destacados.** Tras 3.10, crear un índice temático con marcas temporales. Diferenciar momentos manuales y automáticos, permitir corregir títulos y saltar al audio. Comprobar que los capítulos respetan la duración y que no se atribuyen al familiar intervenciones del asistente.
- [ ] **5.8 · M · Resumen de descubrimientos.** Tras 3.6, mostrar minutos conservados, historias, personas y dudas nuevas con enlaces verificables. Comparar el estado anterior y posterior. Reprocesar el mismo audio no debe inflar los contadores.
- [ ] **5.9 · M · Centro de actividad.** Reunir trabajos en curso, completados, fallidos, copias pendientes y acceso a 5.1. Distinguir las incidencias técnicas de las decisiones familiares. Probar actualización y reintento sin duplicados al recuperar conexión.

### Experiencias opcionales

- [ ] **5.10 · M · Modo familiar simplificado.** Probar un inicio con «Grabar una historia», «Escuchar recuerdos» y «Ver mi familia». Mantener opciones avanzadas, privacidad y salida del modo accesibles. Validar con personas mayores sin asistencia.
- [ ] **5.11 · M · Biografías.** Tras 3.18 y 5.4, construir una biografía revisable con cronología, fotografías y voz. Asociar cada afirmación a una fuente, indicar incertidumbre y conservar correcciones manuales al actualizar.
- [ ] **5.12 · L · Mapa familiar.** Partir de la [cronología](../apps/mobile/src/app/timeline.tsx). Representar nacimientos, residencias, migraciones, historias y fotos. Pedir confirmación para lugares ambiguos, proteger ubicaciones privadas y ofrecer una lista accesible equivalente.
- [ ] **5.13 · L · Libro de recuerdos.** Tras 3.11 y 5.11, seleccionar personas, historias, fotos y documentos. Preparar una vista previa con cronología, citas y referencias a audios autorizados. Comprobar permisos al exportar, legibilidad y ausencia de material excluido. No compartir automáticamente.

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

- [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx) mantiene una referencia estable al [reloj](../apps/mobile/src/lib/recording-clock.ts). Consulta el grabador cada 250 ms solo durante una toma convencional y elimina el intervalo al terminar o desmontarse. Lee la duración directamente del grabador antes de detenerlo. [Manos libres](../apps/mobile/src/state/useListenVoice.tsx) utiliza su propio reloj alimentado por los eventos de voz.
- [La pantalla de grabación](../apps/mobile/src/app/recording.tsx) escucha los cambios de pausa. Solo la onda necesita cada muestra de nivel y tiempo. El contador y la [barra minimizada](../apps/mobile/src/components/ui.tsx) leen segundos enteros. Las muestras idénticas no generan avisos. Iniciar, guardar y descartar siguen siendo cambios de estado compartidos.
- En 4.1 se conservará esta separación al extraer el resto de la grabación. La entrevista y las muestras de perfil ya tenían grabadores locales y quedan fuera de esta medición.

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
- Las [pruebas de límites](../apps/server/test/tree-viewport.test.ts) verifican intersecciones, margen, diferentes tamaños y escalas, orden, líneas sin extremos visibles y parentescos en ambos sentidos. El plegado se simuló omitiendo posiciones de una rama y restaurándolas. El control de plegado y su validación interactiva corresponden a **3.16**.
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

**Siguiente sesión sugerida.** Continuar con 3.8 para seleccionar varios recuerdos y comprobar la cancelación y los fallos parciales. Retomar 1.14 al disponer de preproducción y dispositivos físicos.
