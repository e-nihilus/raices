# Origins · Estado de la auditoría funcional V1

**Marca en local.** Origins conserva los identificadores técnicos, las sesiones y el almacenamiento. Véase la [auditoría de IA y costes](AUDITORIA-IA-ORIGINS.md). La fase 7 continúa pendiente.

**Producción al 19 de diciembre de 2026** · [Aplicación en producción](https://raices-drab.vercel.app) · Web `c2cd727` · API `4f336cb`

**Fases 3 a 5 y apartados 6.1 a 6.3 implementados en local. El apartado 6.4 sigue abierto.** Las fases 1 y 2 siguen en producción. La versión local incorpora revisión de resúmenes, participantes, correcciones de voz por fragmento, nuevas consultas, correcciones reversibles, revisión de evidencias, modelos familiares ampliados y fichas con fuentes vinculadas. Se ha preparado una propuesta para «Más familia». El resumen real, las voces y el árbol siguen intactos.

Antes de publicar, renovar y verificar el respaldo y aplicar en orden 202612190003, 202612190004 y [202612190005](../supabase/migrations/202612190005_document_research.sql). La fase 5 utiliza los datos existentes. La fase 7 sigue pendiente.

## Estado de los 11 puntos originales

| Punto | Qué está resuelto o comprobado | Qué falta | Fase pendiente |
|---|---|---|---|
| 1. Extracción | Se localizó la pérdida de contexto en la extracción guardada. Hay una protección para nuevas extracciones y propuestas con cita e historial. | Publicar la revisión y decidir si se acepta el cambio histórico. | 3 · publicación |
| 2. Archivo IA | Consulta parentescos, fechas, lugares y sucesos, pide aclaraciones y separa versiones con fuentes. | Publicar la ampliación. Las formulaciones no reconocidas siguen ofreciendo fragmentos. | 3 · publicación |
| 3. Hablantes | Participantes antes y después, voz por conversación o fragmento y vista previa de la perspectiva. | Publicar los controles y validar en dispositivos nativos. | 3 · publicación |
| 4. Identidades | Hasta tres sugerencias iniciales con razones y conflictos. Búsqueda, alta, aplazamiento y confirmación de identidad. | Publicar y evaluar con más familias. | 5 · publicación |
| 5. Correcciones | Cinco alcances, originales protegidos, vista previa, historial y deshacer con control de conflictos. | Publicar y probar en dispositivos nativos. | 4 · publicación |
| 6. Familias complejas | Parejas, exparejas, hijos de distintas relaciones, medios hermanos y adopción. Caso de control verificado en Chrome. | Publicar y comprobar en dispositivos nativos. | 5 · publicación |
| 7. Fichas y fuentes | Cuatro roles, citas y acontecimientos desde ambos extremos de una relación. | Publicar y validar la navegación en dispositivos nativos. | 5 · publicación |
| 8. Documentos | Desglose de 127 propuestas, motivos, coincidencias y posibles duplicados. | Contrastar el original y decidir las identidades en familia. | 6 · publicación |
| 9. Evidencias e investigación | Cada referencia externa conserva procedencia y decisiones. Aceptarla requiere evidencia confirmada. | Publicar y validar con el proveedor real. | 4 y 6 · publicación |
| 10. Experiencia | Modos visibles, pregunta adaptada y controles web probados con texto ampliado. | Completar pruebas nativas y con personas mayores. | 6.4 |
| 11. Futuras funcionalidades | Se preparó el plan de las siete funcionalidades. | Desarrollarlas tras validar la calidad de la información. | 7 |

## Trabajo realizado

### Fase 1 · Diagnóstico y primeras mejoras

- [x] **Extracción.** Se comprobó que el resumen recibía interpretaciones sin citas. Ahora recibe también citas validadas e identificadores de segmento. Si omite una cita con «por parte de mi padre/madre», puede recurrir a extractos literales. Esta protección depende de que la extracción haya conservado la cita.
- [x] **Archivo IA.** Se sustituyó la selección del primer resumen coincidente por una búsqueda en transcripciones, personas, alias, vínculos y citas documentales. Las preguntas compatibles reciben una respuesta específica. Las demás pueden devolver solo fragmentos.
- [x] **Identidades.** La pantalla recorría todas las fichas para cada mención. Ahora prioriza coincidencias de nombre o apodo entre los candidatos del servidor. Con diez pendientes se muestran como máximo 30 sugerencias iniciales. Se puede buscar a otra persona, crearla o dejar la decisión pendiente.
- [x] **Familias complejas.** Una prueba anónima equivalente al caso original verifica que la pareja del padre no adquiere automáticamente la maternidad.
- [x] **Interfaz.** Se mantuvo la estética, se cambiaron las etiquetas a «Escuchar» y «Entrevistar», se incorporaron preguntas sobre personas pendientes y se corrigieron mensajes para quienes ya tienen cuenta o recuerdos. Se añadió la categoría «Objeto familiar».

### Fase 2 · Conservación, voces, respuestas y despliegue

- [x] **Fuentes protegidas.** Se conservaron 24 segmentos, 18 afirmaciones de audio, un texto documental y 16 afirmaciones documentales. La interfaz permite comparar el texto corregido con el conservado. Para material anterior a la migración se guarda la versión disponible en esa fecha. Las ediciones previas ya perdidas no se pueden reconstruir con esta copia.
- [x] **Voces persistentes.** En **Recuerdo → Transcripción** se identifica cada voz detectada. La asignación sobrevive a la recarga, se puede retirar y se limita a ese recuerdo. Las expresiones relativas se interpretan desde la voz elegida sin atribuirla automáticamente al titular ni modificar el árbol.
- [x] **Citas navegables.** Cada parte de una pregunta doble conserva sus fuentes. Se puede abrir el documento o escuchar el audio desde el inicio del segmento. Se corrigió el salto al minuto cuando el audio privado aún se está cargando.
- [x] **Despliegue.** Se creó y restauró una copia cifrada, se ensayó la migración dos veces y se aplicó en producción dentro de una transacción. Tras retirar las pruebas temporales, coincidieron las huellas de las 33 tablas, una vista y los ocho archivos originales.

#### Resultados que se comprobaron

| Consulta en la copia real | Respuesta obtenida | Inicio del fragmento |
|---|---|---|
| ¿De qué rama es Dani? | Rama paterna de quien habla. | 00:52,9 |
| ¿Quién es la madre de Luna? | Según el testimonio, Estrella. | 00:40,3 |

En Chrome contra producción se usó una cuenta temporal con ejemplos anónimos. Se comprobaron la conservación del texto, las respuestas, el salto y avance del audio, la persistencia de la voz y su retirada. Pasaron 108 pruebas locales y las [comprobaciones de GitHub Actions](https://github.com/e-nihilus/raices/actions/runs/50543242457). Quedan por validar los dispositivos nativos y la precisión del proveedor con nuevas grabaciones.

#### Qué significan los recuentos

La **biblioteca auditada** conserva cuatro recuerdos, 16 personas visibles y 19 vínculos visibles. Otros 10 registros de personas estaban pendientes en conversaciones y 76 en el documento. Se verificó el estado de esos registros. Aún hay que revisar si representan personas distintas o coinciden con fichas existentes.

El **conjunto de producción** incluía dos espacios familiares, siete recuerdos, 102 registros de personas y un documento. Las 17 relaciones de audio, nueve manuales y 51 documentales son registros de origen que pueden coincidir entre sí. Sumarlas no permite calcular el número de vínculos únicos confirmados.

### Fase 3 · Extracción, voces y Archivo IA

**Estado** — Desarrollo y validación local completados. Pendiente de publicación.

- [x] **3.1 · Origen del error.** Se escuchó el audio de la copia aislada y se cotejaron los segmentos contiguos, la extracción, las afirmaciones y el resumen. El segmento de 00:52,9 a 01:03,32 incluye la rama y el nombre juntos. La cita guardada se redujo a «mi tío Dani». Su interpretación ya decía que la rama era desconocida y el resumen propagó esa afirmación. Se descarta el corte entre segmentos. Sin la respuesta del proveedor anterior a la validación no es posible distinguir en qué paso interno se recortó la cita.
- [x] **3.2 · Propuesta de resumen.** En **Recuerdo → Resumen**, comparar el pasaje actual con «Dani es tío de quien habla por la rama paterna» y escuchar la fuente antes de aceptar. La aceptación verifica otra vez el texto y su cita, conserva el resumen anterior y registra autor, fecha y evidencia. El resto del resumen, la extracción guardada y el árbol permanecen intactos. Para nuevas extracciones se recupera el contexto de rama explícito cuando una cita abreviada pierde ese dato en una afirmación individual compatible. Los casos ambiguos quedan para revisión.
- [x] **3.3 · Participantes y voces.** Elegir participantes en la pantalla de grabación o en el resumen del recuerdo. La selección acompaña a audios, importaciones y entrevistas. En **Transcripción**, revisar el antes y el después de una voz completa o de un solo fragmento. Es posible dejar ese tramo sin identificar o volver a la voz general. La ficha y el Archivo usan la atribución efectiva. Ser participante no identifica una voz. Las propuestas relativas no crean parentescos.
- [x] **3.4 · Archivo IA.** Se añadieron preguntas sobre hermanos, tíos, abuelos, primos, hijos, sobrinos, parejas y cónyuges. Se pueden consultar fechas y lugares de nacimiento, fallecimiento, matrimonio, mudanza, residencia, trabajo, estudios y emigración. También se admiten preguntas como «¿Qué ocurrió en 1952?» y «¿Qué acontecimientos hay de Ivo?». El Archivo permite elegir entre homónimos, muestra versiones distintas con sus citas y se abstiene si falta evidencia suficiente.

**Pruebas de cierre**

| Comprobación | Resultado |
|---|---|
| Copia aislada de PostgreSQL | Se aplicó la migración de fase 3 dos veces y se verificó el contenido de las 33 tablas y la vista originales. El sistema propuso la corrección sin aceptarla. Las consultas de la auditoría conservaron las citas de 00:52,9 y 00:40,3. |
| Regresiones anónimas | 113 pruebas locales superadas en total. Incluyen dos narradores que dicen «mi hermana», ramas paterna y materna, cita partida, excepción de voz, negación, homónimos, testimonios distintos, ausencia de evidencia, revisión desactualizada y aislamiento por familia. |
| Chrome local | Con datos ficticios se comprobó la selección de participantes, la elección de homónimo, la revisión del resumen, el historial y la persistencia de una excepción de voz tras recargar. |
| Compilación | TypeScript, lint y exportación web superados. |

**Límites y siguiente entrega.** Las respuestas se basan en construcciones explícitas en español y citas verificables. No se midió la precisión de nuevas llamadas al proveedor ni se probaron iOS y Android nativos. El historial de propuestas de resumen aceptadas se complementa con el registro familiar de la fase 4.

**Publicación pendiente.** Renovar y verificar la copia de base y archivos. Aplicar la [migración aditiva de fase 3](../supabase/migrations/202612190003_conversation_review.sql) en una transacción antes de actualizar la API y la web. Crea tablas de participantes, excepciones de voz e historial sin modificar registros anteriores. Comparar contenido y permisos tras el despliegue. Mantener la revisión de «Más familia» como decisión explícita del usuario.

### Fase 4 · Correcciones reversibles y calidad de la evidencia

- [x] **4.1.** Elegir entre fragmento, conversación, persona, selección de recuerdos o biblioteca completa. Empezar por el alcance más pequeño y mostrar registros afectados, diferencias y conflictos antes de guardar.
- [x] **4.2.** Registrar autor, fecha, motivo y versiones. Permitir cancelar y deshacer sin eliminar cambios posteriores de otra persona.
- [x] **4.3.** Distinguir testimonio familiar, fuente documental, corroboración independiente, inferencia, hipótesis, contradicción e información pendiente. Conservar la procedencia común de fuentes repetidas.

**Cómo usarlo.** En un recuerdo procesado, «Corregir texto o dato» empieza por el fragmento abierto o el primero. Busca palabras completas respetando mayúsculas y acentos. «Solo interpretación» limita los cambios a los datos interpretados, resúmenes y eventos del alcance. «Persona» utiliza la ficha y las afirmaciones atribuidas a ella, con citas localizables de forma única. La biblioteca completa incluye documentos. Para editar una cita individual y su interpretación se usa «Editar textos» en la afirmación.

**Historial y límites.** La vista previa muestra el texto anterior y el propuesto. Al confirmar se exige un motivo y se vuelve a calcular el cambio. Cada versión pertenece a una familia. Deshacer crea otra versión y se bloquea si afecta a ediciones posteriores incompatibles. Desde recuerdos y documentos se accede al historial de correcciones. También recoge cambios de nombre, título, revisiones de afirmaciones de audio y propuestas de resumen aceptadas desde esta entrega. Las asignaciones de voz, fusiones y eliminaciones siguen sus propios flujos. Al eliminar una fuente se retira el detalle de las versiones que la contienen. Las dos rutas antiguas de sustitución masiva requieren actualizar la aplicación.

**Calidad de las evidencias.** En «Valorar evidencia» la familia identifica el hecho común y la procedencia. Conviene distinguir homónimos e incluir fechas en el hecho. Solo se cuentan los datos explícitos revisados con cita literal conservada. Una grabación, un texto de origen idéntico, una cita repetida o una procedencia común agrupan copias. Se muestran las fuentes relacionadas y la corroboración a partir de dos orígenes independientes. Las paráfrasis de un mismo relato requieren que se indique su origen común. El Archivo IA evita afirmar como seguros los datos marcados como hipótesis, inferencias, contradicciones, revisiones pendientes explícitas o valoraciones desactualizadas. Valorar una fuente no modifica el árbol.

**Pruebas de cierre**

| Comprobación | Resultado |
|---|---|
| Copia aislada de PostgreSQL | Se restauró el respaldo `raices-2026-12-19T21-32-46-413Z` y se verificaron los 8 archivos. Tras aplicar dos veces la migración de fase 4 y tras corregir y deshacer un fragmento, coincidieron los recuentos y huellas de las 33 tablas y la vista originales. |
| API y datos | 114 pruebas superadas en total. Los cinco alcances se aplicaron y deshicieron en dos familias aisladas. Se comprobaron los originales, el rechazo de una edición concurrente, la protección de cambios posteriores, los duplicados y la abstención del Archivo IA ante una hipótesis. |
| Chrome local | Con datos ficticios se probó previsualizar, cancelar, confirmar, deshacer desde el historial y conservar la valoración de una fuente tras recargar. |
| Compilación | TypeScript, lint y exportación web superados. iOS y Android nativos pendientes de validación. |

**Publicación pendiente.** Renovar y verificar el respaldo antes de desplegar. Tras la migración de fase 3, aplicar la [migración aditiva de fase 4](../supabase/migrations/202612190004_corrections.sql) en una transacción. Crea el historial familiar y las valoraciones de evidencias. Publicar API y web de forma coordinada y comparar de nuevo los datos y permisos. Producción permanece sin cambios en esta entrega.

### Fase 5 · Identidades, modelos familiares y fichas

- [x] **5.1.** Diferenciar parejas actuales y anteriores, hijos de distintas relaciones, medios hermanos y otras filiaciones. Revisar el trazado del árbol y cómo se muestran los datos incompletos.
- [x] **5.2.** Clasificar cada participación como narrador, persona mencionada, protagonista o persona relacionada indirectamente. Recuperar recuerdos, documentos, afirmaciones y acontecimientos desde ambos extremos de una relación.
- [x] **5.3.** Mejorar las sugerencias con nombre, apellidos, apodos, parentesco, edad compatible, pareja, hijos, contexto y relaciones existentes. Explicar coincidencias y conflictos sin fusionar automáticamente.

**Árbol familiar.** «Añadir familiar directo» ofrece exparejas, medios hermanos y filiaciones adoptivas. Una pareja solo comparte los hijos que se indiquen expresamente. Para un medio hermano se puede identificar un progenitor común o dejarlo pendiente. La línea discontinua marrón identifica una expareja. «Ver vínculos y filiaciones» desglosa los progenitores de cada hijo y señala si solo consta uno. El dictado y la extracción admiten las nuevas categorías cuando la cita las respalda.

**Caso de control.** Francisco y Julia están unidos por el corazón. La línea de Luna parte de Francisco y Estrella. Julia no figura como progenitora de Luna. [Ver captura de la prueba en Chrome](arbol-fase-5.png).

**Fichas.** «Fuentes» reúne recuerdos y documentos, permite abrir el fragmento o la cita y muestra el estado de revisión. «Historia» ordena los acontecimientos por año. Los roles pueden coincidir. La voz asignada al fragmento indica quién narra. Las menciones se obtienen de las referencias a la persona y de nombres completos inequívocos. Los protagonistas son las personas vinculadas al acontecimiento. El otro extremo de una relación puede consultar la información indirecta a través de la cita común. Los datos documentales pendientes conservan su estado.

**Identidades.** Las sugerencias se ordenan con las señales disponibles de nombre, apellidos, apodos, parentescos, pareja, hijos, años de nacimiento, lugares y personas presentes en los acontecimientos. Se muestran los motivos y los conflictos. Hay tres resultados iniciales como máximo, búsqueda, más coincidencias, alta de una ficha distinta y opción de aplazar. La puntuación nunca fusiona fichas. Para nuevas extracciones se mantiene la reutilización de una ficha única por nombre completo exacto. En audio también se admite un apodo registrado y único cuando la cita identifica al familiar y confirma un vínculo previo. Los años de nacimiento incompatibles de acontecimientos individuales requieren revisión. La fusión se bloquea si un documento, incluso pendiente, relaciona entre sí a las dos personas.

**Pruebas de cierre**

| Comprobación | Resultado |
|---|---|
| Regresiones | 119 pruebas superadas. Se verificaron los hogares con varias relaciones, los límites de inferencia, los homónimos, los conflictos de edad, la navegación y la conservación de originales, citas y eventos tras una fusión. |
| Chrome local | Se comprobó el caso de cuatro fichas, el alta de una expareja y un árbol ampliado con adopción y medios hermanos. Se probaron tres sugerencias iniciales, ampliación, aplazamiento, búsqueda, cancelación, confirmación y acceso al mismo fragmento desde ambas fichas. |
| Copia aislada | Se restauró el respaldo de la fase 4 y se comprobaron 16 fichas de dos familias. Se verificaron el trazado, el límite inicial y la recuperación de citas desde ambos extremos visibles. Coincidieron los recuentos y huellas de las 33 tablas y la vista originales. Se verificaron los 8 archivos. |
| Compilación | TypeScript, lint y exportación web superados. |

**Límites y publicación.** El árbol conserva el máximo de dos progenitores por persona, incluida la filiación adoptiva. No se ha medido la precisión del proveedor de IA con nuevas grabaciones ni se han probado iOS y Android nativos. Esta fase se validó localmente. Antes de publicar las fases 3 a 5, renovar y verificar el respaldo y aplicar en orden las migraciones 3 y 4. La fase 5 no añade tablas ni reescribe el archivo histórico.

### Fase 6 · Documentos, investigación y accesibilidad

- [x] **6.1.** [Revisión individual de IMG_3795](REVISION-IMG-3795.md). La vista incluye original, texto, personas, vínculos y citas. Permite buscar por nombre o código y filtrar coincidencias, posibles duplicados, incorporaciones, pendientes, exclusiones y contradicciones. Conserva el nombre detectado al vincular una ficha. En documentos anteriores se parte del nombre disponible al migrar. Las propuestas descartadas antes de guardar en versiones anteriores no se pueden reconstruir.
- [x] **6.2.** Cada referencia externa queda pendiente con consulta, fecha, título y enlace. Aceptarla exige una decisión motivada y una cita confirmada de la persona. Las revisiones se conservan y se comprueba la vigencia de la evidencia. La búsqueda y la aceptación no crean vínculos en el árbol.
- [x] **6.3.** Los dos modos de grabación están visibles en Inicio. La pregunta diaria rota entre personas, fechas, lugares y parentescos según los datos que faltan.
- [ ] **6.4.** Validación web parcial. Quedan las pruebas nativas y las sesiones con personas mayores.

**Conservación.** En una restauración aislada del respaldo del 19 de diciembre se aplicó dos veces la migración 005. Se comprobaron los recuentos y huellas de 34 conjuntos de datos y la integridad y referencias de 8 archivos. La segunda revisión devolvió las mismas 76 personas y 51 relaciones, todas pendientes con motivo. Las 16 citas aparecen en el texto. En 48 vínculos falta al menos un nombre completo en su cita. La revisión automática no sustituye el cotejo visual con el original. Producción sin cambios.

**Pruebas locales.** Pasaron 123 pruebas, incluidas las [pruebas de fase 6](../apps/server/test/phase6.test.ts), la comprobación de tipos, el análisis estático y la exportación web. Con datos ficticios se repitieron vinculación y confirmación sin duplicar fichas. Se probó la investigación con proveedor simulado, incluida la pérdida de vigencia de una evidencia.

**Accesibilidad web.** En Chrome a 430 × 860 se duplicaron tamaño e interlineado del texto de Inicio y Documento. Se corrigió el recorte de las pestañas. En las vistas probadas se comprobaron desbordamientos y botones habilitados de al menos 44 × 44 píxeles. Se verificaron foco visible, Tab, Mayús+Tab, Enter y espacio al elegir modo. Los cinco colores principales de texto superan 4,5 a 1 sobre blanco, fondo general, suave, menta y melocotón. Quedan fuera de esta medición otras combinaciones y estados.

**Para cerrar 6.4**, probar con personas mayores en web, iOS con VoiceOver y Android con TalkBack. Utilizar datos ficticios, ampliar el texto al 200 % y pedir que elijan ambos modos, graben y recuperen un recuerdo, abran una cita y revisen una propuesta externa. Comprobar orden del foco, anuncio de modo y estado, lectura de etiquetas, contraste y activación sin ayuda. Registrar por plataforma los bloqueos, la ayuda necesaria y el resultado al repetir cada tarea.

## Trabajo pendiente por fases

### Fase 7 · Funcionalidades futuras

El plan solicitado está preparado. Cada fila propone una entrega independiente una vez validadas sus dependencias.

| Orden propuesto | Funcionalidad | Condición de aceptación |
|---|---|---|
| 7.1 | Cronología familiar global | Ordena fechas aproximadas y conserva versiones incompatibles. |
| 7.2 | Camino de parentesco entre dos personas | Explica cada vínculo y avisa si no hay una ruta documentada. |
| 7.3 | Árbol centrado desde cualquier familiar | Cambia el foco sin alterar datos ni la persona de referencia. |
| 7.4 | Historias reconstruidas automáticamente | Permite revisar las fuentes de cada afirmación y señala lagunas. |
| 7.5 | Mapa familiar | Distingue lugares homónimos y protege ubicaciones sensibles. |
| 7.6 | Investigación histórica automática | Produce candidatos revisables con procedencia y permisos. |
| 7.7 | Libro familiar exportable | Respeta permisos, exclusiones y referencias en la exportación. |

## Referencias para continuar

- [Auditoría técnica V1](AUDITORIA-FUNCIONAL-V1.md) — causas, hipótesis, archivos afectados, dependencias, riesgos y pruebas por incidencia. Describe el diagnóstico inicial.
- [Fuentes y voces](FUENTES-Y-VOCES.md) — funcionamiento, límites y procedimiento de migración.
- [Migración aplicada](../supabase/migrations/202612190002_sources_speakers.sql) y [verificador de copias](../scripts/verify-raices-backup.mjs).
- [Pruebas de la fase 3](../apps/server/test/phase3.test.ts), [revisión en servidor](../apps/server/src/conversation-review.ts) y [validación de rama](../apps/server/src/branch-evidence.ts).
- [Pruebas de la fase 4](../apps/server/test/phase4.test.ts), [correcciones](../apps/server/src/corrections.ts) y [agrupación de evidencias](../apps/server/src/evidence.ts).
- [Pruebas de la fase 5](../apps/server/test/phase5.test.ts), [sugerencias de identidad](../packages/shared/src/identity.ts), [árbol familiar](../packages/shared/src/family-graph.ts) y [fuentes de cada ficha](../apps/mobile/src/lib/person-archive.ts).
- [Pruebas de Archivo IA](../apps/server/test/archive-quality.test.ts) y [pruebas de fuentes y hablantes](../apps/server/test/sources-speakers.test.ts).

Para futuras migraciones, renovar el respaldo de base y archivos, ensayar la restauración y comparar contenido antes y después. La copia y la clave del último despliegue están separadas en el mismo Mac. Queda pendiente disponer de una copia independiente del dispositivo.
