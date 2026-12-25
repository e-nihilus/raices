# Origins

[Auditoría de IA, capacidades y costes](docs/AUDITORIA-IA-ORIGINS.md) · [Estado de las fases](docs/ESTADO-Y-FASES-V1.md)

Primera versión de una aplicación móvil que conserva conversaciones familiares y transforma sus recuerdos en información con fuentes.

Los cuatro diseños originales de Stitch siguen intactos en `stitch_ra_ces_memoria_familiar_app/`. Se han adaptado a componentes nativos: no se carga el HTML en un WebView.

## Arranque rápido

Necesitas Node.js 22.13 o superior (recomendado Node 24 LTS) y npm. Las dependencias ya están instaladas en este ordenador.

```sh
npm install
npm run setup:local
```

`setup:local` crea dos archivos `.env` sin sobrescribir los existentes. Configura el envío de correo antes de crear cuentas. Consulta «Cuenta y seguridad».

En dos terminales, desde esta carpeta:

```sh
npm run server
```

```sh
npm run web
```

Abre http://localhost:8081. Para el teléfono ejecuta `npm run dev` y abre el proyecto con una versión de Expo Go compatible con SDK 57 o una compilación de desarrollo. La grabación con pantalla bloqueada necesita validar una compilación nativa con las opciones del plugin de audio, no sólo la vista web.

## Desplegar la demo web en Vercel

La aplicación ya incluye una configuración estática para Vercel en `vercel.json`. Esta edición está pensada para abrirse desde el navegador del móvil y enseñar el flujo completo con datos ficticios; no exige una cuenta, un backend ni claves privadas.

1. Sube esta carpeta a un repositorio de GitHub y créalo como proyecto en [Vercel](https://vercel.com/new).
2. Mantén como **Root Directory** la raíz del repositorio. Vercel leerá automáticamente `vercel.json`.
3. Pulsa **Deploy**. La compilación ejecuta `npm run build:web` y publica `apps/mobile/dist`.
4. Comparte la URL de producción o cualquier URL de Preview. En móviles se abre directamente en Safari o Chrome.

La demo abre con el archivo familiar ficticio de Elena y no envía esas historias a ningún servidor. Las grabaciones que haga un visitante se guardan sólo en el navegador de ese dispositivo mientras no configures una API pública.

Cuando quieras habilitar cuentas, subida de audios y procesamiento real, aloja `apps/server` en un servicio Node persistente y define estas variables de compilación en **Vercel → Project Settings → Environment Variables**:

```dotenv
EXPO_PUBLIC_API_URL=https://tu-api.example.com
```

No añadas `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, claves de IA ni ninguna otra credencial privada a Vercel para esta web: pertenecen únicamente al backend. La API actual no se despliega en Vercel porque procesa audios y mantiene una cola de trabajos; el límite de carga de Vercel Functions tampoco permite los audios de hasta 100 MB de Origins.

## Probar cuentas y audios reales

Para esta fase se usan dos despliegues: **Vercel** sirve la web y **Railway** ejecuta el backend persistente que recibe los audios, procesa la cola y se conecta al Storage privado de Supabase. El repositorio incluye `Dockerfile` y `railway.json`, por lo que Railway detecta el servicio sin cambiar comandos.

1. En Railway, crea un proyecto desde el mismo repositorio de GitHub y despliega el servicio desde la raíz. Railway usará el `Dockerfile` y comprobará `GET /health` antes de publicar la nueva versión.
2. En Railway → Variables añade:

```dotenv
NODE_ENV=production
DATABASE_URL=conexion-del-session-pooler-de-supabase
DATABASE_SSL=true
SUPABASE_URL=https://tu-proyecto.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sb_secret_...
SUPABASE_CA_CERT_BASE64=contenido-base64-del-certificado-de-supabase
OPENAI_API_KEY=tu-clave-privada
ELEVENLABS_API_KEY=tu-clave-privada-de-elevenlabs
ELEVENLABS_VOICE_ID=identificador-opcional-de-tu-voz
INTERVIEW_MODEL=gpt-6-luna
EXTRACTION_MODEL=gpt-6-luna
DOCUMENT_MODEL=gpt-6-luna
VERIFICATION_MODEL=gpt-6-luna
SUMMARY_MODEL=gpt-6-luna
REVIEW_MODEL=gpt-6-luna
SOURCE_SEARCH_MODEL=gpt-6-luna
ALLOWED_ORIGINS=https://tu-proyecto.vercel.app
```

Usa la URL de **Session pooler** de Supabase en `DATABASE_URL`: Railway es un backend persistente que normalmente necesita conexión IPv4. Descarga el certificado desde **Supabase → Database → Settings → SSL Configuration** y conviértelo a Base64 antes de guardarlo en Railway. En macOS:

```sh
base64 -i apps/server/supabase-ca.crt | pbcopy
```

Pega el resultado en `SUPABASE_CA_CERT_BASE64`. No copies el certificado ni las claves al repositorio.

3. Railway generará una URL pública para el API. Ábrela añadiendo `/health`; debe responder `{"ok":true,...}`.
4. En Vercel → **Project Settings → Environment Variables**, añade para Production y Preview:

```dotenv
EXPO_PUBLIC_API_URL=https://tu-api.up.railway.app
```

5. Ejecuta las migraciones SQL en Supabase, incluida `supabase/migrations/202611080001_documents.sql` **antes de desplegar esta versión**. Actualiza `ALLOWED_ORIGINS` en Railway con tu dominio final de Vercel y vuelve a desplegar ambos proyectos. Configura el acceso por correo según «Cuenta y seguridad».

Las variables `EXPO_PUBLIC_*` se integran en el JavaScript de la web; sólo deben contener la URL pública del API. `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y las claves de IA permanecen exclusivamente en Railway. `TRANSCRIPTION_MODEL=whisper-1` ya no se utiliza; el servidor envía el audio a Scribe v2 cuando `ELEVENLABS_API_KEY` está configurada.

Las variables de modelo son opcionales. Si faltan o conservan el alias anterior `gpt-4.1-mini`, el servidor usa `gpt-6-luna`. Las demás selecciones explícitas se respetan. Despliega el nuevo backend con una clave `OPENAI_API_KEY` que tenga acceso a Responses y al modelo. El endpoint de salud no comprueba permisos ni saldo. Verifica una grabación de prueba antes de cargar datos reales.

La extracción de audio usa razonamiento medio. La lectura y extracción documental y la revisión independiente de parentescos usan razonamiento alto. Los resúmenes de audio, entrevistas, búsquedas y revisiones interactivas usan razonamiento bajo. Las reglas locales de identidad y ciclos siguen aplicándose al guardar. Si el verificador falla, se reintenta el trabajo. Si falla solo el resumen, se muestran hasta tres afirmaciones conservadas.

Para comparar los modelos con una transcripción y texto documental ficticios, ejecuta `node --env-file=apps/server/.env --import tsx apps/server/compare-ai.ts` desde la raíz. Consume tokens de OpenAI y no accede a la base de datos. El coste estimado usa las tarifas de texto sin caché de diciembre de 2026.

La clave de ElevenLabs debe tener permisos **Speech to Text: Access** y **Text to Speech: Access** para usar ambos modos. Si la creaste en **Shared Variables** de Railway, vincula `ELEVENLABS_API_KEY` al servicio `@raices/server` y aplica el despliegue. `ELEVENLABS_VOICE_ID` es opcional; por defecto se usa la voz Talia de ElevenLabs.

Para conectar un teléfono físico al backend local:

1. En `apps/server/.env`, cambia `HOST=127.0.0.1` por `HOST=0.0.0.0`.
2. En `apps/mobile/.env`, sustituye `localhost` en `EXPO_PUBLIC_API_URL` por la IP privada de este ordenador. Usa una red de confianza.
3. Reinicia ambos procesos y crea una cuenta desde la aplicación.

## Qué puedes probar ahora

- Inicio con un botón grande para grabar; pausa, continuación y marcas de momentos.
- Guardado persistente del audio: documentos de la app en móvil e IndexedDB en web.
- Importación de un audio de hasta 100 MB.
- Subida privada de fotos de documentos y PDF (hasta 20 MB); lectura de texto, citas y relaciones propuestas en el árbol.
- Pantalla de guardado, título editable, biblioteca, búsqueda y estados reales.
- Reproducción, avance y retroceso de 15 segundos; reproducción desde un fragmento.
- Pantallas de familia y línea temporal con fuentes.
- Datos de ejemplo separados, activables desde el inicio o ajustes. No se insertan en la base de datos.
- Exportación de JSON y del audio local, y eliminación de un recuerdo.
- Backend local con SQLite, cuentas por correo, sesiones privadas y cola persistente.

Si falta `ELEVENLABS_API_KEY` o `OPENAI_API_KEY`, los audios recibidos quedan **en cola**: no se inventan resúmenes, transcripciones ni progresos.

## Activar IA sin Supabase

FFmpeg ya está disponible en este ordenador. Comprueba `ffmpeg -version`; en otro servidor instálalo o utiliza el Dockerfile.

En `apps/server/.env`:

```dotenv
OPENAI_API_KEY=tu_clave_privada
ELEVENLABS_API_KEY=tu_clave_privada_de_elevenlabs
ELEVENLABS_VOICE_ID=identificador_opcional_de_tu_voz
INTERVIEW_MODEL=gpt-6-luna
EXTRACTION_MODEL=gpt-6-luna
DOCUMENT_MODEL=gpt-6-luna
VERIFICATION_MODEL=gpt-6-luna
SUMMARY_MODEL=gpt-6-luna
REVIEW_MODEL=gpt-6-luna
SOURCE_SEARCH_MODEL=gpt-6-luna
```

Reinicia `npm run server`. El worker empezará a consumir los audios pendientes. Las llamadas al proveedor tendrán el coste de tu cuenta. No se han realizado llamadas reales ni se han usado credenciales externas durante el desarrollo.

Scribe v2 transcribe el audio con marcas de tiempo y diarización. La interfaz muestra **Hablante 1**, **Hablante 2**, etc. para distinguir las voces dentro de cada grabación; esas etiquetas no identifican por sí solas a las personas por nombre. OpenAI extrae después los datos y relaciones, validados con Zod. Los formatos compatibles se envían directamente a ElevenLabs; FFmpeg convierte a MP3 los formatos que no admita el adaptador.

El modo **Entrevista** requiere conexión y ambas claves configuradas en el backend. Origins formula una pregunta, ElevenLabs la pronuncia y la app graba la respuesta. Tras unos tres segundos de silencio, o al pulsar **Terminar respuesta**, Scribe transcribe ese turno y OpenAI prepara la siguiente pregunta a partir del historial. Al terminar, FFmpeg reúne sólo las respuestas en un MP3 y lo guarda como un recuerdo que pasa por el procesamiento habitual. La voz sintetizada no se mezcla con el recuerdo. La pregunta puede escucharse de nuevo desde la pantalla; si falla la red después de grabar, se puede reintentar sin repetir la respuesta.

Los documentos admiten PDF, JPG, PNG y WebP. OpenAI lee su texto y extrae datos genealógicos con citas literales. Los nombres completos iguales se enlazan cuando hay una única coincidencia; los apellidos compartidos sugieren posibles identidades para revisión, sin fusionarlas automáticamente. Los parentescos extraídos quedan **por confirmar** y conservan el documento original como fuente. Los archivos sin texto legible se guardan, pero no generan parentescos.

## Activar Supabase

1. Crea un proyecto Supabase; elige región teniendo en cuenta dónde guardarás las conversaciones.
2. Ejecuta, en orden, `supabase/migrations/202610110001_initial.sql`, `supabase/migrations/202610260001_username_auth.sql` y `supabase/migrations/202611080001_documents.sql` en su SQL Editor o con Supabase CLI. Si las dos primeras ya están aplicadas, ejecuta sólo la tercera antes del despliegue del nuevo servidor.
3. Las migraciones crean las tablas, las cuentas de usuario, las políticas de lectura por familia y los buckets privados `family-audio` y `family-documents`.
4. En `apps/server/.env`, configura `DATABASE_URL`, `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`. Usa la cadena PostgreSQL o pooler de **sesión**, manteniendo SSL verificado. Descarga el certificado raíz en **Database → Settings → SSL Configuration**, guárdalo como `apps/server/supabase-ca.crt` y configura `SUPABASE_CA_CERT_PATH=supabase-ca.crt`. La contraseña de la base de datos debe estar correctamente codificada en la URL.
5. En `apps/mobile/.env`, configura `EXPO_PUBLIC_API_URL`.
6. Reinicia ambos procesos. Crea una cuenta con correo verificado y contraseña.

El servidor crea un espacio familiar personal al registrar la cuenta. El esquema permite varios miembros, pero las invitaciones y la selección de varios espacios aún no están implementadas.

Las sesiones nuevas se validan en el backend mediante un token aleatorio guardado como hash en la base de datos. La contraseña se guarda con scrypt y sal aleatoria, nunca en claro. El nombre se compara sin distinguir mayúsculas y la restricción única de la base de datos evita duplicados simultáneos. Las escrituras pasan por el backend. La conexión PostgreSQL del servidor debe tener permisos suficientes para administrar estas tablas; nunca la distribuyas con la app. El servidor usa la clave de servicio para administrar el bucket privado. Las cuentas antiguas de Supabase Auth siguen siendo reconocidas por el API, pero el acceso nuevo utiliza las cuentas de Origins.

La migración de documentos debe aplicarse al proyecto Supabase antes de publicar este cambio. SQLite local no se migra automáticamente a Supabase. Exporta tus datos y audios antes de cambiar de modo; la importación de ese archivo JSON es trabajo posterior.

## Estructura

```text
apps/mobile/          React Native + Expo Router + TypeScript
  src/app/            Pantallas y navegación
  src/components/     Interfaz compartida y reproductor
  src/state/          Grabación, biblioteca y sincronización
  src/lib/            Audio local, API, sesiones y ejemplos
apps/server/          Node.js + Express + worker
  src/ai.ts           Adaptador de transcripción y extracción
  src/store.ts        Persistencia y reconciliación básica
  src/db.ts           SQLite local / PostgreSQL cloud
  src/schema.sql      Esquema del modo local
  test/               Pruebas de fuentes, cola, datos y API
packages/shared/      Tipos, esquemas y validación de evidencias
supabase/migrations/  Esquema PostgreSQL, RLS y bucket privado
docs/                 Arquitectura, pruebas y siguientes etapas
```

## Comprobaciones

```sh
npm run typecheck
npm run lint
npm test
npm run build:web
npm exec --package=expo-doctor -- expo-doctor apps/mobile
```

Hay pruebas con proveedores sustituidos que verifican el pipeline sin gastar créditos ni enviar voces al exterior. Sigue `docs/VALIDACION.md` para probar grabación y comportamiento nativo.

## Límites de esta entrega

Es un prototipo funcional, pendiente de validación con una conversación real de 20–30 minutos. El pipeline guarda cada evento como una versión independiente, reutiliza nombres completos inequívocos y propone revisión para coincidencias cortas. La detección de contradicciones es deliberadamente básica; no implementa una reconciliación semántica completa.

El servidor actual usa un solo proceso con un worker. La app debe permanecer abierta hasta que la subida al servidor termine; después el procesamiento continúa en el servidor. No hay notificaciones push ni subida nativa en segundo plano. Si cierras antes, la copia local permite reintentar.

Las fuentes evitan referencias a fragmentos inexistentes; no garantizan que la interpretación de la IA sea correcta. Las afirmaciones siguen pendientes de revisión y sólo el usuario puede marcarlas como confirmadas.

El prototipo implementa controles de acceso y almacenamiento privado, pero aún no representa una revisión jurídica o de producción completa. Los datos locales no llevan cifrado propio; dependen de la protección del dispositivo. Los tokens de sesión móviles se guardan con SecureStore; en web se guardan en el navegador. Revisa `docs/ROADMAP.md` antes de publicar.

### Edición del árbol mediante dictado

Antes de publicar, aplica las migraciones pendientes en orden, incluida `supabase/migrations/202612190001_voice_tree.sql`. Despliega el servidor y la aplicación. Se reutilizan las claves de ElevenLabs y OpenAI. En local, SQLite crea la tabla al iniciar.

En Árbol → Editar árbol con voz, elige quién habla, graba una o varias frases, revisa el texto y pulsa «Preparar vista previa». También se puede escribir. Para empezar un árbol vacío, crea primero tu ficha. Se admiten altas de padres, madres, hijos, hermanos y parejas. Si un vínculo necesita otra generación, identifica al familiar intermedio. Se aplican las mismas restricciones de progenitores que en el alta manual. La grabación admite hasta 10 MB por envío y el dictado completo hasta 12 000 caracteres.

El servidor envía el audio temporal a ElevenLabs y el texto, nombres, alias y vínculos a OpenAI. La propuesta no modifica la biblioteca. Solo al confirmar se guardan las altas y el registro necesario para deshacerlas. No se guarda la transcripción ni se añade un recuerdo. Desde la misma pantalla se puede deshacer la última sesión propia si sus fichas y vínculos no se han modificado ni utilizado después. No hay edición en directo ni eliminación de fichas previas mediante dictado.

Si falta información, Origins pregunta de una en una hasta ocho veces. Puedes escuchar la pregunta, contestar mediante voz o texto (hasta 2000 caracteres por respuesta), omitir la duda o revisar solo los vínculos claros. «Corregir desde aquí» descarta las respuestas posteriores porque pueden depender de la que se corrige. Al cambiar de hablante se reinician las aclaraciones. Las preguntas sirven como contexto y las citas deben proceder del dictado o de tus respuestas. El diálogo se mantiene en memoria durante la sesión. La lectura opcional envía la pregunta a ElevenLabs y requiere permiso de síntesis de voz. El servidor conserva la lectura en memoria durante un máximo de diez minutos de acceso.

### Árbol en directo

En Árbol → Editar árbol con voz, selecciona al hablante con el dictado vacío y pulsa «Construir árbol en directo» y «Empezar directo». Espera a que aparezca «En directo» antes de hablar. Se admiten sesiones de hasta cinco minutos. Las fichas verdes son altas provisionales y las azules corresponden a personas existentes. Las propuestas se recalculan a partir del dictado acumulado, como máximo una vez cada cuatro segundos, sin solapar solicitudes. La latencia depende del audio, la red y el modelo. Puedes rectificar en voz alta. «Terminar y revisar» inicia una lectura completa con las aclaraciones habituales. Solo «Aplicar cambios» escribe en el árbol.

El servidor genera un token de un solo uso para ElevenLabs Scribe Realtime. La clave privada permanece en el servidor. El audio se transmite directamente a ElevenLabs sin guardar un archivo. Cada actualización envía texto y contexto familiar a OpenAI, lo que puede aumentar el coste frente a la grabación. Si se corta el directo, se conserva en pantalla el texto recibido para corregirlo o continuarlo con el dictado normal. Los segundos de audio que no llegaron a transcribirse no se pueden recuperar.

En web se necesita HTTPS o localhost, permiso de micrófono, AudioWorklet y acceso a WebSocket. En móvil se usa el flujo PCM de expo-audio. La clave de ElevenLabs debe permitir generar tokens de realtime_scribe. La variable opcional LIVE_TREE_MODEL solo cambia las propuestas en directo y por defecto usa gpt-6-luna. No hay migraciones adicionales para esta fase.

### Ajustes, perfil y conexiones

Aplica `supabase/migrations/202612240001_account_avatars.sql` antes de publicar la API del perfil. Las imágenes JPG y PNG de hasta 8 MB se convierten en miniaturas privadas de 320 × 320 mediante Sharp. Conserva las dependencias opcionales de npm al instalar el servidor. El perfil admite un solo apellido y la ficha elegida en Ajustes tiene prioridad sobre la coincidencia de nombres.

En Familia → Herramientas se gestionan las solicitudes, la búsqueda y el árbol compartido. En Ajustes → Privacidad y permisos se retiran fichas compartidas y se revisa el uso de cada pieza del archivo. Desconectar una cuenta no impide que siga conectada por otra rama.

Las pruebas de archivo y voces solo aparecen en desarrollo o en una compilación de pruebas con `EXPO_PUBLIC_ENABLE_PILOTS=true`. Para ejecutar ese tramo de `scripts/check-m0-web.mts`, usa la variable tanto al exportar la web como al lanzar el recorrido. En producción déjala sin definir.

### Cuenta y seguridad

Antes de actualizar el servidor, aplica `supabase/migrations/202612240002_account_security.sql`. Las sesiones anteriores siguen vigentes hasta su vencimiento o revocación. En Ajustes → Cuenta y seguridad puedes consultar la actividad aproximada de cada sesión, cerrar otras sesiones y cambiar tu contraseña.

Aplica también `supabase/migrations/202612240003_email_login.sql`. Configura estas variables en Railway o en `apps/server/.env`. No copies secretos en la app.

- `RESEND_API_KEY` y `AUTH_EMAIL_FROM` permiten enviar códigos con [Resend](https://resend.com/domains). Usa un remitente de un dominio verificado, por ejemplo `Origins <acceso@tu-dominio.es>`.

Google está oculto y desactivado por defecto. Puedes omitir todas las variables de Google. Para activarlo más adelante, completa estos pasos.

- Crea un cliente OAuth de tipo aplicación web en [Google Cloud](https://console.cloud.google.com/auth/clients). Guarda `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en el servidor. Registra como URI de redirección autorizada el valor exacto de `GOOGLE_REDIRECT_URI`, por ejemplo `https://tu-api.up.railway.app/auth/google/callback`. En local puedes usar `http://localhost:3001/auth/google/callback`. Configura los usuarios de prueba si el cliente sigue en pruebas.
- El primer dominio de `ALLOWED_ORIGINS` debe coincidir con la web que abre Google, incluidos esquema y puerto. En local usa `http://localhost:8081`. En móvil el retorno utiliza `raices://oauth` y requiere una compilación con `expo-web-browser`. Despliega servidor y clientes juntos. Una vez configuradas las tres credenciales, establece `GOOGLE_AUTH_ENABLED=true` en el servidor y reinícialo para mostrar los botones de acceso y vinculación.

Las cuentas anteriores conservan el inicio por usuario. Sus titulares deben verificar su dirección en Ajustes → Cuenta y seguridad → Añadir correo antes de recuperar el acceso o vincular Google. Cuando esté habilitado, elige «Vincular Google» desde esa cuenta con el mismo correo para conservar el árbol. Si utilizas Google directamente con otra dirección se crea otra cuenta. El alias de las cuentas nuevas se asigna automáticamente.

«He olvidado mi contraseña» envía un código de ocho cifras válido durante diez minutos y cinco intentos. El restablecimiento cierra las sesiones. Los antiguos códigos guardados ya no sirven. Las cuentas creadas con Google pueden añadir contraseña verificando su correo.

El bloqueo biométrico opcional requiere una nueva compilación nativa con `expo-local-authentication`. La versión web no ofrece este interruptor. El borrado de cuenta conserva espacios con otros miembros y encola la retirada de archivos del espacio personal. El servidor reintenta los fallos de almacenamiento. Las copias independientes en otros dispositivos y los archivos descargados requieren borrado local.

### Preferencias de grabación, IA y árbol

Aplica `supabase/migrations/202612240004_account_preferences.sql` antes de actualizar la API y el proceso de análisis. El servidor guarda las preferencias por cuenta y solo actualiza los campos modificados. Los controles están en Ajustes → Preferencias. Cada sección permite recuperar sus valores iniciales.

- Grabación comienza con Escuchar y una pausa de ocho segundos para las entrevistas naturales. Cambiar el modo inicial no activa el micrófono ni habilita automáticamente la entrevista natural.
- Inteligencia artificial mantiene el envío automático de grabaciones libres y audios importados. Antes de subirlos, la aplicación comprueba la preferencia con el servidor. Si no puede confirmarla, conserva el audio en el dispositivo. Para enviarlo, abre el recuerdo y pulsa «Enviar para procesar con IA». Activar el envío automático después no sube grabaciones pendientes. Las entrevistas, los documentos y el dictado del árbol usan servicios en línea cuando se solicitan.
- La extensión del resumen se consulta al procesar el audio según la cuenta que lo subió. No modifica resúmenes guardados. La revisión de fuentes y contradicciones se conserva en todos los formatos.
- Árbol familiar permite cambiar el encuadre inicial en Familia y mostrar u ocultar los parentescos y apellidos deducidos en el mapa. Estas opciones no modifican las fichas ni los vínculos familiares.

### Almacenamiento, sincronización y exportación

En Ajustes → Archivo y copias puedes ver el tamaño de las grabaciones locales y del archivo familiar. El cálculo del servidor usa los tamaños de Storage o los archivos de disco del servidor local. Si falta un tamaño se indica que el total es parcial. Solo se ofrecen para limpieza los audios procesados cuyo identificador y tamaño coinciden con el servidor. La limpieza requiere confirmación y mantiene los originales remotos. El cálculo local se limita a audios de Recuerdos.

Sincronizar ahora actualiza la biblioteca sin enviar las grabaciones pendientes. Puedes revisarlas y enviarlas una a una. También puedes reintentar el análisis de documentos y audios con errores.

La copia ZIP se prepara en el dispositivo y tiene un límite de 4 GB. Incluye `recuerdos.json`, `inventario.json` y los originales autorizados. Para cuentas conectadas incluye también `cuenta.json` con perfil, avatar y preferencias. Los audios pendientes de este dispositivo se añaden sin subirlos. El JSON independiente solo contiene los datos de la biblioteca. Las exclusiones de medios limitan los datos derivados de toda la biblioteca para evitar referencias cruzadas. Las copias no están cifradas. No incluyen credenciales, entrevistas sin terminar, borradores privados ni grabaciones pendientes en otros dispositivos. Son archivos de consulta, sin restauración automática.

Esta fase usa el esquema existente y la dependencia `fflate` incluida en el proyecto. Actualiza el servidor y los clientes. No se requieren variables de entorno nuevas.

## Ajustes de cada dispositivo

En Ajustes → En este dispositivo, Origins guarda la apariencia, la accesibilidad y las notificaciones en el almacenamiento local de la aplicación o del navegador. Se comparten entre las cuentas que usan la misma instalación. Cada sección permite restablecer sus valores iniciales.

Los avisos están desactivados de inicio. Con Origins abierto, la biblioteca puede avisar cuando detecta que un análisis pendiente ha terminado o ha fallado. Los recordatorios diarios o de los domingos usan la hora local. En la web aparecen dentro de Origins el día correspondiente, a partir de la hora elegida. En iOS y Android se programan en el dispositivo con permiso del usuario y siguen activos al cerrar sesión. Se pueden desactivar en Ajustes → En este dispositivo → Notificaciones.

Para distribuir estos cambios hay que publicar la web y generar nuevas compilaciones móviles con expo-notifications y expo-system-ui. Los recordatorios locales funcionan sin credenciales de envío remoto, tareas programadas en Railway ni cambios en Supabase.
