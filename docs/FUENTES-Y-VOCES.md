# Fuentes y voces · Segunda entrega

Esta entrega actualiza los puntos 1, 2, 3 y 5 de la auditoría funcional V1. Los cambios se aplican al desplegar la migración, el servidor y la aplicación. La prueba local usa información sintética.

## Uso

- En **Recuerdo → Transcripción**, buscar una ficha por nombre o alias bajo cada voz. Elegirla guarda la atribución para esa conversación. Se puede cambiar o quitar sin modificar el árbol. Si otra sesión cambió la asignación, se vuelve a leer la biblioteca y se pide revisar la última versión.
- La ficha de quien narra incluye sus conversaciones. Las expresiones relativas en la transcripción son orientativas. Una persona que cita a otra o varias voces agrupadas por el transcriptor requieren revisión humana. Esta entrega no separa voces ni identifica participantes antes de grabar.
- En **Archivo**, preguntar «¿De qué rama es Nilo?» o «¿Quién es la madre de Alba?». También pueden unirse con «y». Cada respuesta tiene sus propias fuentes. El tiempo es el inicio del segmento. Pulsar la referencia abre la cita y, en un audio, el botón de reproducción para ese instante.
- El sistema coteja texto literal, identidad, dirección y contexto mediante reglas locales. Una atribución permite interpretar «mi madre es…». Un testimonio explícito de rama no requiere identificar a la voz. Se pueden unir dos tramos consecutivos si coinciden la voz y la construcción de la frase. En documentos se exige una cita confirmada en el texto conservado. Ante ambigüedad, dudas detectadas, ediciones o contradicción se ofrecen fuentes para revisión. La coincidencia textual no demuestra la veracidad histórica. Otras consultas recuperan fragmentos sin generar conclusiones.
- Las versiones iniciales que difieren de las actuales aparecen junto al texto corregido. Los campos originales se omiten en la respuesta de biblioteca cuando coinciden. El estado baseline representa la versión disponible al migrar, que puede haber sido corregida. El estado capture identifica la primera inserción posterior o la primera lectura documental no vacía. La protección cubre transcripción, tiempos, etiqueta, texto documental, citas e interpretación inicial. No es un historial de cada revisión. El borrado explícito de la fuente elimina sus copias asociadas.

## Despliegue compatible

1. Antes del primer arranque actualizado de SQLite o la migración PostgreSQL, pausar escrituras y trabajadores. Crear una copia cifrada de la base y los archivos privados de audio y documentos, verificar recuentos por familia y ensayar la restauración aislada. Para SQLite usar una copia coherente mediante la API de backup o VACUUM INTO. No copiar solo el archivo principal con WAL activo.
2. En PostgreSQL aplicar en una única transacción la [migración de fuentes y voces](../supabase/migrations/202612190002_sources_speakers.sql) antes de actualizar la API. Requiere un rol de migración con permisos sobre las tablas. La copia inicial toma bloqueos de escritura. Las tablas nuevas tienen RLS y no conceden acceso directo a los clientes. SQLite ejecuta el bloque transaccional al abrir la base. No se eliminan ni renombran columnas previas.
3. Verificar que todas estas consultas devuelvan cero en el primer pase, antes de reabrir escrituras.

```sql
SELECT count(*) FROM segments s LEFT JOIN source_segments o ON o.id=s.id
 WHERE o.id IS NULL OR o.text<>s.text OR o.start_time<>s.start_time OR o.end_time<>s.end_time
 OR coalesce(o.speaker,'')<>coalesce(s.speaker,'');
SELECT count(*) FROM claims c LEFT JOIN source_claims o ON o.id=c.id
 WHERE o.id IS NULL OR o.quote<>c.quote OR o.statement<>c.statement;
SELECT count(*) FROM documents d LEFT JOIN source_documents o ON o.id=d.id
 WHERE d.extracted_text<>'' AND (o.id IS NULL OR o.extracted_text<>d.extracted_text);
SELECT count(*) FROM document_claims c LEFT JOIN source_document_claims o ON o.id=c.id
 WHERE o.id IS NULL OR o.quote<>c.quote OR o.statement<>c.statement;
```

4. Comparar los recuentos previos, desplegar API y después interfaz. Comprobar una sesión con dos voces, cambio de ficha, reapertura, reproducción y una corrección sobre datos de prueba. Reactivar trabajadores y escrituras. No relanzar extracciones antiguas.
5. Si la comprobación inicial falla, mantener las escrituras pausadas y analizar la diferencia antes de publicar. Para revertir la aplicación, volver a la versión anterior conservando tablas y disparadores. Si hubo cambios posteriores, reconciliarlos antes de cualquier restauración.

## Validación reproducible

Ejecutar npm test, npm run typecheck, npm run lint y npm run build:web. Los casos de migración y API están en apps/server/test/sources-speakers.test.ts. Los de recuperación y atribución están en apps/server/test/archive-quality.test.ts. La comprobación complementaria en PostgreSQL embebido se hizo sobre tablas mínimas aisladas. Requiere ensayo en una copia del esquema real antes de producción.
