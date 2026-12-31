# Configuración y uso de Origins

[Índice](README.md) · [Arranque local](../README.md)

Las rutas y los comandos de esta guía parten de la raíz del proyecto.

Antes de distribuir una versión, revisa el [estado de publicación](SEGURIDAD-FASE-4.md). Para las pruebas internas utiliza un entorno aislado con datos ficticios.

## Publicar la web y la API

Para publicar solo la demo, importa el repositorio en Vercel desde la raíz y deja sin definir `EXPO_PUBLIC_API_URL`. [vercel.json](../vercel.json) compila la web y publica `apps/mobile/dist`.

Para trabajar con datos reales, configura los servicios en este orden.

### 1. Supabase

Aplica los archivos pendientes de [supabase/migrations](../supabase/migrations) en orden de nombre antes de actualizar la API. En un proyecto nuevo, ejecuta todos. Los datos de SQLite local no se transfieren automáticamente.

### 2. Railway

Despliega desde la raíz con el [Dockerfile](../Dockerfile) incluido. Configura las variables del servicio con los valores de tu proyecto. Usa el dominio de la web en `ALLOWED_ORIGINS`.

```dotenv
NODE_ENV=production
DATABASE_URL=conexion-del-session-pooler
DATABASE_SSL=true
SUPABASE_URL=https://tu-proyecto.supabase.co
SUPABASE_SERVICE_ROLE_KEY=clave-privada
SUPABASE_CA_CERT_BASE64=certificado-en-base64
ALLOWED_ORIGINS=https://tu-proyecto.vercel.app
RESEND_API_KEY=clave-de-resend
AUTH_EMAIL_FROM=Origins <acceso@tu-dominio.es>
OPENAI_API_KEY=clave-de-openai
ELEVENLABS_API_KEY=clave-de-elevenlabs
```

Usa la URL de **Session pooler** de Supabase en `DATABASE_URL`. Railway es un backend persistente que normalmente necesita conexión IPv4. Descarga el certificado desde **Supabase → Database → Settings → SSL Configuration** y conviértelo a Base64 antes de guardarlo en Railway. En macOS, guarda el archivo en `apps/server/supabase-ca.crt` y ejecuta el siguiente comando.

```sh
base64 -i apps/server/supabase-ca.crt | pbcopy
```

Pega el resultado en `SUPABASE_CA_CERT_BASE64`. No copies el certificado ni las claves al repositorio.

En producción se requiere `DATABASE_SSL=true` y una CA PEM mediante `SUPABASE_CA_CERT_BASE64` o `SUPABASE_CA_CERT_PATH`. Usa el nombre DNS del certificado. Quita los parámetros TLS de la URL, incluido `sslmode`. Solo se admiten `application_name` y `connect_timeout` para evitar que la cadena reemplace la [configuración SSL de pg](https://node-postgres.com/features/ssl).

Para distribuir en iOS o Android define `EXPO_PUBLIC_API_URL` con HTTPS, sin credenciales, parámetros ni fragmentos. HTTP solo se admite durante el desarrollo en localhost, loopback o IPv4 privada. Revisa las [cuotas de IA y el orden de despliegue](SEGURIDAD-FASE-3.md) antes de publicar.

Genera una URL pública en Railway y comprueba que `GET /health` devuelve `"ok": true`. Después prueba el registro y una grabación con datos ficticios. La comprobación de salud no valida el saldo ni los permisos de los proveedores.

### 3. Vercel

Define `EXPO_PUBLIC_API_URL` con la URL pública de Railway y vuelve a compilar la web. Comprueba que `EXPO_PUBLIC_DEMO_MODE` no esté activado. Si cambia el dominio de Vercel, actualiza `ALLOWED_ORIGINS` en Railway.

## Probar en un teléfono

1. En `apps/server/.env`, cambia `HOST=127.0.0.1` por `HOST=0.0.0.0`.
2. En `apps/mobile/.env`, sustituye `localhost` en `EXPO_PUBLIC_API_URL` por la IP privada de este ordenador. Usa una red de confianza.
3. Reinicia ambos procesos y crea una cuenta desde la aplicación.

Ejecuta `npm run dev` para iniciar Expo. Verifica la grabación con pantalla bloqueada en una compilación nativa.

## Cuentas y recuperación

`RESEND_API_KEY` y `AUTH_EMAIL_FROM` permiten enviar códigos con [Resend](https://resend.com/domains). Usa un remitente de un dominio verificado, por ejemplo `Origins <acceso@tu-dominio.es>`.

Google está oculto y desactivado por defecto. Puedes omitir todas las variables de Google. Para activarlo más adelante, completa estos pasos.

- Crea un cliente OAuth de tipo aplicación web en [Google Cloud](https://console.cloud.google.com/auth/clients). Guarda `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en el servidor. Registra como URI de redirección autorizada el valor exacto de `GOOGLE_REDIRECT_URI`, por ejemplo `https://tu-api.up.railway.app/auth/google/callback`. En local puedes usar `http://localhost:3001/auth/google/callback`. Configura los usuarios de prueba si el cliente sigue en pruebas.
- El primer dominio de `ALLOWED_ORIGINS` debe coincidir con la web que abre Google, incluidos esquema y puerto. En local usa `http://localhost:8081`. En móvil el retorno utiliza `raices://oauth` y requiere una compilación con `expo-web-browser`. Despliega servidor y clientes juntos. Una vez configuradas las tres credenciales, establece `GOOGLE_AUTH_ENABLED=true` en el servidor y reinícialo para mostrar los botones de acceso y vinculación.

Las cuentas anteriores conservan el inicio por usuario. Sus titulares deben verificar su dirección en Ajustes → Cuenta y seguridad → Añadir correo antes de recuperar el acceso o vincular Google. Cuando esté habilitado, elige «Vincular Google» desde esa cuenta con el mismo correo para conservar el árbol. Si utilizas Google directamente con otra dirección se crea otra cuenta. El alias de las cuentas nuevas se asigna automáticamente.

«He olvidado mi contraseña» envía un código de ocho cifras válido durante diez minutos y cinco intentos. El restablecimiento cierra las sesiones. Los antiguos códigos guardados ya no sirven. Las cuentas creadas con Google pueden añadir contraseña verificando su correo.

El bloqueo biométrico opcional requiere una nueva compilación nativa con `expo-local-authentication`. La versión web no ofrece este interruptor. El borrado de cuenta conserva espacios con otros miembros y encola la retirada de archivos del espacio personal. El servidor reintenta los fallos de almacenamiento. Las copias independientes en otros dispositivos y los archivos descargados requieren borrado local.

## IA, audio y documentos

Instala FFmpeg para procesar audio en local y comprueba la instalación con `ffmpeg -version`. El Dockerfile ya lo incluye. Consulta los modelos disponibles en la [plantilla del servidor](../apps/server/.env.example).

Consulta [IA y costes](AUDITORIA-IA-ORIGINS.md) para elegir modelos, comparar resultados y revisar el consumo. Para preguntar durante una grabación, consulta el [piloto de voz](PLAN-OYE-ORIGINS.md).

La clave de ElevenLabs debe tener permisos **Speech to Text: Access** y **Text to Speech: Access** para usar ambos modos. Si la creaste en **Shared Variables** de Railway, vincula `ELEVENLABS_API_KEY` al servicio `@raices/server` y aplica el despliegue. `ELEVENLABS_VOICE_ID` es opcional. Por defecto se usa la voz Talia de ElevenLabs.

Scribe v2 transcribe el audio con marcas de tiempo y diarización. La interfaz muestra **Hablante 1**, **Hablante 2**, etc. para distinguir las voces dentro de cada grabación. Esas etiquetas no identifican por sí solas a las personas por nombre. OpenAI extrae después los datos y relaciones, validados con Zod. Los formatos compatibles se envían directamente a ElevenLabs. FFmpeg convierte a MP3 los formatos que no admita el adaptador.

**Entrevistar → Empezar en directo** abre una conversación WebRTC con OpenAI. Requiere una cuenta, HTTPS (o localhost), permiso de micrófono y `OPENAI_API_KEY` en el servidor. El modelo se configura con `INTERVIEW_REALTIME_MODEL` (por defecto `gpt-realtime-2.1`). La ruta autenticada `POST /interview/live` negocia la sesión sin entregar la clave al dispositivo. El audio se envía en directo a OpenAI, con coste de API. La detección semántica permite interrumpir y evita la pausa fija. En móvil se necesita una compilación con `react-native-webview`.

Mantén la pantalla de la entrevista abierta. Al terminar se guarda la pista continua del micrófono, incluidos los silencios. Se recomiendan auriculares para evitar eco. El envío posterior para transcripción y extracción respeta la preferencia de envío automático. Si se corta la conexión o se alcanzan 59 minutos, pulsa **Guardar lo grabado** antes de salir. Cerrar o recargar durante el directo puede perder la grabación.

**Entrevista por turnos** requiere conexión y ambas claves configuradas en el backend. Origins formula una pregunta, ElevenLabs la pronuncia y la app graba la respuesta. Tras unos tres segundos de silencio, o al pulsar **Terminar respuesta**, Scribe transcribe ese turno y OpenAI prepara la siguiente pregunta a partir del historial. Al terminar, FFmpeg reúne sólo las respuestas en un MP3 y lo guarda como un recuerdo que pasa por el procesamiento habitual. La voz sintetizada no se mezcla con el recuerdo. La pregunta puede escucharse de nuevo desde la pantalla. Si falla la red después de grabar, se puede reintentar sin repetir la respuesta.

**Entrevista natural.** Al activar esta opción, la grabación comienza al terminar cada pregunta. El avance depende de la actividad de voz y de la pausa configurada. Si interrumpes la sesión, intenta recuperarla en el mismo dispositivo y con la misma cuenta. Una respuesta en curso puede perderse.

### Documentos y manuscritos

En **Archivo IA → Añadir documento u objeto** se admiten archivos de hasta 20 MB. Puedes usar PDF, JPG, PNG, WebP, TXT, Markdown, GEDCOM en UTF-8 y DOCX. El servidor obtiene el texto y usa OpenAI para extraer datos genealógicos con citas literales. También se admite MP4 para conservar el original sin transcribirlo. Los nombres completos iguales se enlazan cuando hay una única coincidencia. Los apellidos compartidos sugieren posibles identidades para revisión, sin fusionarlas automáticamente. Los parentescos extraídos quedan **por confirmar** y conservan el documento original como fuente. Los archivos sin texto legible se guardan, pero no generan parentescos.

En **Comparar lectura manuscrita** puedes comparar una línea con una transcripción humana y una lectura alternativa. Comprueba los nombres y fechas en el original antes de aceptar una coincidencia.

## Editar el árbol por voz

En Familia → Editar árbol con voz, elige quién habla, graba una o varias frases, revisa el texto y pulsa «Preparar vista previa». También se puede escribir. Para empezar un árbol vacío, crea primero tu ficha. Se admiten altas de padres, madres, hijos, hermanos y parejas. Si un vínculo necesita otra generación, identifica al familiar intermedio. Se aplican las mismas restricciones de progenitores que en el alta manual. La grabación admite hasta 10 MB por envío y el dictado completo hasta 12 000 caracteres.

El servidor envía el audio temporal a ElevenLabs y el texto, nombres, alias y vínculos a OpenAI. La propuesta no modifica la biblioteca. Solo al confirmar se guardan las altas y el registro necesario para deshacerlas. No se guarda la transcripción ni se añade un recuerdo. Desde la misma pantalla se puede deshacer la última sesión propia si sus fichas y vínculos no se han modificado ni utilizado después. En directo se actualiza la vista previa. El dictado no permite eliminar fichas previas.

Si falta información, Origins pregunta de una en una hasta ocho veces. Puedes escuchar la pregunta, contestar mediante voz o texto (hasta 2000 caracteres por respuesta), omitir la duda o revisar solo los vínculos claros. «Corregir desde aquí» descarta las respuestas posteriores porque pueden depender de la que se corrige. Al cambiar de hablante se reinician las aclaraciones. Las preguntas sirven como contexto y las citas deben proceder del dictado o de tus respuestas. El diálogo se mantiene en memoria durante la sesión. La lectura opcional envía la pregunta a ElevenLabs y requiere permiso de síntesis de voz. El servidor conserva la lectura en memoria durante un máximo de diez minutos de acceso.

### Estado de cada relación

En la ficha de una persona puedes editar cada relación por separado. El corazón indica pareja, los anillos indican matrimonio y el corazón roto indica expareja, separación o divorcio. Al dictar, especifica los nombres y el estado de cada vínculo. Por ejemplo, «Me divorcié de Ana y ahora estoy casado con Marta». Comprueba ambas uniones en la vista previa antes de aplicar los cambios.

### Árbol en directo

En Familia → Editar árbol con voz, selecciona al hablante con el dictado vacío y pulsa «Construir árbol en directo» y «Empezar directo». Espera a que aparezca «En directo» antes de hablar. Se admiten sesiones de hasta cinco minutos. Las fichas verdes son altas provisionales y las azules corresponden a personas existentes. Las propuestas se recalculan a partir del dictado acumulado, como máximo una vez cada cuatro segundos, sin solapar solicitudes. La latencia depende del audio, la red y el modelo. Puedes rectificar en voz alta. «Terminar y revisar» inicia una lectura completa con las aclaraciones habituales. Solo «Aplicar cambios» escribe en el árbol.

El servidor genera un token de un solo uso para ElevenLabs Scribe Realtime. La clave privada permanece en el servidor. El audio se transmite directamente a ElevenLabs sin guardar un archivo. Cada actualización envía texto y contexto familiar a OpenAI, lo que puede aumentar el coste frente a la grabación. Si se corta el directo, se conserva en pantalla el texto recibido para corregirlo o continuarlo con el dictado normal. Los segundos de audio que no llegaron a transcribirse no se pueden recuperar.

En web se necesita HTTPS o localhost, permiso de micrófono, AudioWorklet y acceso a WebSocket. En móvil se usa el flujo PCM de expo-audio. La clave de ElevenLabs debe permitir generar tokens de realtime_scribe. La variable opcional LIVE_TREE_MODEL solo cambia las propuestas en directo y por defecto usa gpt-6-luna.

## Perfil y conexiones

Las imágenes JPG y PNG de hasta 8 MB se convierten en miniaturas privadas de 320 × 320 mediante Sharp. Conserva las dependencias opcionales de npm al instalar el servidor. El perfil admite un solo apellido y la ficha elegida en Ajustes tiene prioridad sobre la coincidencia de nombres.

En Familia → Herramientas se gestionan las solicitudes, la búsqueda y el árbol compartido. En Ajustes → Privacidad y permisos se retiran fichas compartidas y se revisa el uso de cada pieza del archivo. Desconectar una cuenta no impide que siga conectada por otra rama.

Las pruebas de archivo y voces solo aparecen en desarrollo o en una compilación de pruebas con `EXPO_PUBLIC_ENABLE_PILOTS=true`. Para ejecutar ese tramo de `scripts/check-m0-web.mts`, usa la variable tanto al exportar la web como al lanzar el recorrido. En producción déjala sin definir.

## Preferencias de la cuenta

- Grabación comienza con Escuchar y una pausa de ocho segundos para las entrevistas naturales. Cambiar el modo inicial no activa el micrófono ni habilita automáticamente la entrevista natural.
- En **Privacidad y permisos** puedes [autorizar o retirar el uso de IA](PRIVACIDAD.md). El envío automático de grabaciones libres y audios importados empieza desactivado. Puedes activarlo por separado en **Inteligencia artificial**. Antes de subirlos, la aplicación comprueba la preferencia con el servidor. Si no puede confirmarla, conserva el audio en el dispositivo. Para enviarlo, abre el recuerdo y pulsa «Enviar para procesar con IA». Activar el envío automático después no sube grabaciones pendientes. Las entrevistas, los documentos y el dictado del árbol usan servicios en línea cuando se solicitan.
- La extensión del resumen se consulta al procesar el audio según la cuenta que lo subió. No modifica resúmenes guardados. La revisión de fuentes y contradicciones se conserva en todos los formatos.
- Árbol familiar permite cambiar el encuadre inicial en Familia y mostrar u ocultar los parentescos y apellidos deducidos en el mapa. Estas opciones no modifican las fichas ni los vínculos familiares.

## Permisos de los archivos

En **Privacidad y permisos** puedes controlar cómo se reutiliza cada pieza. El acceso al original dentro del archivo familiar se gestiona por separado.

| Opción | Uso en perfiles, historias y clips | Exportación personal |
| --- | --- | --- |
| Solo archivo familiar | Sin autorización | Incluida |
| Autorizar uso multimedia | Permitido. Elige la ficha para el perfil o la historia | Incluida |
| Excluir de perfiles y exportaciones | Bloqueado | Excluida |

Antes de compartir un clip, escucha el fragmento completo. Las etiquetas de fotos pueden editarse manualmente. Pedir sugerencias de etiquetas envía la imagen a OpenAI.

## Almacenamiento, sincronización y exportación

En Ajustes → Archivo y copias puedes ver el tamaño de las grabaciones locales y del archivo familiar. El cálculo del servidor usa los tamaños de Storage o los archivos de disco del servidor local. Si falta un tamaño se indica que el total es parcial. Solo se ofrecen para limpieza los audios procesados cuyo identificador y tamaño coinciden con el servidor. La limpieza requiere confirmación y mantiene los originales remotos. El cálculo local se limita a audios de Recuerdos.

Sincronizar ahora actualiza la biblioteca sin enviar las grabaciones pendientes. Puedes revisarlas y enviarlas una a una. También puedes reintentar el análisis de documentos y audios con errores.

La copia ZIP se prepara en el dispositivo y tiene un límite de 4 GB. Incluye `recuerdos.json`, `inventario.json` y los originales autorizados. Para cuentas conectadas incluye también `cuenta.json` con perfil, avatar y preferencias. Los audios pendientes de este dispositivo se añaden sin subirlos. El JSON independiente solo contiene los datos de la biblioteca. Las exclusiones de medios limitan los datos derivados de toda la biblioteca para evitar referencias cruzadas. Las copias no incluyen credenciales, entrevistas sin terminar, borradores privados ni grabaciones pendientes en otros dispositivos. Son archivos de consulta, sin restauración automática.

En web, iOS y Android puedes cifrar el ZIP con una contraseña de al menos 16 caracteres. El [exportador](../apps/mobile/src/lib/encrypted-export.ts) envuelve el archivo completo en una entrada llamada `Origins.zip`. Necesitarás un lector ZIP AES y la contraseña para extraerla. No hay recuperación de contraseña. El ZIP sin contraseña y el JSON independiente se exportan sin cifrar. El acceso desde «Crear copia cifrada» exige contraseña y confirmación. En web, el navegador necesita memoria para preparar la copia y cifrarla. El límite de formato no garantiza que el dispositivo pueda procesar 4 GB. [Verifica la copia antes de cambiar de teléfono](USO.md#antes-de-cambiar-de-teléfono).

### Custodia del legado

Desde la ficha, abrir **Custodia del legado**. El responsable solo puede incluir piezas que gestiona, con permiso de uso y vinculadas a esa ficha. Puede delegar la descarga en otra cuenta del mismo archivo familiar. El permiso es inmediato y revocable. No hay activación automática por fallecimiento ni se modifica el estado de la persona. Las cuentas vinculadas únicamente mediante el árbol compartido no adquieren acceso.

El archivo TAR contiene la selección completa de originales, el audio unido y las respuestas originales disponibles de cada entrevista, además de un inventario con textos, tiempos, citas, eventos, etiquetas y huellas SHA-256. Se excluyen borradores privados y referencias externas a la selección. Los cambios de permisos bloquean la colección desactualizada. **La descarga no está cifrada** y retirar una autorización no recupera copias ya descargadas.

Para ensayar la recuperación, usar el [verificador](../scripts/restaurar-legado.py) con Python 3.9 o posterior y una carpeta de destino que todavía no exista. Desde la raíz del proyecto se ejecuta así.

```sh
python3 scripts/restaurar-legado.py origins-legado.tar legado-recuperado
```

El verificador comprueba los archivos y vuelve a leer sus bytes en el destino. Rechaza rutas inesperadas, enlaces, ficheros faltantes, duplicados o alterados y evita sobrescribir una carpeta existente. Devuelve un código del inventario. Tras escuchar las voces y revisar las exclusiones, el responsable o delegado puede registrar ese código en la ficha. La aplicación muestra la fecha y avisa al abrir la custodia si falta la prueba anual. El código identifica la última exportación y la revisión humana queda declarada por quien la registra. La recuperación genera archivos consultables en otra carpeta, sin reimportarlos en la base de Origins. El ensayo anual requiere intervención humana.

## Ajustes de cada dispositivo

En Ajustes → En este dispositivo, Origins guarda la apariencia, la accesibilidad y las notificaciones en el almacenamiento local de la aplicación o del navegador. Se comparten entre las cuentas que usan la misma instalación. Cada sección permite restablecer sus valores iniciales.

Los avisos están desactivados de inicio. Con Origins abierto, la biblioteca puede avisar cuando detecta que un análisis pendiente ha terminado o ha fallado. Los recordatorios diarios o de los domingos usan la hora local. En la web aparecen dentro de Origins el día correspondiente, a partir de la hora elegida. En iOS y Android se programan en el dispositivo con permiso del usuario y siguen activos al cerrar sesión. Se pueden desactivar en Ajustes → En este dispositivo → Notificaciones.

Para distribuir estos cambios hay que publicar la web y generar nuevas compilaciones móviles con expo-notifications y expo-system-ui. Los recordatorios locales funcionan sin credenciales de envío remoto, tareas programadas en Railway ni cambios en Supabase.

## Reconocer la voz del titular

En **Ajustes → Información personal → Mi voz**, el titular confirma su ficha de referencia y acepta grabar una muestra de 15 a 30 segundos. Si la ficha sugerida no es la suya, debe cambiar la referencia antes de aceptar. La huella queda ligada a la ficha confirmada. Cambiar después la referencia no traslada la huella. Eliminar la ficha o la cuenta elimina la huella. Para vincularla a otra ficha hay que repetir el registro.

### Activación

1. En PostgreSQL, aplica `supabase/migrations/202612250002_voice_profiles.sql` antes de desplegar. SQLite crea la tabla al arrancar.
2. Docker instala FFmpeg y descarga los modelos verificando sus hashes. En desarrollo, desde `apps/server`, ejecuta `sh voice-models.sh` con Node, curl y FFmpeg disponibles. Si usas otro directorio, exporta `VOICE_MODEL_DIR` tanto para el script como para el servicio. Por defecto el script usa `.data/voice` y el servidor busca en `DATA_DIR/voice`.
3. Genera una clave con `openssl rand -hex 32`. Guárdala como secreto estable `VOICE_PROFILE_KEY` en la API y en todos los procesos de la cola. Reinicia el servidor. No la publiques en Expo ni en Git. Perderla o sustituirla sin volver a cifrar los datos obliga a registrar las voces de nuevo.

La muestra se procesa en el servidor con Silero VAD y CAMPPlus mediante sherpa-onnx. El servidor elimina el archivo temporal al terminar y guarda el vector cifrado con AES-256-GCM junto con la ficha, el modelo, la versión y la fecha de consentimiento. La muestra de registro no se envía a ElevenLabs ni a OpenAI. El procesamiento habitual de los recuerdos continúa usando esos proveedores. OpenAI recibe el nombre y la etiqueta del hablante reconocido como contexto para interpretar testimonios en primera persona.

Solo se compara la huella del titular que subió el audio, dentro de su familia. La comparación se hace durante el procesamiento de los recuerdos, sin revisar el archivo histórico. Se omiten fragmentos muy cortos y se exige un mínimo de tres segundos de voz por candidato. Se analizan hasta 24 fragmentos y 15 segundos por etiqueta. Con más de 12 candidatos, un fallo del motor o sin configuración se mantiene la diarización normal. El umbral inicial de similitud coseno es 0,60 con una diferencia mínima de 0,12 respecto al segundo candidato. Son parámetros de partida, no probabilidades. Conviene validarlos con grabaciones reales y distintos micrófonos. Nunca uses esta coincidencia para autenticar a alguien.

La asignación se puede corregir desde el recuerdo. Eliminar la huella desactiva futuras comparaciones y conserva las asignaciones anteriores. Corregir una etiqueta no recalcula automáticamente los parentescos ya extraídos.

### Pruebas y ampliación

Desde `apps/server`, en macOS con las voces Mónica y Paulina instaladas, ejecuta `sh test-voice-macos.sh`. Genera muestras temporales y ejecuta la suite con el motor real y con transcripción y extracción simuladas. Sin los audios indicados por `VOICE_TEST_SAMPLE` y `VOICE_TEST_MIX`, la suite normal omite esa prueba de integración.

La clave de cada perfil incluye familia, cuenta y persona. El índice parcial limita a uno el perfil de titular. Para incorporar familiares habrá que ampliar la restricción de roles, registrar su consentimiento individual y comparar cada etiqueta con todos los perfiles autorizados, rechazando también coincidencias ambiguas entre personas. Actualmente la API admite solo el rol de titular.
