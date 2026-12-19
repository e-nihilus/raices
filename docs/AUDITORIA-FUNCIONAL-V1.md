# Raíces · Auditoría funcional V1

> Actualización posterior · [Segunda entrega de fuentes, voces y respuestas del Archivo](FUENTES-Y-VOCES.md).

## Alcance y decisión de entrega

Revisión del código local y pruebas con datos sintéticos. No se consultaron la cuenta, la grabación, el archivo privado ni el despliegue. Los recuentos de cuatro recuerdos, 16 fichas, 158 botones y 76 personas y 51 vínculos son observaciones comunicadas. Deben verificarse contra la versión desplegada. Ningún cambio de esta entrega escribe datos históricos ni requiere migrar el esquema.

**Lectura de los resultados.** «Comprobado» significa observado en código. «Probado» indica un caso automatizado local. «Hipótesis» requiere datos o reproducción adicional. Los criterios describen el final de cada entrega, incluidos los puntos aún pendientes. Rutas relativas a S = apps/server/src, M = apps/mobile/src y P = packages/shared/src.

**Flujo actual.** M/state/LibraryProvider.tsx reúne biblioteca y estado local. S/app.ts autentica y acota por familia. S/worker.ts lee el audio, transcribe, pasa personas visibles y relaciones a la extracción y guarda el resultado con S/store.ts. S/ai.ts envía una grabación a Scribe con diarización y separa turnos, silencios mayores de dos segundos o intervalos superiores a treinta segundos. La descripción de fragmentos de diez minutos en ARQUITECTURA.md está desactualizada. P/index.ts define segmentos, afirmaciones, relaciones y eventos. Documentos tienen su propio circuito de revisión. La interfaz consume una proyección de estos datos, de modo que una detección, una ficha visible y una afirmación confirmada tienen recuentos distintos.

## Prioridad inmediata

### 1 · Rama familiar y fidelidad del resumen

- **Comprobado.** S/ai-evidence.ts comprueba la literalidad dentro de un segmento. S/verify-relationships.ts revisa propuestas con vínculo, no toda frase narrativa. El resumen recibía interpretación y certeza sin la cita. Un error anterior podía propagarse. La frase aportada a 00:52 sitúa al tío en la rama paterna de quien habla. Falta identificar la voz para proyectar esa rama en el árbol.
- **Hipótesis.** Corte entre el modificador y el nombre, omisión en la extracción, descarte de una propuesta o pérdida del matiz al resumir. Comparar en lectura el audio y los segmentos adyacentes, JSON de extracción, citas guardadas, vínculos y resumen. Si no existen respuestas intermedias, no atribuir el fallo a una etapa concreta.
- **Entregado.** S/ai.ts solicita conservar la rama aun con narrador desconocido, envía citas validadas e identificadores al resumen y usa extractos si pierde la cita «por parte de mi padre/madre». Probado con respuesta simulada. Es una protección limitada a esa fórmula. Puede acortar un resumen válido y no recupera una cita omitida.
- **Siguiente entrega.** Añadir referencias ordenadas a varios segmentos de la misma voz y validar cada tramo. Generar propuestas de revisión independientes para recuerdos antiguos. Depende de versiones de evidencia y del mapa de voces. Riesgo de unir turnos o convertir «mi tío» en hermano biológico.
- **Aceptación y pruebas.** Conservar ambas ramas, persona y dirección, sin declarar desconocida una rama explícita. Probar variantes materna, paterna, negación, corrección posterior, frase partida, dos narradores y cita inexistente. Comparar el resultado con el audio antes de aceptar una nueva versión.

### 2 · Identificación de hablantes

- **Comprobado.** S/ai.ts guarda etiquetas anónimas en segmentos. S/worker.ts no recibe la identidad por voz. El dictado de árbol en S/app.ts sí pide una persona. La referencia de cuenta de S/store.ts no demuestra quién habla. No se comprobó una asignación automática errónea al titular.
- **Entregado.** M/app/memory/[id].tsx, M/components/SpeakerReview.tsx y M/lib/speaker-review.ts permiten elegir y quitar una ficha por voz en Transcripción. Se muestra la perspectiva de expresiones simples. Es una simulación local mientras la pantalla está montada. Citas y relaciones quedan intactas. Probado el aislamiento entre etiquetas.
- **Siguiente entrega A.** En M/app/recording.tsx, interview.tsx y M/lib/api.ts recoger participantes opcionales antes o después. En S/schema.sql, supabase/migrations, S/app.ts y S/store.ts añadir participantes por conversación y asignaciones versionadas por conversación y etiqueta, con excepciones por segmento y autor de la revisión. Comprobar pertenencia a la familia en servidor. La lista de participantes no identifica una voz.
- **Entrega B.** Generar una vista de cambios de afirmaciones relativas desde la identidad confirmada. Permitir aceptar, retirar o sustituir. Depende del historial de correcciones. Riesgos de diarización mezclada, citas de terceros y fusiones de fichas.
- **Aceptación y pruebas.** Dos voces dicen «mi hermana» y obtienen propuestas distintas. Sin voz confirmada no hay vínculo. Probar reasignación parcial, cambio de cuenta, reapertura, mismo número de voz en otro recuerdo, otra familia, fusión y deshacer.

### 3 · Archivo IA

- **Comprobado.** M/app/(tabs)/archive.tsx buscaba el primer nombre por subcadena y devolvía el primer resumen relacionado o uno arbitrario si faltaba persona. No interpretaba el parentesco solicitado.
- **Entregado.** M/lib/archive-search.ts busca al enviar, sobre segmentos disponibles, nombres, alias, afirmaciones, vínculos y citas documentales. M/app/memory/[id].tsx presenta la fuente seleccionada y permite reproducir desde su inicio. Probados los dos tipos de pregunta con resumen falso y ausencia de evidencia. Se muestran extractos, sin síntesis generativa. El tiempo es del segmento, no de cada palabra. Una transcripción editada puede diferir del original.
- **Siguiente entrega.** Separar recuperación por intención y composición de respuesta. Resolver homónimos mediante pregunta previa. Devolver una frase breve por evidencia con identificador validado, estado y enlace al intervalo o página. Conservar versiones discrepantes juntas. Depende de 1, 2, 5 y 9. Riesgos de coincidencias por proximidad, negaciones, datos pendientes y latencia en bibliotecas grandes.
- **Aceptación y pruebas.** Responder la rama desde la perspectiva del narrador y la maternidad únicamente desde evidencia dirigida. Probar preguntas compuestas, alias, homónimos, discrepancias, documentos, fuente eliminada, pausa y salto a 00:52 en web y móvil. Abstenerse si falta evidencia. Medir que cada frase tenga una fuente existente de la familia.

## Integridad y revisión

### 4 · Identidades pendientes

- **Comprobado.** M/app/memory/[id].tsx recorría todas las fichas para cada mención. Diez por dieciséis permiten hasta 160 botones. S/person-identity.ts y S/store.ts ya generan candidatos, incluso por contexto parental.
- **Entregado y probado.** M/lib/archive-search.ts limita a tres candidatos del servidor, prioriza nombre o alias exactos y permite buscar otros. Se mantiene la creación y dejar pendiente sin actuar. Búsqueda acotada a doce resultados por texto.
- **Pendiente.** Puntuar por apellidos, apodos, edad compatible con fecha conocida, parentesco dirigido, pareja, hijos y contexto citado. Mostrar razones y conflictos. Depende de 6 y 7. Una coincidencia de apellido o edad aproximada puede fusionar homónimos. No fusionar por puntuación.
- **Aceptación y pruebas.** Diez pendientes muestran como máximo treinta sugerencias iniciales. Probar cero candidatos, búsqueda por alias, dos nombres iguales, candidato fuera de lista, alta y reapertura pendiente. Medir acierto entre los tres primeros en casos revisados.

### 5 · Correcciones y originales

- **Comprobado.** M/app/memory/[id].tsx inicializa la sustitución amplia activada. S/app.ts y S/family-correction.ts pueden modificar segmentos, citas, nombres y texto documental de toda la familia. Una edición de interpretación sigue otra ruta. No asumir que el texto actual es la primera transcripción.
- **Entrega A antes de ampliar escrituras.** Conservar instantáneas inmutables de fuentes disponibles y crear revisiones con autor, motivo, versión previa y valores propuestos. En P/index.ts y S/app.ts definir fragmento por defecto, conversación, persona por ID, recuerdos seleccionados o biblioteca. Calcular en servidor una vista previa con diferencias, número de filas y conflictos. No cambiar el comportamiento histórico sin probar compatibilidad de clientes.
- **Entrega B.** Aplicar la selección en transacción con control de versión. Historial y deshacer mediante revisión inversa que respeta ediciones posteriores. Depende de la copia verificada y claves de evidencia. Riesgos de reemplazar homónimos, invalidar citas y perder cambios concurrentes.
- **Aceptación y pruebas.** Probar los cinco alcances, cancelar, doble envío, conflicto concurrente, dos familias y restauración. Verificar bytes y citas de origen invariables. Marcar los originales históricos irrecuperables como tales.

### 6 · Familias complejas

- **Probado.** P/family-graph.ts separa pareja de progenitores. Con A pareja de B, A padre de C y D madre de C, C tiene a A y D como progenitores. No se reprodujo una maternidad de B. El grafo marca como ambiguos ciertos conjuntos de más de dos progenitores o roles repetidos.
- **Propuesta.** En P/index.ts, family-rules.ts, family-graph.ts y M/components/family-layout.ts distinguir filiación declarada, tipo de vínculo y vigencia de pareja. Mostrar sucesivas parejas y descendencia por vínculo documentado. Depende de afirmaciones versionadas. Riesgo de confundir falta de datos con medio parentesco o exclusión de modelos familiares.
- **Aceptación y pruebas.** Mantener los tres vínculos del caso de control. Probar exparejas, hijos de distintas uniones, filiación adoptiva, medios hermanos explícitos, ciclos y un único progenitor conocido. Inspección visual del trazado y etiquetas.

### 7 · Fuentes por persona

- **Comprobado.** M/app/person/[id].tsx reúne conversaciones por persona de la afirmación o evento y filtra documentos por confirmación. Puede faltar el otro extremo de una relación de audio o quien narra.
- **Propuesta.** S/store.ts y P/index.ts deben proyectar participaciones con rol de narrador, mención, protagonista o vínculo indirecto, fuente y estado. Unir por ID de evidencia y mantener todos los roles. Depende de 2 y 9. Riesgos de doble cómputo y exposición de propuestas como hechos.
- **Aceptación y pruebas.** Abrir cada fuente desde ambas fichas, filtrar por rol y separar pendientes. Probar una persona con dos roles, una relación sin evento y una fusión sin pérdida de referencias.

### 8 · Documentos y objetos

- **Comprobado.** S/document-ai.ts, documents.ts, document-review.ts y store.ts separan extracción, candidatos y visibilidad. M/app/document/[id].tsx ya ofrece original privado, texto y revisión. La diferencia de conteos por sí sola no acredita pérdida. M/app/relic.tsx incorpora «Objeto familiar».
- **Hipótesis y diagnóstico.** Para el documento comunicado, comparar en lectura por clave local las menciones y relaciones extraídas con las validadas, las agrupaciones por ficha, las decisiones y la proyección visible. Verificar errores de lectura, duplicados y propuestas rechazadas. Las 16 fichas son de toda la familia. No importar en bloque las 76 detecciones.
- **Propuesta.** Mostrar por separado original, texto, personas, relaciones, coincidencias, duplicados, incorporados, pendientes y contradicciones. Cada detección tendrá un destino o motivo de exclusión. Depende de 4, 7 y 9. Riesgos de duplicar fichas y confundir mención con persona única.
- **Aceptación y pruebas.** Documento sintético con 76 menciones, 51 vínculos y árbol inicial de 16. Conciliar claves en cada paso, repetir sin duplicar, rechazar un homónimo, comprobar acceso privado y apertura del objeto.

### 9 · Evidencias e investigación

- **Comprobado.** P/index.ts mezcla estados de certeza y revisión. S/ai.ts busca enlaces externos y M/app/person/[id].tsx presenta resultados. Una URL o una repetición del mismo relato no demuestra independencia.
- **Propuesta.** En S/schema.sql, S/store.ts y P/index.ts separar origen (testimonio o documento), razonamiento (directo, inferencia o hipótesis), revisión (pendiente o validada) y acuerdos o contradicciones entre evidencias. Conservar procedencia común. Aislar propuestas externas hasta revisión explícita. Depende de 5 y del control de acceso. Riesgos de citas circulares, homónimos y envío de datos privados.
- **Aceptación y pruebas.** Dos copias de una fuente no corroboran. Dos fuentes independientes pueden apoyar la misma afirmación. Probar versiones opuestas, enlaces inválidos y búsqueda sin cambios en personas ni parentescos.

### 10 · Uso y accesibilidad

- **Comprobado y ajustado.** M/app/(tabs)/index.tsx tenía modos dentro de un menú y una pregunta fija. Ahora indica Escuchar y Entrevistar y rota menciones pendientes al montar por día. M/app/settings.tsx y archive.tsx evitan mensajes de alta o procesamiento improcedentes.
- **Propuesta.** Mostrar ambas opciones sin abrir menú, conservar la paleta y ampliar preguntas según lagunas revisables. En M/components/ui.tsx validar controles de al menos 48 puntos, contraste, foco, escalado y lectura en voz alta. Depende de estados de sesión y revisión. Riesgos de truncado, sugerencias delicadas y gestos difíciles.
- **Aceptación y pruebas.** Probar sesión activa, local, demostración, biblioteca vacía y procesada, texto al 200 %, teclado, VoiceOver y TalkBack. Verificar ambos modos con personas mayores antes de extender cambios de diseño.

## 11 · Orden de entregas y evolución

Cada fila se valida por separado. La primera columna identifica el orden recomendado, no compromisos de calendario.

| Paso | Alcance | Condición de salida |
| --- | --- | --- |
| 0 | Cambios locales de esta revisión | Suite, tipos y lint. Antes de publicar, probar audio, navegación y pantallas con datos sintéticos |
| 1 | Diagnóstico de segmentos y citas, conservación de originales | Comparación de solo lectura y restauración ensayada |
| 2 | Participantes y atribución persistente | Dos voces independientes, reversión y aislamiento por familia |
| 3 | Verificación de rama y respuesta específica | Citas navegables y abstención ante ambigüedad |
| 4 | Historial, vista previa y luego aplicación por alcance | Deshacer sin sobrescribir cambios ajenos |
| 5 | Clasificación de evidencia, fichas y candidatos | Trazabilidad de ambos extremos y revisión humana |
| 6 | Conciliación documental y familias complejas | Conteos explicables y grafo validado |
| 7 | Accesibilidad y experiencia | Pruebas de uso y regresión en web y móvil |

**Migración compatible.** Antes de cualquier escritura de migración, exportar base y objetos privados coordinados, con manifiesto, recuentos por familia y sumas de comprobación. Cifrar, restringir acceso y ensayar restauración aislada. Añadir tablas opcionales en SQLite y PostgreSQL, políticas por familia y lectura compatible con clientes antiguos. Simular la carga histórica por lotes idempotentes, contrastar referencias huérfanas y recuentos y activar gradualmente. Ante discrepancia detener escrituras nuevas, volver al lector anterior y conservar revisiones. Nunca reconstruir desde resúmenes ni sobrescribir originales. No se ha ejecutado esta migración.

**Roadmap posterior.** Son propuestas. La dependencia común es una proyección verificable de fuentes, tiempos y permisos.

| Función | Base y dependencia | Riesgo y prueba de aceptación |
| --- | --- | --- |
| Cronología global | S/store.ts y eventos de 7 | Ordenar intervalos sin inventar fechas y mostrar versiones en conflicto |
| Camino de parentesco | P/family-graph.ts tras 6 | Probar rutas alternativas, ciclos y personas sin conexión |
| Árbol desde cualquier familiar | M/components/FamilyTreeMap.tsx tras 6 | Cambiar foco sin modificar relaciones ni referencia de cuenta |
| Historias reconstruidas | S/ai.ts tras 3 y 9 | Revisar cita por frase y detectar invenciones o contradicciones omitidas |
| Mapa familiar | Eventos con lugar revisado en P/index.ts | Desambiguar topónimos y ocultar ubicaciones sensibles |
| Investigación histórica automática | S/ai.ts tras 9 | Revisar propuestas externas sin altas automáticas ni consultas privadas no autorizadas |
| Libro exportable | M/app/person/[id].tsx y cronología | Validar permisos, exclusiones, referencias y paginación antes de exportar |

**Verificación local.** Ejecutar npm test, npm run typecheck y npm run lint. Las regresiones nuevas están en apps/server/test/archive-quality.test.ts. Los dobles de proveedor prueban contratos y respuestas de reserva. No miden la precisión del proveedor real.
