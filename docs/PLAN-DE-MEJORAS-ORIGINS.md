# Origins · Plan de mejoras por fases

**M6 en pruebas locales con datos ficticios · Pendientes las validaciones reales de M0, M1, M5 y M6 · Actualizado el 20 de diciembre de 2026**  
Basado en la [auditoría de IA de Origins](AUDITORIA-IA-ORIGINS.md) y el [estado de las entregas V1](ESTADO-Y-FASES-V1.md).

## Qué conviene hacer primero

**La prioridad inmediata es comprobar que las familias pueden usar lo ya construido.** Queda revisar la atribución de voces y contrastar el consumo real de M1. M5 añade tres pilotos a las mejoras de M2 a M4. Antes de decidir su publicación quedan por contrastar la custodia con una familia, la lectura de manuscritos reales y la experiencia de entrevista con personas mayores. M6 permite ensayar la investigación histórica y la revisión de coincidencias sin conectar archivos externos ni captar voces.

Hay tres razones para este orden.

- El último estado documentado sitúa las fases 1 y 2 en producción. Las fases 3 a 5, los apartados 6.1 a 6.3 y la marca Origins están en local. Sigue abierta la validación de accesibilidad 6.4.
- En [IMG_3795](REVISION-IMG-3795.md) se localizaron las 16 citas en el texto, pero en 48 de 51 vínculos faltaba algún nombre completo en la cita. Esto justifica mejorar el acceso al contexto antes de generar más historias. Es un caso de prueba, no una tasa de error general.
- Archivo IA responde localmente sin coste de modelo por pregunta. Una entrevista puede transcribir las respuestas por separado y otra vez al guardar. Conviene medir el gasto real antes de contratar más servicios.

## Orden de inversión

Las fases **M0–M6** identifican este plan y permiten mantener la numeración de V1. La prioridad depende primero del daño que se evita y de las dependencias. Entre mejoras de utilidad comparable se adelanta la de menor dificultad y coste. Las fases opcionales pueden aprobarse por separado.

| Orden | Resultado | Prioridad | Dificultad | Jornadas | Desarrollo a 400 USD/día |
|---|---|---|---|---:|---:|
| M0 | Accesibilidad y preparación de la entrega | Crítica | Media | 4–8 | 1.600–3.200 USD |
| M1 | Menos errores de atribución y reprocesamiento medible | Crítica | Media | 13–25 | 5.200–10.000 USD |
| M2 | Preguntas útiles, cronologías y mejor búsqueda | Alta | Baja–media | 17–34 | 6.800–13.600 USD |
| M3 | Documentos y parentescos verificables | Alta | Alta | 30–61 | 12.000–24.400 USD |
| M4 | Perfiles, clips, biografías y fotografías | Media | Media | 25–52 | 10.000–20.800 USD |
| M5 | Custodia familiar, manuscritos y entrevista natural | Media, por demanda | Alta | 39–80 | 15.600–32.000 USD |
| M6 | Pilotos de investigación histórica y reconocimiento vocal | Condicionada | Muy alta | 50–110 | 20.000–44.000 USD |

**Presupuesto revisado.** El alcance vigente de M0 y M1 suma **17–33 jornadas** o **6.800–13.200 USD**. Con M2 completa serían 34–67 jornadas o 13.600–26.800 USD. Son estimaciones del alcance completo, sin descontar el trabajo realizado. Se ha retirado de M0 la partida de 4–8 jornadas de respaldo y recuperación.

**Cómo leer las cifras.** Una jornada equivale a un día de trabajo de una persona. Los plazos de espera para conseguir participantes, permisos o un mes de datos no se cuentan como jornadas. Los 400 USD son el ejemplo de la auditoría. Con equipo propio, multiplicar las jornadas por el coste interno. Los rangos cubren una primera versión con pruebas y excluyen consumo, equipos, licencias, revisión especializada y tiempo de las familias. Las referencias H corresponden a las 15 capacidades de la sección H de la auditoría. Los trabajos sin referencia H son estimaciones nuevas de planificación.

## M0 · Accesibilidad y preparación de la entrega

**En curso.** La comprobación web automatizada ha terminado. Queda la validación con personas mayores de V1 6.4. No se ha publicado una nueva versión.

**Decisión de alcance del 20 de diciembre.** Se retira el respaldo independiente del Mac de los objetivos y criterios de cierre de M0. Se aplaza crear una base de datos permanente para pruebas. El ensayo anterior se ejecutó en memoria y terminó sin modificar producción. No se ha transferido el archivo a terceros. La publicación se decidirá por separado.

### Comprobaciones realizadas

- [x] **Distinguir producción y desarrollo.** La API pública indicó la revisión `4f336cbc55c3`. La web publicada respondió con el título Raíces. El esquema observado contiene las tablas de fuentes y hablantes de 002 y aún carece de las correspondientes a 003, 004 y 005. El cambio de marca y las mejoras posteriores siguen en local.
- [x] **Comprobar la conservación de datos.** En el ensayo aislado previo se verificó la reversión de la transacción y se repitieron en orden las tres migraciones. Coincidieron los recuentos y las huellas de los 39 conjuntos originales, incluidos los identificadores. Se conservaron 7 conversaciones, 102 registros de personas incluidas las propuestas, 17 relaciones de audio, 9 manuales, 51 propuestas documentales y 1 documento. Se decodificaron 7 audios y la imagen. El ensayo no valida la autenticación real del proveedor ni constituye un despliegue.
- [x] **Conservar una sesión anterior.** En Chrome se inició sesión con una cuenta ficticia en la compilación local anterior de Raíces. Después de cambiar a Origins en el mismo origen, se abrió una cita y se recuperó su audio sin iniciar sesión de nuevo.
- [x] **Probar el flujo web.** Se verificaron alta de cuenta, selección de ambos modos con teclado y foco visible, grabación en Escuchar con micrófono simulado, subida, recarga, pregunta en Archivo IA, apertura de una cita, revisión de detecciones documentales y aceptación de una referencia ficticia. La selección de Entrevistar no comprueba una entrevista real con el proveedor.
- [x] **Corregir y repetir.** Al duplicar el tamaño del texto y el interlineado en una ventana de 430 × 860, el campo de pregunta empujaba el botón de envío fuera de la pantalla. Se ajustó la anchura del campo y se añadieron nombres y roles accesibles a los controles de consulta. La segunda pasada no detectó desbordamientos ni botones visibles con rol de botón menores de 44 × 44 píxeles en las vistas evaluadas de alta, inicio, grabación, guardado, Archivo IA, recuerdo y documento.
- [x] **Regresión.** Pasaron 123 pruebas, comprobación de tipos, análisis estático y exportación web. El [recorrido web de M0](../scripts/check-m0-web.mts) usa datos ficticios y se limita a servidores locales.

### Validación pendiente para cerrar M0

| Plataforma | Pendiente | Resultado que se debe registrar |
|---|---|---|
| Web | Sesión con personas mayores en su navegador habitual, con texto ampliado y teclado. | Tareas terminadas sin ayuda, puntos de confusión y problemas de lectura. |
| iOS | Repetir con VoiceOver y texto ampliado en dispositivo real. | Orden del foco, lectura de controles, permisos de micrófono y recuperación del audio. |
| Android | Repetir con TalkBack y texto ampliado en dispositivo real. | Anuncio del modo y del estado de grabación, navegación y apertura de citas. |

**Guion común.** Usar una cuenta de prueba y recuerdos ficticios. Pedir a cada participante que cree una cuenta, cambie entre los dos modos, grabe y guarde un recuerdo, vuelva a abrirlo, busque un dato y escuche su cita. Anotar por tarea la plataforma, si necesitó ayuda y el motivo. Corregir cada bloqueo y repetir la tarea. No se han realizado sesiones con participantes ni pruebas nativas. Este equipo no dispone de simulador iOS ni de las herramientas Android necesarias.

**Cierre.** Confirmar en cada plataforma que las personas pueden completar las tareas esenciales sin ayuda, que los controles se leen y que se mantiene el acceso a los recuerdos. Una prueba automatizada por sí sola no acredita este resultado.

## M1 · Saber cuándo se equivoca Origins y cuánto cuesta

**Implementada en local el 20 de diciembre de 2026. Cierre pendiente de revisión humana y de un mes de consumo real.** [Resultados, muestra para dos revisores y guía del informe mensual](VALIDACION-M1-ORIGINS.md). No se ha desplegado en producción.

- [x] **Medición de calidad y coste** · 3–5 jornadas previstas. Se prepararon nueve casos ficticios. El servidor registra por tarea el modelo, unidades, búsquedas, tiempo, reintentos y coste estimado sin guardar texto familiar en las métricas. El [informe mensual](../scripts/origins-usage.mjs) separa las operaciones sin precio. La transmisión directa desde el móvil a ElevenLabs queda fuera de estos registros.
- [x] **Reintentos y conservación de las respuestas** · 4–8 jornadas previstas. La cola continúa desde la transcripción o extracción guardada. Las entrevistas nuevas conservan cada audio original con acceso familiar y borrado junto al recuerdo. Se reutiliza un turno único cuando coincide el audio. Para varios turnos se mantiene la lectura conjunta mientras se mide su utilidad. La vista del recuerdo compara palabras y recuentos de voces y avisa si faltan lecturas.
- [x] **Contradicciones y atribución** · 6–12 jornadas previstas, H7. Se muestran años de nacimiento o fallecimiento discrepantes con sus citas para una misma ficha. Se comprueban inversiones y negaciones explícitas de filiación y se bloquean cruces entre columnas delimitadas. Archivo IA recupera fechas y parentescos partidos conservando ambos pasajes cuando coinciden voz y atribución y la pausa es de hasta dos segundos. Ser participante no identifica a quien habla.
- [ ] **Revisión independiente.** Dos personas deben acordar la referencia y comprobar que la muestra no contiene fusiones automáticas erróneas ni vínculos sin evidencia o motivo de bloqueo. Comparar la atribución real de hablantes por turnos y en la mezcla antes de cambiar la segunda lectura.
- [ ] **Conciliación mensual.** Tras un mes completo con medición activa, contrastar el consumo con los recibos de OpenAI y ElevenLabs y documentar diferencias, reintentos y costes sin precio.

**Pruebas.** Pasaron 133 pruebas, comprobaciones de tipos, análisis estático, compilación web y recorrido de Chrome. Tras dos fallos provocados, tres intentos requirieron una sola llamada al transcriptor simulado, sin duplicar la conversación, las personas o la relación. Se comprobó el acceso a la respuesta original, el bloqueo de otra familia y el borrado. Estos resultados no prueban cargos reales ni precisión de los proveedores.

**Publicación pendiente.** La [migración aditiva de M1](../supabase/migrations/202612200001_origins_m1.sql) se ensayó dos veces en PostgreSQL en memoria con datos ficticios. Al publicar, aplicar después de las pendientes 003, 004 y 005 y antes del servidor nuevo. No se creó una base de pruebas permanente.

## M2 · Encontrar y completar recuerdos con menos esfuerzo

**Implementada y probada en local el 20 de diciembre de 2026.** Sin despliegue, migraciones nuevas ni cambios en los datos de producción.

- [x] **Preguntas sobre datos pendientes** · 3–7 jornadas previstas, H15. Inicio alterna preguntas sobre identidades, fechas, lugares y parentescos pendientes antes de plantear preguntas generales. Al completar un dato desaparece su pregunta. Omitirla guarda únicamente identificadores por cuenta y dispositivo. Se pueden recuperar las omitidas desde la misma tarjeta. Ninguna acción convierte la pregunta en un hecho.
- [x] **Cronologías personales y familiares** · 6–12 jornadas previstas, H14 y V1 7.1. Desde Recuerdos se abre la historia familiar y desde cada ficha, la personal. Solo aparecen acontecimientos con una cita localizable. Cada cita abre el fragmento o el documento. Se distingue entre fechas aproximadas, inferidas y desconocidas. El día y el mes se muestran cuando una fecha completa válida en la cita concuerda con el año registrado y no hay ambigüedad detectada. Los hechos sin año quedan al final. Para nacimientos y fallecimientos de una misma ficha individual se señalan fechas alternativas sin elegir una versión.
- [x] **Archivo IA por significado** · 8–15 jornadas previstas, H3. Se activó la búsqueda combinada local. Reconoce reformulaciones como «¿Dónde vino al mundo Eva?» y «Lugar de nacimiento de Eva». Para consultas temáticas combina coincidencias literales y similitud entre conceptos en español. Por ejemplo, «Recuerdos del colegio» puede encontrar «escuela». Los resultados temáticos son pasajes para leer, sin deducir hechos a partir de su parecido.

### Resultados de M2

Se compararon ambos modos sobre las mismas fuentes y preguntas ficticias del [ensayo reproducible](../apps/server/test/m2.test.ts).

| Medida | Reglas anteriores | Búsqueda combinada |
|---|---:|---:|
| Respuesta directa correcta con cita literal y fragmento esperado | 5 de 12 | 12 de 12 |
| Consulta temática que recuperó únicamente el pasaje esperado | 0 de 4 | 4 de 4 |

La búsqueda combinada conservó los cinco aciertos anteriores. Se comprobó por separado la abstención ante negaciones, preguntas, dudas o falta del dato solicitado y la desambiguación de homónimos. La muestra está dirigida a expresiones concretas. No mide la precisión general con relatos reales.

**Permisos y correcciones.** El índice temático se calcula en memoria con la biblioteca disponible para la cuenta. Al refrescarla se retiran los datos borrados. Las correcciones localizables se buscan por su versión actual y se pueden contrastar con el original. Una cita revisada por sí sola no sustenta una respuesta directa. La [prueba con dos familias y tres cuentas](../apps/server/test/phase4.test.ts) verificó que, incluso con relatos idénticos, cada cuenta recibió solo los identificadores de su familia. Los cambios remotos requieren sincronizar la biblioteca.

**Validación.** Pasaron 140 pruebas, la comprobación de tipos, el análisis estático y la compilación web. El [recorrido de Chrome](../scripts/check-m0-web.mts) comprobó la persistencia de las omisiones tras recargar, su recuperación, una consulta reformulada, las dos cronologías y el acceso al recuerdo con fechas discrepantes.

**Coste y decisión.** Se mantiene la solución local sin cargos adicionales de IA por consulta ni servicio de indexación. Las 17–34 jornadas son una estimación inicial, sin medición del coste real de desarrollo. El vocabulario temático cubre estudios, trabajo, infancia, mudanzas, bodas, viajes y guerra. Antes de ampliar el vocabulario o contratar otro servicio conviene repetir la comparación con preguntas nuevas de familias y medir el tiempo de respuesta en bibliotecas grandes. Quedan pendientes las pruebas de uso en dispositivos físicos y la publicación.

## M3 · Verificar documentos y explicar el árbol

**Implementada y probada en local el 20 de diciembre de 2026. Pendiente de publicación.** La consulta de IMG_3795 fue de solo lectura. No se modificaron datos de producción.

- [x] **Comprobación documental** · 12–25 jornadas previstas, H6. «Localizar cita en el original» permite guardar hasta 12 pasajes por afirmación con página, zona descrita y texto literal. Se comprueba cada fragmento contra el texto conservado. La persona que revisa comprueba visualmente la ubicación. Los PDF se abren en la página indicada si el visor lo permite. Guardar ubicaciones deja la afirmación y las identidades en su estado anterior.
- [x] **Parentescos y recorridos** · 15–30 jornadas previstas, H4 y V1 7.2. «Ver recorrido entre personas» busca primero una ruta completa con citas confirmadas. Si solo existe una ruta parcial, indica dónde falta evidencia. Cada paso muestra la dirección registrada, la clase de vínculo y las fuentes localizables. Se distinguen filiación, adopción, hermanos, medios hermanos, pareja actual o anterior y afinidad. Las conexiones sugeridas por el dibujo no se usan como prueba.
- [x] **Árbol centrado en cualquier familiar** · 3–6 jornadas previstas, V1 7.3. «Centrar en otra persona» permite buscar por nombre o alias, explorar desde esa ficha y restaurar la vista inicial. La referencia guardada, sus etiquetas de parentesco y los vínculos permanecen intactos.

**Copias y límites.** Las subidas nuevas se comparan por contenido binario dentro de cada familia. Las copias idénticas se conservan y cuentan como una sola fuente al evaluar el mismo hecho. En archivos antiguos o digitalizaciones distintas siguen disponibles la comparación del texto, la cita y la procedencia común indicada al valorar el dato. Las ubicaciones son anotaciones manuales, sin detección automática de recuadros.

**Caso de control.** La [revisión visual de IMG_3795](REVISION-IMG-3795.md) documenta las zonas orientativas de las 16 citas y la revisión de las 20 menciones sin dato asociado. Las 127 propuestas conservan un motivo de revisión. P34 y P70 remiten a listas diferentes y siguen separadas. Queda a la familia resolver las identidades y valorar P47. Estas decisiones no se han aplicado al árbol.

**Límite de dos progenitores.** Se mantiene. Hoy la adopción ocupa una plaza en el mismo conjunto que las demás filiaciones. Ampliar el límite de forma aislada afectaría a la detección de ciclos, la asignación de ascendientes a hermanos, el dibujo y los controles al confirmar o fusionar personas. Antes de cambiarlo se deben modelar por separado los tipos de filiación, conservar el tipo desconocido en registros históricos y probar familias con progenitores de origen y adoptivos simultáneos.

**Validación.** Pasaron 142 pruebas, tipos, análisis estático, compilación web y [recorrido de Chrome](../scripts/check-m0-web.mts). Se verificaron la persistencia tras recargar, el acceso a la cita desde el árbol, el rechazo de revisiones obsoletas, la separación entre familias, el borrado en cascada y las copias idénticas. La [prueba de M3](../apps/server/test/m3.test.ts) repite una revisión ficticia de 76 personas y 51 vínculos sin modificar datos. La [prueba de incorporación](../apps/server/test/documents.test.ts) confirma dos veces la misma propuesta y conserva tres fichas y dos relaciones en la rama de prueba.

**Coste y publicación.** Sin llamadas adicionales a proveedores de IA. Se añaden almacenamiento para pasajes y huellas y tiempo de revisión humana. Las 30–61 jornadas son una estimación inicial. La [migración de M3](../supabase/migrations/202612200002_origins_m3.sql) se aplicó dos veces en PostgreSQL en memoria con tablas mínimas. Conservó los registros entre pasadas. Al publicar, aplicarla después de M1 y antes de actualizar el servidor. Quedan por validar el uso en dispositivos físicos y la apertura de páginas en distintos visores PDF.

## M4 · Convertir las fuentes en recuerdos que se puedan compartir

**Implementada y probada en local el 20 de diciembre de 2026. Pendiente de publicación.** Se usaron datos ficticios. La base y los archivos de producción permanecen sin cambios.

- [x] **Clips de audio** · 4–9 jornadas previstas, H10. Desde la cita o la transcripción se puede preparar una copia MP3 con entre 0 y 15 segundos adicionales a cada lado, hasta tres minutos en total. FFmpeg utiliza los tiempos originales. La interfaz pide escuchar el clip completo y confirmar el permiso de todas las voces antes de exportar. Cambiar los márgenes requiere otra escucha. La autorización de la vista previa dura diez minutos, se consume una vez y depende de la cuenta y de los permisos vigentes.
- [x] **Biografías e historias privadas** · 6–12 jornadas previstas, H8 y V1 7.4. En la ficha, «Perfil multimedia e historia» abre un borrador por persona y cuenta. Se ordenan por año las citas vinculadas a la persona y localizables en el original. Las que carecen de año aparecen al final. Cada párrafo abre su fragmento de audio o cita documental. Se señalan datos inciertos, correcciones y años incompatibles de nacimiento o fallecimiento. La familia elige los párrafos, guarda el borrador y revisa la selección antes de exportarla en texto con referencias. Los cambios en las citas mostradas o los permisos invalidan la revisión. El relato se construye con citas literales, sin completar lagunas ni inventar motivaciones.
- [x] **Perfiles multimedia** · 7–15 jornadas previstas, H12. En «Revisar permisos y perfiles» se eligen expresamente las fichas para cada pieza. El perfil reúne audios, documentos y fotografías autorizados con acceso al original. Las miniaturas se generan bajo demanda y sin conservar una copia adicional en el servidor.
- [x] **Clasificación fotográfica** · 8–16 jornadas previstas, H9. Se pueden escribir y corregir etiquetas sin IA. La opción de sugerirlas envía la imagen a OpenAI tras una acción explícita. El modelo documental configurado solo puede devolver escenas y objetos de una lista cerrada. La familia elige qué etiquetas guardar y a quién vincular. La clasificación no reconoce caras ni asigna identidades.

### Permisos y exclusiones

El acceso al original dentro del archivo familiar se mantiene. Los controles de M4 regulan su reutilización. En las subidas nuevas gestiona los permisos quien subió la pieza. En las anteriores, la primera cuenta de la familia que guarde los ajustes asume esa responsabilidad.

| Opción por pieza | Perfil multimedia, historia y clips | Exportación personal de datos |
|---|---|---|
| Solo archivo familiar, opción inicial | Sin autorización | Incluida |
| Autorizar uso multimedia | Permitidos. El perfil y la historia requieren elegir una ficha | Incluida |
| Excluir de perfiles y exportaciones | Bloqueados, incluida la miniatura | Excluida, también del botón de exportar audio |

Si existe una exclusión, el JSON de las fuentes sincronizadas se limita a títulos, identificadores, fechas y textos permitidos para evitar referencias indirectas desde el árbol o el historial. Los recuerdos locales pendientes se conservan en la exportación del dispositivo. La revocación impide nuevas exportaciones desde Origins. Las copias ya descargadas quedan fuera de su control. Una vista abierta puede requerir actualizar la biblioteca.

### Comprobaciones y publicación

Pasaron **145 pruebas**, comprobaciones de tipos, análisis estático, compilación web y [recorrido de Chrome](../scripts/check-m0-web.mts). En Chrome se escuchó y descargó un MP3, se corrigió una etiqueta, se abrió la miniatura y se exportó una historia revisada. Las [pruebas de M4](../apps/server/test/m4.test.ts) usaron dos cuentas de una familia y otra de una familia distinta. Se comprobó el bloqueo de acceso cruzado, el aislamiento de borradores y la retirada de miniaturas, clips y datos exportables tras excluir las piezas. Un segmento de un segundo con medio segundo añadido a cada lado produjo unos dos segundos de audio. El original se conservó idéntico byte a byte.

**Coste y límites.** Los clips y miniaturas usan FFmpeg. Los borradores y las etiquetas manuales no consumen IA. Las sugerencias opcionales se miden como `photo-tags`. Se probó la integración con respuestas simuladas, incluida la negativa a aceptar un nombre. Quedan por medir precisión y coste con fotografías autorizadas, y por comprobar reproducción y exportación en dispositivos físicos. Las 25–52 jornadas son la estimación inicial del plan.

**Despliegue pendiente.** Se ensayó dos veces la [migración aditiva M4](../supabase/migrations/202612200003_origins_m4.sql) en PostgreSQL en memoria con tablas mínimas. Conservó los registros entre pasadas y comprobó el borrado en cascada. Al publicar, aplicarla después de M3 y antes de actualizar la API y los clientes. No se creó una base de pruebas permanente.

## M5 · Resolver necesidades especializadas por separado

**Piloto implementado y probado en local el 20 de diciembre de 2026. Validación real pendiente por decisión del usuario.** Las casillas indican desarrollo y pruebas con ejemplos ficticios. Se mantiene la decisión de M0 de prescindir de un respaldo independiente del Mac y una base de pruebas permanente. No se modificó producción.

- [x] **Custodia de recuerdos de personas fallecidas** · 12–25 jornadas previstas, H13. Selección voluntaria por ficha y responsable, delegación revocable, exportación de originales, comprobación de integridad y aviso de revisión anual.
- [x] **Comparación de manuscritos** · 12–25 jornadas previstas, H11. Comparación local de la lectura conservada y una lectura especializada aportada por la familia frente a una referencia humana. Incluye errores en nombres y fechas, diferencias por línea y cálculo del ahorro.
- [x] **Entrevista natural** · 15–30 jornadas previstas, H1. Modo opcional de conversación con apertura automática del micrófono, pausas ajustables, interrupciones y recuperación de respuestas terminadas. Se conserva el modo por turnos.

### Custodia y recuperación

Desde la ficha, abrir **Custodia del legado**. El responsable solo puede incluir piezas que gestiona, autorizadas en M4 y vinculadas a esa ficha. Puede delegar la descarga en otra cuenta del mismo archivo familiar. El permiso es inmediato y revocable. No hay activación automática por fallecimiento ni se modifica el estado de la persona. Las cuentas vinculadas únicamente mediante el árbol compartido no adquieren acceso.

El archivo TAR contiene la selección completa de originales, el audio unido y las respuestas originales disponibles de cada entrevista, además de un inventario con textos, tiempos, citas, eventos, etiquetas y huellas SHA-256. Se excluyen borradores privados y referencias externas a la selección. Los cambios de permisos bloquean la colección desactualizada. **La descarga no está cifrada** y retirar una autorización no recupera copias ya descargadas.

Para ensayar la recuperación, usar el [verificador](../scripts/restaurar-legado.py) con Python 3.9 o posterior y una carpeta de destino que todavía no exista. Desde la raíz del proyecto se ejecuta así.

```sh
python3 scripts/restaurar-legado.py origins-legado.tar legado-recuperado
```

El verificador comprueba los archivos y vuelve a leer sus bytes en el destino. Rechaza rutas inesperadas, enlaces, ficheros faltantes, duplicados o alterados y evita sobrescribir una carpeta existente. Devuelve un código del inventario. Tras escuchar las voces y revisar las exclusiones, el responsable o delegado puede registrar ese código en la ficha. La aplicación muestra la fecha y avisa al abrir la custodia si falta la prueba anual. El código identifica la última exportación y la revisión humana queda declarada por quien la registra. La recuperación genera archivos consultables en otra carpeta, sin reimportarlos en la base de Origins. El ensayo anual requiere intervención humana.

**Ensayo ficticio.** Una cuenta delegada recuperó tres archivos en otra carpeta temporal. Se comprobó la igualdad del audio original byte a byte, la respuesta individual y la exclusión de una pieza privada. Se rechazaron una descarga de otra familia, un archivo alterado y una autorización revocada.

### Manuscritos

En un documento analizado, abrir **Comparar lectura manuscrita**. Seleccionar una línea y aportar su referencia humana, la lectura alternativa y los nombres y fechas esperados. La muestra se mantiene en la pantalla. No se envían imágenes a un proveedor adicional ni se modifica la transcripción guardada.

| Prueba con tres líneas inventadas | Lectura actual simulada | Lectura especializada simulada |
|---|---:|---:|
| Cambios mínimos sobre 62 caracteres | 5 (8,1 %) | 1 (1,6 %) |
| Nombres esperados ausentes o incorrectos | 2 de 3 | 0 de 3 |
| Fechas esperadas ausentes o incorrectas | 1 de 3 | 1 de 3 |

Se conservan tildes y puntuación al comparar. El recuento de campos comprueba presencia literal. No establece por sí solo si un nombre pertenece a la persona correcta. Las diferencias se señalan para revisar el original. Con tiempos ficticios de 12 y 9 minutos a 20 €/hora se ahorraría 1 € de revisión. Si la lectura adicional costase 1,50 €, el saldo sería **−0,50 €**. Estas cifras prueban el cálculo, sin medir la calidad ni las tarifas de un proveedor. Se aplaza contratar un lector y se admite pegar su salida cuando esté disponible.

### Entrevista natural

El modo por turnos sigue siendo el predeterminado. Con consentimiento, **Activar entrevista natural** inicia la grabación al finalizar cada pregunta. El avance automático requiere actividad sonora sostenida y después 8 o 15 segundos de silencio. «Necesito más tiempo» suspende el avance por silencio. Se mantiene el límite de diez minutos por respuesta y veinte respuestas por entrevista.

Se puede interrumpir con un botón. En web hay además una opción experimental de interrupción por sonido que requiere cancelación de eco confirmada por el navegador. Conviene usar auriculares, decir «espera» y aguardar al indicador de grabación. El ruido puede activar el detector. El análisis del nivel es local. El diálogo sigue procesando respuestas completas con los proveedores actuales. No se ha activado un canal permanente de transcripción externa.

La recuperación es por cuenta y dispositivo. Al terminar cada respuesta se conserva el audio local y el contexto necesario para continuar. Tras el guardado confirmado se retiran los temporales. Un cierre durante una respuesta todavía abierta puede perder esa parte. En Chrome se simuló un corte al preparar la siguiente pregunta y otro tras guardar en el servidor. Tras recargar y reintentar se conservaron dos respuestas originales sin duplicarlas.

La [calculadora de entrevistas](../scripts/comparar-entrevistas.mjs) admite observaciones anónimas en JSON. Ejecutar `node scripts/comparar-entrevistas.mjs --ejemplo` para comprobarla con datos inventados, o sustituir `--ejemplo` por la ruta de una muestra. Por sesión se indican `mode` (turnos o natural), `completed`, `unassisted`, `ease` (1–5), `interruptions` indebidas, `checked` y `correct` para atribuciones de voz y `usd` para el consumo. El coste por entrevista completada incluye los intentos fallidos y queda sin estimación si falta un importe.

### Validación y decisión de M5

Pasaron **148 pruebas**, comprobaciones de tipos, análisis estático, compilación web y [recorrido de Chrome](../scripts/check-m0-web.mts). Las [pruebas de M5](../apps/server/test/m5.test.ts) incluyen pausas largas, niveles ausentes, eco inicial, permisos y recuperación. Se aplicó dos veces la [migración aditiva de M5](../supabase/migrations/202612200004_origins_m5.sql) sobre tablas mínimas en PostgreSQL en memoria, conservando el registro de prueba y verificando el borrado en cascada. Al publicar se aplicaría después de M4 y antes de actualizar la API. El servidor necesita `tar` y espacio temporal para los originales y el paquete.

No se contrataron servicios ni se midió consumo real. Las 39–80 jornadas corresponden a la previsión inicial. La exportación puede generar costes de transferencia y necesita espacio local. Se mantienen los tres pilotos en local con estos criterios de cierre pendientes.

- [ ] Recuperar un legado autorizado en otro dispositivo con una persona responsable y comprobar las exclusiones y la reproducción de las voces.
- [ ] Contrastar líneas reales con referencia humana y un lector especializado, medir el tiempo de corrección y decidir si compensa el coste.
- [ ] Comparar ambos modos con personas mayores y dispositivos físicos. Medir finalización sin ayuda, facilidad, interrupciones erróneas, atribución de voces y coste por entrevista completada.

## M6 · Pilotos sujetos a consentimiento, permisos y presupuesto

**Estado a 20 de diciembre de 2026.** En **Ajustes → Pruebas de archivo y voces** hay dos ensayos independientes. Ambos usan datos inventados y funcionan sin gasto externo. No modifican el árbol ni los recuerdos. La investigación con fondos reales y el reconocimiento de personas por su voz quedan pendientes de decisiones separadas. Las estimaciones originales se mantienen para los pilotos reales.

### Investigación histórica automática · H5 y V1 7.6 · 25–60 jornadas

- [x] Probar la búsqueda en el fondo ficticio de Valdeluz con dos fichas, variantes de nombre y homónimos. Cada ficha requiere autorización y admite hasta tres consultas con un presupuesto de 4 o 7 céntimos simulados. Con 4 se detiene antes de la segunda consulta. El historial y las decisiones se recuperan por cuenta y dispositivo mientras se conserve el almacenamiento local.
- [x] Mostrar fondo, referencia, fecha del registro, fragmento y fecha de consulta. La persona revisa también los descartes antes de ver las propuestas del filtro. Puede corregir su decisión. No se crean vínculos.
- [ ] Tras M3, elegir un fondo con acceso autorizado y documentar sus condiciones. Antes de conectar el proveedor, aplicar límites de gasto y consultas por persona en el servidor, compartidos entre dispositivos y resistentes a reintentos. Comparar los resultados con una revisión humana independiente del fondo, incluidos los registros que la búsqueda no recuperó.

**Resultado simulado.** Con el presupuesto superior en ambas fichas se ejecutaron seis consultas por 14 céntimos ficticios. De ocho registros recuperados, el filtro propuso seis. Según las etiquetas de prueba, tres eran útiles, dos falsos positivos y uno dudoso. Ninguno de los dos descartes estaba etiquetado como útil. Esta prueba comprueba el recuento y la revisión, sin medir la precisión sobre documentos reales.

### Reconocimiento de voces entre sesiones · H2 · 25–50 jornadas

- [x] Evaluar primero el selector habitual con tres casos ficticios que cubren nombre, apodo y ambigüedad. Se muestran tiempo, errores y solicitudes de ayuda. Estos resultados se descartan al salir.
- [x] Ensayar una segunda sesión con tonos artificiales, sin micrófono. Cada señal requiere permiso individual. Las muestras y sus representaciones solo se mantienen en memoria durante el ensayo. Cada propuesta requiere confirmación o rechazo. Revocar elimina la señal y su representación, e invalida toda la comparación. Salir borra el ensayo.
- [ ] Completar M1 con familias y decidir si la selección manual sigue siendo una barrera. Si se justifica un piloto real, exigir participación voluntaria, consentimiento revocable, almacenamiento separado y confirmación individual. Medir errores y abstenciones entre sesiones reales y demostrar la retirada de muestras y representaciones de todos los sistemas. Hasta entonces se mantiene la identificación manual.

**Resultado simulado.** En cinco señales hubo dos abstenciones y tres propuestas, una de ellas errónea. Al confirmar las dos correctas y rechazar la tercera quedaron cero atribuciones incorrectas confirmadas. Tras revocar ambos permisos quedaron cero muestras y cero representaciones. La prueba valida el flujo de revisión y borrado en memoria. No mide la capacidad de reconocer voces humanas.

**Verificación local.** Pasaron 152 pruebas, incluidas las [cuatro de M6](../apps/server/test/m6.test.ts), la comprobación de tipos, el análisis estático y la compilación web. El [recorrido en Chrome](../scripts/check-m0-web.mts) comprobó la recuperación tras recargar, el límite de presupuesto, la selección manual, las confirmaciones y la revocación. No se realizaron migraciones ni despliegues.

### Dos entregas adicionales de V1 que quedan reservadas

Estas entregas mantienen su lugar en el plan funcional anterior. No forman parte de las 15 capacidades de la auditoría ni de los subtotales M0–M6.

| Entrega | Prioridad y dependencia | Dificultad | Coste preliminar | Condición de cierre |
|---|---|---|---|---|
| Mapa familiar · V1 7.5 | Media, tras M2 y antes de ampliar la investigación histórica | Media | 6–12 jornadas, 2.400–4.800 USD más mapas y geocodificación | Distingue lugares homónimos y oculta ubicaciones sensibles. |
| Libro familiar exportable · V1 7.7 | Baja, tras las historias de M4 y la revisión de permisos | Media–alta | 8–16 jornadas, 3.200–6.400 USD más impresión opcional | La exportación conserva citas, versiones y exclusiones de privacidad. |

## Coste mensual y decisiones de contratación

El [presupuesto de la auditoría](AUDITORIA-IA-ORIGINS.md) utiliza precios consultados el 19 de diciembre de 2026. Son referencias para comparar decisiones, pendientes de contrastar con las facturas y tarifas del momento de contratar.

| Partida | Referencia de la auditoría | Decisión propuesta |
|---|---|---|
| Funcionamiento actual | 33,40 USD/mes en el ejemplo personal o 68,40 USD/mes en el profesional. Ambos incluyen 3,40 USD de IA y búsquedas. | Usar la [calculadora](COSTES-ORIGINS.html) con el volumen real. No sumar dos veces las cuotas. |
| Audio e investigación | 0,106 USD por conversación de 30 min, 0,242 USD por entrevista de 30 min y 0,035 USD por investigación de tres búsquedas. | Medir reintentos y fijar un máximo de gasto por investigación. Los fondos de pago se cotizan aparte. |
| Archivo IA | 100 consultas internas actuales sin cargo de IA. Indexar un millón de tokens se estimó en 0,02 USD, más base, actualizaciones y consultas semánticas. | Conservar el recorrido local y comparar la mejora antes de ampliar la infraestructura. |
| Almacenamiento | 100 horas a 64 kb/s ocupan 2,88 GB. | Medir el uso del espacio contratado antes de ampliar la cuota. |
| Servicios especializados | Coste sin verificar para comparación vocal, fondos restringidos y lectores de manuscritos. | Solicitar oferta solo después de comprobar la necesidad con la muestra y fijar un límite de gasto. |

## Cómo decidir si pasar de fase

Al terminar cada fase, registrar **qué mejoró, qué sigue fallando, cuánto costó y qué decisión se toma**. Comparar siempre los mismos casos de referencia y añadir ejemplos nuevos para evitar ajustar el sistema únicamente a las pruebas conocidas.

| Indicador | Cómo medirlo |
|---|---|
| Conservación | Registros y archivos ausentes o modificados sin explicación tras restaurar o migrar. Objetivo de cero. |
| Identidad y parentescos | Voces correctamente atribuidas y relaciones en la dirección correcta sobre los casos revisados. Contar por separado las fusiones erróneas y las dudas. |
| Archivo IA | Preguntas con respuesta correcta y cita válida sobre las que tienen respuesta conocida. Medir aparte las respuestas inventadas ante preguntas sin evidencia. |
| Accesibilidad | Tareas completadas sin ayuda por plataforma y bloqueos observados con personas mayores. |
| Coste útil | Gasto de procesamiento, incluidos fallos y reintentos, dividido entre recuerdos correctamente atribuidos y verificables en la muestra. |

**Regla de parada propuesta.** Si aparece pérdida de originales, acceso entre familias o una fusión incorrecta que no puede deshacerse, detener la ampliación afectada, corregir el problema y repetir la prueba antes de avanzar.
