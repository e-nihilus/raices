# Origins · Plan de mejora por fases

**Estado inicial** — Pendiente de ejecución. La primera tarea recomendada es **1.1**. Este documento recoge la auditoría general de la versión 0.3.0 y sirve para registrar el avance. Las casillas representan trabajo por verificar, incluso cuando ya existe parte de la función.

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

- [ ] **1.1 · S · Corregir filtros.** Crear un ejemplo de cada estado de la tabla. Ahora el filtro de procesamiento incluye los fallos por exclusión. Usar grupos explícitos y comprobar que el total coincide con la suma de grupos sin duplicados. Mantener «Todos» siempre visible.
- [ ] **1.2 · S · Corregir estados vacíos.** Distinguir biblioteca vacía, búsqueda sin coincidencias, filtro sin resultados y ausencia de errores. Ofrecer grabar, borrar la búsqueda o quitar el filtro según corresponda. Una biblioteca con recuerdos nunca debe parecer recién creada.
- [ ] **1.3 · S · Alinear tarjeta y resumen.** Un fallo debe mostrar qué hacer y cómo reintentar. Al terminar el análisis, retirar textos en futuro y mostrar los resultados reales. Probar también un recuerdo con solo transcripción y dos subidas simultáneas. El estado de otra subida no debe ocultar el de la ficha abierta.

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

- [ ] **1.4 · S · Cita original.** [Revisión](../apps/mobile/src/app/review.tsx) etiqueta la cita actual como original. Usar la versión original que entrega [store.ts](../apps/server/src/store.ts) cuando exista. Mostrar ambas versiones si difieren y aclarar si solo se conserva la actual. Probar una cita intacta, una corregida y un registro antiguo. Confirmar que revisar un dato no sobrescribe la evidencia.
- [ ] **1.5 · S · Botón de preguntas.** En [coincidencias](../apps/mobile/src/app/candidate.tsx), «Crear pregunta para la próxima charla» solo abre el selector de modo. Hasta implementar 5.2, ofrecer una acción cuyo nombre describa el destino real. Verificar que al volver se puede recuperar la coincidencia.
- [ ] **1.6 · S · Categoría documental.** En [relic.tsx](../apps/mobile/src/app/relic.tsx), validar el archivo al elegirlo y al cambiar de categoría. Si se pasa de fotografía a vídeo con una imagen seleccionada, pedir otro archivo o corregir la categoría antes de enviar. Mostrar formatos y límites específicos. Mantener la validación del servidor.
- [ ] **1.7 · M · Guardado confirmado con sincronización fallida.** Simular que el servidor acepta una entrevista, un documento o una corrección y falla la actualización posterior. Diferenciar «guardado, pendiente de actualizar» de «no se ha guardado». El reintento debe actualizar la vista sin repetir el envío ni crear duplicados. Revisar [entrevista](../apps/mobile/src/app/interview.tsx) y [resumen](../apps/mobile/src/app/saved.tsx).

### Recuperación de audio · Prioridad crítica

En [LibraryProvider.tsx](../apps/mobile/src/state/LibraryProvider.tsx), la grabación convencional deja de indicarse como activa antes de terminar el guardado. Hay protección previa al cifrado para ciertos originales nativos. El modo de voz ya incorpora reintento en [recording.tsx](../apps/mobile/src/app/recording.tsx). La auditoría identificó una ventana de riesgo, sin reproducir una pérdida.

- [ ] **1.8 · M · Reproducir interrupciones.** Probar parada del grabador, cambio del modo de audio, lectura de URI, registro del original, cifrado, escritura del índice y navegación. Forzar un fallo en cada paso y anotar qué copia queda disponible. Diferenciar web, grabación nativa, manos libres, importación y entrevista.
- [ ] **1.9 · L · Unificar el ciclo de guardado.** Separar «grabando», «finalizando», «original protegido», «guardando», «guardado» y «pendiente de recuperación». Conservar una referencia estable al original y evitar dobles pulsaciones. Mostrar reintento, recuperación o descarte confirmado según el caso. Probar que dos reintentos generan un solo recuerdo.
- [ ] **1.10 · L · Recuperar tras reiniciar.** Detectar operaciones interrumpidas al desbloquear la cuenta correcta. Verificar archivo, duración, marcas, participantes y reproducción antes de retirar temporales. Si una plataforma no puede conservar el original tras cerrar, informar del límite antes de grabar y documentar el caso. Comprobar que descartar elimina únicamente los archivos propios.

### Privacidad y publicación

- [ ] **1.11 · M · Navegador compartido.** Revisar [almacenamiento web](../apps/mobile/src/lib/private-store.web.ts), [audio web](../apps/mobile/src/lib/audio-files.web.ts) y [limpieza](../apps/mobile/src/lib/local-cleanup.ts). Documentar qué permanece en AsyncStorage e IndexedDB, qué ocurre al salir y cómo borrar la copia local. Probar dos cuentas consecutivas. Evaluar un modo temporal explicando qué se perdería al cerrar.
- [ ] **1.12 · M · Información sobre proveedores.** Para grabación local, transcripción, análisis, entrevista en directo, consultas de voz, reconocimiento y exportación, indicar qué se envía, a quién, cuándo y cómo detenerlo o eliminarlo. Comprobar la explicación con los flujos reales, el envío automático desactivado y el consentimiento retirado. Consultar [Privacidad](PRIVACIDAD.md).
- [ ] **1.13 · M · Copias pendientes.** Mostrar cantidad y duración de grabaciones que solo están en el dispositivo. Permitir revisar la lista, seleccionar envíos o preparar una copia cifrada. Comprobar que la copia se puede abrir y que cancelar una exportación no se interpreta como copia completada.
- [ ] **1.14 · L · Evidencias de publicación.** Ejecutar los casos aplicables de [Seguridad fase 4](SEGURIDAD-FASE-4.md), [Preproducción](PREPRODUCCION.md) y [Validación](VALIDACION.md). Incluir disco lleno, baja de cuenta, migraciones, biometría, pantalla bloqueada, restauración, limpieza de temporales, revocación y piloto. Registrar versión, dispositivo, resultado y evidencia por plataforma.

**Cierre.** Cada estado tiene una acción comprensible, las fuentes conservan su procedencia y las pruebas de interrupción dejan claro qué puede recuperarse. La revisión de seguridad vigente mantiene bloqueada la publicación móvil. Actualizar esa decisión solo con la evidencia correspondiente.

<a id="fase-2"></a>
## Fase 2 · Rendimiento y sincronización

**Objetivo.** Que procesar una conversación tenga un coste proporcionado al cambio. Empezar por medir. No hay tiempos ni consumos de referencia verificados en la auditoría.

### Medir antes de optimizar

- [ ] **2.1 · M · Banco de pruebas.** Preparar bibliotecas sintéticas pequeña, mediana y grande. Incluir una con 500 recuerdos, 1.000 personas, audios largos, documentos, eventos, versiones corregidas y relaciones. Registrar equipo, plataforma, base de datos, red y volumen exacto. Repetir las mismas operaciones antes y después, con caché fría y caliente.
- [ ] **2.2 · S · Fijar objetivos por operación.** Registrar mediana y percentil 95 cuando haya suficientes muestras. Acordar umbrales a partir de la referencia inicial. Guardar métricas agregadas sin texto familiar, nombres ni audio. Comparar además los identificadores, permisos, fuentes y resultados devueltos.

| Operación | Indicador | Antes | Objetivo | Después |
| --- | --- | --- | --- | --- |
| Abrir biblioteca | Tiempo hasta contenido utilizable y bytes | — | — | — |
| Consultar biblioteca | Consultas SQL y duración | — | — | — |
| Procesar un recuerdo durante dos minutos | Peticiones, bytes y escrituras locales | — | — | — |
| Escribir una búsqueda | Tiempo hasta mostrar resultados | — | — | — |
| Grabar con el árbol montado | Renderizados por segundo y memoria | — | — | — |
| Desplazar lista y árbol | Fluidez, memoria máxima y nodos montados | — | — | — |

### Servidor y transferencia

- [ ] **2.3 · M · Consultar solo estados.** [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx) solicita la biblioteca completa cada cinco segundos mientras hay trabajos pendientes. Consultar únicamente estados y revisiones de los elementos activos. Al terminar o fallar, recuperar el detalle necesario. Comprobar que un estado sin cambios no descarga ni reescribe toda la biblioteca y que cesan las consultas al acabar.
- [ ] **2.4 · L · Agrupar SQL.** En [store.ts](../apps/server/src/store.ts), sustituir por etapas las consultas dentro de bucles. Empezar por segmentos y afirmaciones, seguir con acontecimientos, personas, voces y documentos. Agrupar por identificador y conservar orden, visibilidad, permisos y originales. Comparar respuestas en SQLite y PostgreSQL. El número de consultas de cada grupo debe dejar de crecer por cada registro.
- [ ] **2.5 · L · Sincronización incremental.** Diseñar índice inicial, detalle bajo demanda, revisiones y eliminaciones explícitas. Incluir una vía de sincronización completa si caduca la revisión. Probar desconexión, ediciones simultáneas, respuesta antigua que llega tarde, borrado remoto y cambio de cuenta. Verificar que se conservan los audios locales pendientes y que la búsqueda sin conexión mantiene la cobertura acordada.

### Cliente

- [ ] **2.6 · M · Índices reutilizables.** Sustituir búsquedas repetidas en la fusión de la biblioteca y el árbol por mapas de personas, conversaciones, documentos y afirmaciones por ID y relaciones por persona. Invalidar al cambiar de cuenta o datos. Comparar resultados tras fusionar, eliminar y renombrar.
- [ ] **2.7 · M · Búsqueda de recuerdos.** Evitar concatenar todas las transcripciones cuando la consulta está vacía. Construir un índice normalizado por recuerdo que incluya título, resumen, segmentos, participantes y alias. Actualizar solo las entradas afectadas. Probar «Jose» y «José», alias y un participante cuyo nombre nunca se pronuncia. Evaluar búsqueda local indexada si la medición lo justifica.
- [ ] **2.8 · M · Aislar el grabador.** El estado se consulta cada 250 ms. Medir qué pantallas vuelven a renderizarse y separar duración y nivel de audio del contexto general. Comprobar que el contador sigue actualizándose sin recalcular listas ni el árbol en cada cambio. Coordinar con 4.1.
- [ ] **2.9 · M · Listas extensas.** Preparar una variante de [Screen](../apps/mobile/src/components/ui.tsx) compatible con listas virtualizadas. Migrar primero Recuerdos, después documentos, personas y afirmaciones según medición. Evitar anidar listas verticales dentro de otro desplazamiento vertical. Conservar posición, foco, encabezados, reproductor y lectura accesible.
- [ ] **2.10 · L · Árbol grande.** Medir [FamilyTreeMap](../apps/mobile/src/components/FamilyTreeMap.tsx) con 1.000 personas. Limitar nodos representados al área visible con un margen, conservando el cálculo de parentescos y las líneas que atraviesan la vista. Probar zoom, desplazamiento, cambio de referencia, ramas plegadas y selección fuera de pantalla.

**Cierre.** Completar la tabla de mediciones y anotar qué mejoró, qué permaneció igual y qué se aplaza. Probar con dos cuentas y con cambios sin conexión antes de activar la sincronización nueva. Mantener la vía anterior disponible durante la validación.

<a id="fase-3"></a>
## Fase 3 · Interfaz y procesos de uso

**Objetivo.** Que grabar, encontrar una historia y comprobar un dato requieran pocos pasos comprensibles. Validar las propuestas con usuarios antes de extenderlas a toda la aplicación.

### Inicio y grabación

- [ ] **3.1 · M · Priorizar la acción principal.** En [Inicio](../apps/mobile/src/app/%28tabs%29/index.tsx) mantener el selector Escuchar/Entrevistar y mostrar «Grabar conversación» o «Empezar entrevista». Situar participantes y asistente en controles compactos, con explicación ampliable. Mantener visible antes de empezar el destino del audio y el aviso de permiso. Dejar importación, pregunta diaria y últimos recuerdos después de la acción principal.
- [ ] **3.2 · S · Participantes.** Mostrar un resumen desplegable, permitir empezar sin identificarlos y añadirlos después. Verificar que la selección se conserva en el recuerdo correcto y no pasa a otra sesión por accidente.
- [ ] **3.3 · M · Controles durante la grabación.** Ordenar estado, duración, señal del micrófono, pausa, terminar, destacar, consultar y opciones adicionales. Separar visualmente el descarte y conservar su confirmación. Mostrar cada marca, permitir deshacerla y validar la minimización y el retorno.
- [ ] **3.4 · M · Calidad y recursos.** Comprobar qué plataformas exponen micrófono activo, nivel y almacenamiento disponible. Probar avisos discretos de silencio prolongado, volumen bajo y poco espacio. Evitar que interrumpan la conversación o se repitan constantemente. Comprobar auriculares Bluetooth y cambio de entrada.
- [ ] **3.5 · M · Notas con marca de tiempo.** Permitir anotar una fecha o un nombre sin detener la grabación. Conservar la nota al pausar, recuperar y abrir el recuerdo. Distinguir la anotación del testimonio original.
- [ ] **3.6 · M · Resumen tras guardar.** Tras 1.3 y 1.9, mostrar primero confirmación real, título, duración, participantes y reproducción. Indicar etapas de análisis y cuándo es seguro salir. Al terminar, sustituir explicaciones genéricas por resumen, personas, momentos, acontecimientos, dudas y preguntas. Ofrecer «Ver recuerdo» y «Grabar otra conversación».

**Prueba de uso.** Pedir a una persona que nunca haya utilizado Origins que empiece a grabar, destaque una frase, pause, reanude y encuentre el audio guardado. Registrar tiempo, pulsaciones y puntos en los que necesitó ayuda. Repetir con letra grande.

### Recuerdos y reproducción

- [ ] **3.7 · M · Organización.** Añadir orden por grabación o fecha histórica, agrupación por periodo o persona, favoritos, filtro por entrevistado y acceso a destacados. Distinguir fechas aproximadas o desconocidas. Mostrar el fragmento coincidente en las búsquedas. Incorporar estas opciones por separado y comprobar combinaciones con 1.1.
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
- [ ] **3.23 · S · Navegación inferior.** Conservar cuatro pestañas. En [el diseño de pestañas](../apps/mobile/src/app/%28tabs%29/_layout.tsx), revisar la altura que conserva el máximo medido. Subir y bajar la escala sin reiniciar y comprobar que las etiquetas se ajustan en móvil y tableta. Probar «Explorar» y «Preguntar» antes de decidir si renombrar «Archivo IA».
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

- [ ] **4.1 · L · Biblioteca y grabación.** En [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx) (642 líneas), extraer primero funciones puras de combinación de datos. Después separar persistencia y sincronización, grabación, voz y sesión según lo que ya exista. Mantener una interfaz compatible mientras se migran consumidores. Conservar cola de escrituras, protección frente a respuestas antiguas, revocación y separación de cuentas. Repetir 1.8 y 2.8.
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
| `npm run security:voice:mac` | Validar voz en el entorno macOS preparado según la documentación |

Para cambios en voz, consultar también [Plan Oye Origins](PLAN-OYE-ORIGINS.md) y [Audio compartido](FASE-0-AUDIO-COMPARTIDO.md). Para cambios de IA, revisar [costes y modelos](AUDITORIA-IA-ORIGINS.md). Las pruebas automatizadas no sustituyen las evidencias físicas de publicación.

<a id="bitacora"></a>
## Bitácora de ejecución

Una fila por entrega. Usar «pendiente», «en curso», «bloqueada», «verificada» o «aplazada». Si una propuesta se descarta, registrar el motivo y conservar su identificador.

| Fecha | Tarea | Estado | Cambio o decisión | Pruebas y evidencia | Siguiente paso |
| --- | --- | --- | --- | --- | --- |
| — | 1.1 | Pendiente | Separar fallos de trabajos activos | Preparar seis estados sintéticos | Comprobar grupos y totales |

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

**Primera sesión sugerida.** Completar 1.1 con los seis estados de prueba, comprobar el recuento y registrar el resultado. Continuar con 1.2 y 1.3 en entregas pequeñas. Abrir en paralelo la reproducción del riesgo de audio de 1.8 antes de modificar el guardado.
