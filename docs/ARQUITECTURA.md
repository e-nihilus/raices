# Arquitectura de Origins

[Índice](README.md) · [Configuración](CONFIGURACION.md) · [Validación](VALIDACION.md)

| Componente | Responsabilidad |
| --- | --- |
| [Aplicación Expo](../apps/mobile/src) | Interfaz web, iOS y Android, grabación, biblioteca local y sincronización. |
| [API de Express](../apps/server/src/app.ts) | Configuración de Express, sesiones, permisos familiares, cuotas y errores comunes. |
| [Rutas por dominio](../apps/server/src/routes) | Conversaciones, documentos, personas, relaciones, entrevistas, revisiones y exportaciones. |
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

## Ejecución y diagnóstico

[El proceso de la API](../apps/server/src/index.ts) abre la base, comprueba la configuración de voz, inicia la cola y programa la limpieza de archivos de cuentas eliminadas. En desarrollo basta con `npm run server`. Con ese comando, SQLite usa por defecto `apps/server/.data/raices.sqlite`. Cambiar `DATA_DIR` cambia la ubicación de los datos locales.

Consulta `GET /health` para identificar el almacenamiento y la configuración detectada. `aiConfigured` comprueba la presencia de ambas claves de IA. `voiceConfigured` corresponde al reconocimiento del titular. `interviewConfigured` y `liveInterviewConfigured` distinguen las modalidades de entrevista. Una respuesta correcta no garantiza que los proveedores acepten una solicitud.

Los [tipos compartidos](../packages/shared/src/index.ts) distinguen los siguientes estados.

| Recurso | Secuencia habitual |
| --- | --- |
| Grabación libre | `local` → `queued` → `transcribing` → `extracting` → `ready` |
| Documento | `queued` → `reading` → `extracting` → `ready` |

Si el elemento sigue en `local`, revisa el envío en [LibraryProvider](../apps/mobile/src/state/LibraryProvider.tsx). En `queued`, comprueba el proceso de la API, las claves necesarias y las [cuotas](../apps/server/src/quota.ts). Si llega a `failed`, revisa el error antes de solicitar otro intento con el mismo identificador.

## Rutas principales de la API

El [cliente](../apps/mobile/src/lib/api.ts) envía la sesión en `Authorization: Bearer <token>`. Salvo las rutas públicas de estado y acceso, las operaciones de biblioteca requieren autenticación. La [API](../apps/server/src/app.ts) resuelve la familia a partir de la sesión. Sin sesión válida, `GET /library` devuelve 401.

Las descargas locales de audio, documentos y preguntas de entrevista usan enlaces firmados con caducidad para los reproductores que no pueden enviar la cabecera de sesión. Se registran antes de la autenticación. La emisión de esos enlaces sí requiere sesión. Cada instancia conserva su propia clave de firma y su caché de preguntas. Las [pruebas de acceso](../apps/server/test/route-access.test.ts) comprueban los permisos con dos familias independientes.

| Operación | Método y ruta | Comportamiento |
| --- | --- | --- |
| Cuenta | `POST /auth/email`, `POST /auth/register`, `POST /auth/login` | Solicitar código, registrar la cuenta e iniciar sesión. Véase [identidad](../apps/server/src/identity.ts). |
| Actualizar la biblioteca | `GET /library` | Recuperar el estado de la familia para sincronizar la interfaz. |
| Subir audio | `POST /conversations` | Enviar `multipart/form-data` con `audio` e `id` UUID. Reutilizar ese UUID si se interrumpe la respuesta. |
| Subir documento | `POST /documents` | Enviar `multipart/form-data` con el campo `file`. La respuesta 201 indica que se ha encolado. |
| Reintentar | `POST /conversations/:id/retry`, `POST /documents/:id/retry` | Solicitar otro intento para el elemento existente. |
| Consultar originales | `GET /conversations/:id/audio-url`, `GET /documents/:id/file-url` | Obtener un enlace temporal sujeto a permisos. Evitar guardar la URL en registros. |
| Editar por voz | `POST /family/voice/preview`, `POST /family/voice/apply` | Separar la propuesta de la confirmación. |
| Cruzar transcripciones | `POST /tree/rebuild`, `GET /tree/rebuild`, `POST /tree/rebuild/review` | Iniciar el análisis, consultar el progreso y resolver propuestas. |

El [análisis de transcripciones](../apps/server/src/tree-rebuild.ts) y la [inferencia entre conversaciones](../apps/server/src/global-tree.ts) generan propuestas con fuentes. La [pantalla de revisión](../apps/mobile/src/components/TreeRebuild.tsx) permite abrir los pasajes. Al cambiar las reglas de parentesco, comprueba tanto la [inferencia](../apps/server/test/global-tree.test.ts) como la [revisión de propuestas](../apps/server/test/tree-rebuild.test.ts).

La [perspectiva del árbol](../apps/mobile/src/state/TreePerspective.tsx) mantiene separadas la persona centrada en el mapa y la persona desde la que se calculan los parentescos. La ficha de referencia persistente se modifica mediante `PUT /family/reference-person`.
