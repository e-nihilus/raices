# Origins · segunda auditoría funcional

## Diagnóstico previo sobre 0.1.0

- P0. Reproducción local con transcripción simulada y la consulta completa. Fallan la respuesta sobre la rama y la sugerencia Dani. El separador ya reconoce «y quién». El primer predicado queda precedido por el título, «lado» no es «rama» y el segundo sujeto acaba con instrucciones sobre minutos. Separar ámbito e instrucciones antes de resolver cada parte. La voz no identifica por sí sola a la persona de referencia.
- P0. [Revisión histórica de IMG_3795](REVISION-IMG-3795.md). Las 51 propuestas comparten 16 citas localizables. Solo R01, R17 y R39 contienen ambos nombres completos. El validador exige los dos en el mismo fragmento. Los 48 fallos (94,1 %) miden cobertura nominal conjunta. La estructura de listas, las abreviaturas y las 16 menciones sin nombre literal requieren cotejo. Ni OCR ni migración ni reconciliación quedan acreditados como causa única. La migración usa nombres de ficha si faltan detecciones originales. Las extracciones nuevas además descartan vínculos antes de la revisión. Desglosar motivos y conservar el umbral de confirmación.
- P0. La comparación de identidad usa alias guardados y coincidencias de tokens. Añadir variantes al ranking de revisión, sin convertirlas en identidades.
- P1. El servidor solo admite imágenes y PDF, reinterpreta el PDF completo y pide una sola extracción. La confirmación es individual. Dividir por secciones y conservar claves locales. Previsualizar, validar y confirmar en transacción. Revertir decisiones preservando la fuente.
- P1. La cronología solo consume eventos enlazados a citas literales de fuentes listas. Una fecha en una transcripción sin evento no se muestra. Revisar fechas sin atribuir automáticamente un hecho a una persona.
- P2. El perfil solo abre piezas ya autorizadas. La versión es estática. Añadir acciones y metadatos de compilación.

No se ha abierto la cuenta publicada ni procesado de nuevo la fotografía. Las comprobaciones usan datos aislados.

## Resultado local · 0.2.0

Compilación web `local-1798202123053` del 25 de diciembre de 2026 a las 12:35 UTC. Se verificaron versión, fecha e identificador en el JavaScript exportado. La primera exportación conservaba la configuración de 0.1.0 en caché. El comando de compilación web ahora limpia esa caché. El historial de versiones está en Información → Acerca de.

| Área | Cambios y comprobaciones | Límite o pendiente |
| --- | --- | --- |
| Archivo IA | Se acota por título y se separan instrucciones y subpreguntas. En el caso simulado aparecen la rama paterna de quien habla a los 00:52 y Estrella como madre de Luna a los 00:40. Una parte sin respuesta no invalida la otra. | Las frases de prueba son sintéticas. La síntesis señala la necesidad de contraste externo. No verifica automáticamente una segunda fuente para cada testimonio. |
| Identidad | Dani y Daniel se proponen para revisión junto al contexto familiar, nombres y conflictos de fechas. Se conserva la búsqueda manual. | Diccionario acotado. Una sugerencia no acredita identidad. |
| IMG_3795 | En Revisión de detecciones → Relaciones se muestran motivos diferenciados por cobertura de nombres, cita, posible estructura y parentesco explícito por verificar. La extracción nueva pide encabezado y entrada juntos. | Clasificación orientativa. No se regeneran las 16 citas antiguas. Revisar R01, R17 y R39 en primer lugar. Para el resto comparar cada entrada con su encabezado y el escaneo antes de aprobar. |
| Entrada digital | Lectura directa de TXT, Markdown, texto principal DOCX, GEDCOM en UTF-8 y PDF con texto en todas las páginas. Los PDF sin texto en alguna página vuelven al lector visual. Secciones de hasta 12 000 caracteres y claves separadas por sección. | Máximo de 300 000 caracteres para análisis y 20 MB por archivo. El XML principal de DOCX admite 4 MB. Se pueden perder vínculos entre secciones. GEDCOM muestra INDI y FAM para contrastar, sin importación completa de todas sus etiquetas. |
| Revisión | Comprobación opcional de archivos idénticos por familia y categoría, activa por defecto en el formulario. Vista de ascendientes por generación y vínculos propuestos. Hasta 30 aprobaciones por transacción en orden de selección. Conviene empezar por la rama conocida. | Deshacer revierte las aprobaciones registradas desde esta versión. Se conservan el original, las propuestas pendientes, las vinculaciones de identidad y las fuentes independientes. No revierte fusiones manuales ni decisiones históricas. |
| Perspectiva | Autor y referencia se guardan por separado. Se indican las generaciones de padre, abuelo, bisabuelo y tatarabuelo. Se puede cambiar la raíz de la vista. | El texto en primera persona no sustituye un nombre ausente en la cita. La vista recorre la ascendencia por el camino más corto. |
| Multimedia | Acceso a foto, MP4, audio, grabación, documento, objeto y material existente. La inclusión exige guardar permisos. Se distingue la voz identificada de los recuerdos sobre la persona. | MP4 sin transcripción. Comprobar grabación, subida y permisos en dispositivos reales. |
| Cronología | Se solicitan fechas a ambos extractores. Las citas de acontecimientos fechados sin evento estructurado se muestran como fechas por revisar. Se incluyen meses, años, intervalos y aproximaciones. | Una fecha suelta sin afirmación localizable no crea un evento. No se reprocesaron grabaciones históricas. |

## Regresión y publicación

- Pasaron 194 pruebas con `npm test`, además de `npm run typecheck`, `npm run lint`, `npm run build:web` y `git diff --check`. Las [pruebas específicas](../apps/server/test/audit2.test.ts) usan una base en memoria, transcripciones de ejemplo, un PDF generado y proveedores de extracción simulados.
- La cadena de Germán partió de una ficha conocida y seis propuestas. Se comprobaron los niveles 0, 1, 2, 3, 3, 4 y 4, siete identificadores, conservación del texto, reutilización en una segunda extracción, reversión de aprobaciones y cancelación de todo el grupo ante un error. No se midió la precisión de un modelo remoto sobre el original.
- El 25 de diciembre de 2026 se aplicó la [migración aditiva](../supabase/migrations/202612250001_import_review.sql) en el proyecto Supabase configurado para Origins mediante una transacción SQL. Se verificaron antes y después de confirmar las dos tablas, sus claves primarias y foráneas, la seguridad por filas y la ausencia de permisos directos para anon, authenticated y PUBLIC. No se modificaron registros familiares. La aplicación 0.2.0 sigue pendiente de despliegue.
- Tras publicar, comparar el identificador de compilación y repetir la consulta exacta, el desglose de IMG_3795 y la cronología con acceso autorizado. Registrar las diferencias antes de decidir sobre cualquier dato familiar.
