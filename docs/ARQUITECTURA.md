# Arquitectura de Origins

[Índice](README.md) · [Configuración](CONFIGURACION.md) · [Validación](VALIDACION.md)

| Componente | Responsabilidad |
| --- | --- |
| [Aplicación Expo](../apps/mobile/src) | Interfaz web, iOS y Android, grabación, biblioteca local y sincronización. |
| [API de Express](../apps/server/src/app.ts) | Sesiones, permisos familiares, archivos, consultas y acciones de revisión. |
| [Procesamiento](../apps/server/src/worker.ts) | Cola de audio, reintentos y coordinación de la extracción. |
| [Código compartido](../packages/shared/src) | Tipos y validación de datos entre cliente y servidor. |
| [Persistencia](../apps/server/src/db.ts) | SQLite y archivos en disco para desarrollo o PostgreSQL y almacenamiento privado de Supabase. |

## De la grabación al recuerdo

1. La aplicación guarda el audio en el dispositivo. Para grabaciones libres e importadas comprueba la preferencia de envío. Si el envío es manual o no puede confirmarla, el archivo queda pendiente.
2. La API valida la sesión y la familia. Un identificador estable permite reintentar la subida sin duplicar la conversación. La sincronización por sí sola no envía grabaciones pendientes.
3. El servidor guarda el original y encola el trabajo. El proceso de audio reserva la tarea por tiempo limitado y renueva la reserva mientras trabaja. Si se interrumpe, la tarea puede recuperarse.
4. ElevenLabs devuelve segmentos con tiempos y etiquetas de voz. OpenAI propone personas, afirmaciones, eventos y relaciones. El servidor valida estructura, referencias y citas antes de guardar los resultados.
5. La cola conserva la transcripción y la extracción terminadas para reutilizarlas si falla un paso posterior. Tras tres intentos fallidos, el usuario puede revisar el error y reintentar desde la aplicación.

Los documentos siguen un [flujo de lectura y extracción](../apps/server/src/document-ai.ts) independiente. El [dictado del árbol](../apps/server/src/voice-tree.ts) genera propuestas temporales. Solo la confirmación escribe los cambios familiares.

## Cómo se interpreta una fuente

- Cada fragmento de audio tiene tiempos y una etiqueta de voz. En **Recuerdo → Transcripción** puedes asignar o retirar una ficha por conversación. Marcar participantes antes de grabar no identifica automáticamente a quien habla.
- El [Archivo](../apps/mobile/src/lib/archive-answer.ts) consulta la biblioteca disponible y permite abrir la cita de origen. Cuando una identidad o una relación es ambigua, revisa el pasaje antes de aceptar la propuesta. Una cita acredita lo que dice la fuente.
- Las copias iniciales de segmentos, afirmaciones y textos documentales permiten comparar correcciones. `baseline` identifica la versión disponible al migrar, que ya podía estar corregida. `capture` identifica la primera captura o lectura conservada. Estas copias no registran cada edición.
- Una coincidencia de nombre puede requerir revisión. Tener hijos en común no demuestra matrimonio. Los vínculos de pareja y las filiaciones se gestionan por separado.

## Acceso y conservación

El servidor gestiona las [cuentas y sesiones](../apps/server/src/auth.ts). Las claves de proveedores permanecen en el servidor. Trata los enlaces temporales de audio como información privada. El árbol compartido y el acceso a los archivos tienen permisos distintos.

La demo utiliza datos de ejemplo. En instalaciones conectadas, las preferencias de cuenta se guardan en el servidor y los [ajustes del dispositivo](../apps/mobile/src/state/DevicePreferences.tsx) en almacenamiento local. Protege las copias descargadas y el acceso al dispositivo. La eliminación remota no borra archivos ya exportados.

El [esquema local](../apps/server/src/schema.sql) y las [migraciones de PostgreSQL](../supabase/migrations) se mantienen por separado. El procedimiento de publicación está en la [guía de configuración](CONFIGURACION.md).
