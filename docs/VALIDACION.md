# Validar una versión de Origins

[Índice](README.md) · [Configurar el entorno](CONFIGURACION.md)

Usa cuentas de prueba y datos ficticios. Anota la versión, el dispositivo, el resultado esperado y el observado. Separa los resultados de simulaciones de las pruebas con proveedores y dispositivos reales.

## Comprobaciones automáticas

Desde la raíz del proyecto, con las dependencias instaladas, ejecuta los siguientes comandos.

```sh
npm run typecheck
npm run lint
npm test
npm run build:web
```

Para comprobar también los paquetes de JavaScript nativos, ejecuta `npx expo export --platform ios --platform android` desde `apps/mobile`. Esta comprobación no instala la app en un teléfono.

La [suite](../apps/server/test) usa datos controlados. Entre otros casos, cubre [fuentes y voces](../apps/server/test/sources-speakers.test.ts), [consultas del archivo](../apps/server/test/archive-quality.test.ts), [estados de pareja](../apps/server/test/couple.test.ts) y [avisos locales](../apps/server/test/device-preferences.test.ts). Para medir el gasto real, sigue la [guía de consumo](AUDITORIA-IA-ORIGINS.md).

## Recorrido manual

| Área | Prueba y resultado esperado |
| --- | --- |
| Cuenta | Registrar un correo, verificar el código y recuperar la contraseña. Comprobar el cierre de las sesiones anteriores y que Google sigue oculto si está desactivado. |
| Acceso | Con dos familias independientes, comprobar que una no puede abrir los documentos, grabaciones ni exportaciones privadas de la otra. Verificar los permisos al retirar una ficha compartida. |
| Grabación | Pausar, continuar, añadir un hito, guardar y volver a abrir. Reproducir desde el hito. Repetir sin red y comprobar que el audio sigue disponible. |
| Sincronización | Desactivar el envío automático, grabar y sincronizar. El audio debe permanecer local hasta su envío manual. Reintentar una subida y comprobar que existe un solo recuerdo. |
| Análisis | Procesar una charla de 20 a 30 minutos y un documento autorizado. Contrastar las citas y los tiempos. Corregir una atribución de voz, recargar y comprobar la lectura inicial. |
| Familia | Dictar una separación, hijos comunes y otra pareja actual. Revisar los iconos por vínculo, cancelar la propuesta y comprobar que nada cambió. Repetir en directo, confirmar y deshacer. |
| Copias | Abrir el ZIP, comparar el inventario con los originales permitidos y comprobar exclusiones. Tras limpiar un audio local de prueba, verificar que se conserva en el servidor. |
| Accesibilidad | Probar registro, grabación, reproducción y revisión con personas mayores. Comprobar teclado en web, VoiceOver en iOS, TalkBack en Android, texto ampliado, contraste, tema del sistema y movimiento reducido. |
| Notificaciones | Probar permisos aceptados y denegados, avisos de éxito y error, cambios de horario y cancelación. En web, descartar un recordatorio y recargar el mismo día. |
| Móvil | Probar una llamada entrante, bloqueo de pantalla, cambio de aplicación, auriculares y Bluetooth. Verificar el original antes de borrar los datos de prueba. |

Para las consultas por voz usa también la [matriz de captura compartida](FASE-0-AUDIO-COMPARTIDO.md). Si se pierden originales, se mezclan identidades sin posibilidad de corrección o se exponen datos entre familias, detén la publicación y conserva el caso para reproducirlo.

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

## Comprobaciones de base de datos

Antes de cambiar un entorno con datos, verifica que hay una copia recuperable de la base y los archivos privados. Ensaya la restauración en un entorno aislado. En SQLite con WAL activo utiliza una copia coherente mediante la API de respaldo o `VACUUM INTO`.

En Supabase comprueba las migraciones pendientes, las políticas de acceso, los contenedores privados y los recuentos por familia. Tras desplegar, comprueba `GET /health`, el registro y una subida con una cuenta de prueba.

### Solo para la primera migración de fuentes y voces

Estas consultas comprueban la copia inicial creada por la [migración de fuentes](../supabase/migrations/202612190002_sources_speakers.sql). Ejecútalas con las escrituras pausadas justo después de crear la copia. Cada recuento debe dar cero en ese momento. Después de corregir textos o citas pueden aparecer diferencias legítimas. No sobrescribas las correcciones para igualar las versiones.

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
