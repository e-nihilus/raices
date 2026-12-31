# Privacidad y consentimiento de Origins

[Índice](README.md) · [Preproducción](PREPRODUCCION.md) · [Inventario móvil](SEGURIDAD-INVENTARIO-MOVIL.md)

**Borrador para pruebas con datos ficticios.** La [política que lee el usuario](../apps/mobile/src/lib/privacy.json) aparece en la pantalla de acceso y en Ajustes → Privacidad y permisos. El comando `npm run build:web` usa ese mismo texto para generar `/privacidad.html` y crea `/eliminar-cuenta.html` con instrucciones para la baja desde la web. Ambas páginas deben abrirse sin iniciar sesión. La baja sí exige autenticar la cuenta.

## Decisiones de la persona usuaria

| Acción | Efecto |
| --- | --- |
| Grabar en Escuchar sin consultas de voz o importar un audio | Se guarda en el dispositivo. El envío automático empieza desactivado. |
| Solicitar IA sin permiso | Se detiene la solicitud antes de enviar el contenido. Puedes continuar sin IA o autorizarla. Tras autorizar, repite la acción para enviar ese contenido. |
| Autorizar la IA | Permite usar ElevenLabs y OpenAI en la cuenta. Las entrevistas asistidas y el dictado en directo transmiten datos durante la sesión. Los trabajos pendientes del servidor pueden reanudarse. |
| Activar el envío automático | Es una segunda decisión en Ajustes → Inteligencia artificial. Afecta a las próximas grabaciones e importaciones. |
| Retirar el permiso | Impide nuevas llamadas de IA con esa cuenta y desactiva el envío automático. Hay que finalizar los directos abiertos. Las solicitudes en curso pueden terminar. |
| Eliminar datos | Retirar el permiso conserva lo ya procesado. Para borrar contenido usa las acciones del archivo o la baja de cuenta. La huella opcional de Mi voz se gestiona por separado. |

La autorización de una cuenta no sustituye al permiso de los participantes. La aplicación no detecta si una persona ha prestado consentimiento para ser grabada.

## Proveedores por función

**«Enviar cuando yo decida» controla la subida de la grabación completa.** En Ajustes → Inteligencia artificial se elige entre envío manual y automático. La autorización de IA por sí sola mantiene el envío manual. Activar el automático afecta a nuevas grabaciones, importaciones y copias de directos. Los borradores recuperados siguen pendientes.

| Función y momento | Datos y destinatarios | Cómo detener el envío o borrar la copia |
| --- | --- | --- |
| [Escuchar e importar](../apps/mobile/src/state/LibraryProvider.tsx) en modo manual, sin consultas | El audio y sus marcas quedan en el dispositivo. Abrir la app con sesión puede sincronizar el resto de la biblioteca. | Borrar el recuerdo desde su ficha. Conservar aparte el archivo de origen si se importó. |
| [Transcripción](../apps/server/src/worker.ts) al enviar o guardar con envío automático | Origins recibe el audio, identificador, título, fecha, duración, marcas, intervalos del asistente y participantes indicados. ElevenLabs recibe el audio para transcribirlo y distinguir hablantes. El filtrado de intervenciones del asistente para el análisis ocurre después. | Elegir envío manual antes de grabar. Para nuevas subidas, «Solo transcripción» retira la copia de la app al sincronizar y el audio temporal del servidor al finalizar el procesamiento, incluso ante fallo definitivo. Para lo anterior, borrar el recuerdo. |
| [Análisis](../apps/server/src/ai.ts) tras transcribir, al reintentar o al solicitar propuestas | OpenAI recibe texto y contexto familiar, como nombres y relaciones, para resumir y extraer datos. Puede recibir [imágenes, PDF y texto](../apps/server/src/document-ai.ts) al subir documentos. Las búsquedas solicitadas pueden transmitir datos de la ficha a buscadores externos. | Retirar el permiso para frenar nuevas llamadas. Revisar propuestas y borrar el recuerdo o documento correspondiente. Revisar también los datos ya incorporados al árbol. |
| [Entrevista en directo](../apps/mobile/src/lib/live-audio.ts) al empezar | Origins negocia la sesión. El micrófono transmite a OpenAI por WebRTC incluso en modo manual. La grabación local del micrófono sigue el ajuste de envío al guardarla. | «Silenciar micrófono» corta la voz. «Terminar y guardar» cierra la sesión. Borrar la copia desde su ficha. |
| [Entrevista por turnos](../apps/mobile/src/app/interview.tsx) al responder y al guardar | Origins recibe audios por turno. ElevenLabs transcribe respuestas y lee preguntas. OpenAI usa texto de los últimos turnos. Guardar envía las respuestas para unirlas en el servidor incluso en modo manual. | Descartar el borrador interrumpe los siguientes turnos. La conservación del audio al guardar se aplica tanto a las respuestas como al audio unido. |
| [Consultas de voz](../apps/mobile/src/state/useListenVoice.tsx) mientras están activas | A través de Origins, ElevenLabs recibe el audio de las preguntas y el texto de las respuestas para leerlas. «Usar conversación y archivo» añade fragmentos de la charla sin esperar una pregunta. El dispositivo consulta la biblioteca. | «Usar solo el archivo» evita enviar esos fragmentos. Desactivar la frase de activación detiene las consultas. Al terminar se limpia el contexto temporal. Las voces pueden seguir en el audio grabado. |
| [Dictado del árbol](../apps/mobile/src/app/voice-tree.tsx) y [revisión](../apps/mobile/src/app/review.tsx) | ElevenLabs transcribe voz en directo o fragmentos y puede leer preguntas. OpenAI interpreta texto con datos del árbol o una corrección con su cita. | Terminar el dictado, descartar propuestas no deseadas y corregir los cambios ya confirmados. |
| [Mi voz](../apps/server/src/voice-profiles.ts) al guardar o alcanzar 30 segundos | Con autorización independiente, el servidor de Origins procesa la muestra, elimina el temporal y conserva una huella cifrada. El registro no envía la muestra a ElevenLabs ni a OpenAI. La huella permite identificar al titular en grabaciones procesadas. | Ajustes → Información personal → Mi voz → Eliminar huella. Las asignaciones anteriores requieren corrección independiente. |
| [Exportación](../apps/mobile/src/lib/backup.ts) al solicitar JSON o ZIP | Origins entrega datos permitidos. El dispositivo incorpora registros locales al JSON sin archivos y añade al ZIP los archivos permitidos y audios pendientes. La exportación no sube esos audios ni requiere IA. Compartir entrega el archivo al destino elegido. | «Cancelar copia» durante el ZIP. Borrar descargas y copias compartidas en cada destino. El borrado de la cuenta no las retira. |

**Retirada en Ajustes → Privacidad y permisos.** El [cliente](../apps/mobile/src/lib/api.ts) comprueba el permiso antes de enviar y la [API](../apps/server/src/app.ts) vuelve a comprobarlo antes de leer adjuntos de las [rutas protegidas](../packages/shared/src/preferences.ts). La retirada desactiva el envío automático y pausa trabajos antes de nuevas llamadas. Una solicitud iniciada puede terminar. Cierra los directos abiertos. Volver a autorizar puede reanudar la cola. La retirada no borra los resultados ni recupera lo ya transmitido. Los plazos de conservación de los proveedores siguen pendientes de verificación.

## Navegadores compartidos

**Cerrar una pestaña puede dejar la sesión abierta.** Para salir, usa **Ajustes → Cerrar sesión**. Esta opción mantiene los recuerdos y borradores locales para poder retomarlos. La app muestra la biblioteca de la cuenta activa, pero el perfil del navegador conserva datos de las cuentas anteriores. La web no aplica el cifrado de la bóveda móvil a estos datos.

Para retirar la copia de una cuenta en un equipo compartido, sigue estos pasos.

1. Termina las grabaciones. Guarda las entrevistas y exporta o sincroniza lo que quieras conservar. Comprueba que puedes abrir la copia. Si solo enviaste la transcripción, el archivo de audio local puede ser el único original.
2. Cierra las demás pestañas de Origins. En la cuenta correspondiente abre **Ajustes → Navegador compartido → Borrar copia y cerrar sesión**.
3. Revisa el aviso de material sin enviar. **Cancelar** mantiene los datos. **Confirmar borrado y salir** retira del navegador los datos locales identificados de esa cuenta y cierra su sesión. Si hay un error, vuelve a intentarlo. Una limpieza interrumpida puede ser parcial.
4. Si el cierre remoto queda pendiente, usa **Reintentar cierre** con conexión. Revisa aparte los archivos que hayas descargado. Si vuelves a iniciar sesión, los datos sincronizados pueden volver a descargarse.

### Inventario de almacenamiento web

El [adaptador privado web](../apps/mobile/src/lib/private-store.web.ts) y el [almacenamiento de sesión](../apps/mobile/src/lib/session-storage.ts) usan AsyncStorage, que en la versión instalada se apoya en `localStorage`. Los datos se comparten entre pestañas del mismo origen y perfil. La app usa estas claves y referencias.

| Datos | Ubicación | Cierre habitual y limpieza explícita |
| --- | --- | --- |
| Cuenta y credencial de sesión | `raices-account-session-v1` | Se retira la sesión correspondiente en ambos cierres. Si otra pestaña sustituye o retira la credencial, las pestañas activas reciben el cambio y dejan de mostrar la cuenta anterior. |
| Biblioteca, documentos, transcripciones, vínculos y referencias de audio | `raices-library-{cuenta}-v1` | Se conserva al salir. El borrado explícito elimina el índice de esa cuenta. |
| Borrador por turnos y operación de guardado pendiente | `origins-interview-v1/{cuenta}` y `origins-take-v1/{cuenta}` | Se conservan al salir. El borrado explícito elimina los registros y los audios asociados que no estén compartidos. |
| Preguntas omitidas y ensayos del piloto histórico | `origins-skipped-v1/{cuenta}` y `origins-history-pilot-v1/{cuenta}/…` | Se conservan al salir y se retiran con la copia de esa cuenta. |
| Audio local | [IndexedDB](../apps/mobile/src/lib/audio-files.web.ts), base `raices-audio`, almacén `audio`, clave referenciada como `idb:{id}` | Se conserva al salir. La [limpieza](../apps/mobile/src/lib/local-cleanup.ts) recorre las referencias antes de retirar índices. Conserva los archivos que use otra biblioteca, entrevista u operación. |
| Limpiezas interrumpidas y comprobante de baja | `origins-finished-v1/{cuenta}/{entrevista}` y `origins-deletion-watch-v1/{cuenta}` | El cierre habitual conserva los registros pendientes. El borrado explícito intenta completar limpiezas de entrevistas y retira el comprobante si la baja no está confirmada. Una baja confirmada sigue su propio proceso. |
| Revocación pendiente | `origins.revoke.v1.…` | Se conserva la prueba de revocación y el origen de la API hasta que el servidor confirme el cierre. Quitarla antes impediría el reintento. |
| Preferencias generales y recordatorio | `origins-device-v1` y `origins-reminder-day` | Se mantienen en ambos casos porque pertenecen al perfil del navegador. |

El borrado por cuenta conserva las demás cuentas, los datos locales sin cuenta, los archivos sin referencias que permitan atribuirlos y las descargas. Para retirar **todos** los datos del sitio, incluidas otras cuentas y posibles audios huérfanos, guarda antes lo necesario de cada cuenta, confirma los cierres pendientes, cierra las pestañas y elimina los datos del sitio de Origins desde los ajustes del navegador. Las descargas quedan fuera de ese almacenamiento. Ninguna de estas acciones solicita la baja de la cuenta ni elimina el archivo del servidor.

### Evaluación del modo temporal

Se mantiene el guardado persistente por defecto y se ofrece el borrado explícito. Un futuro modo temporal tendría que aislar desde el acceso tanto la credencial como la biblioteca, los borradores y los audios. Cambiar solo el almacenamiento de la sesión dejaría las demás copias en el perfil. Tampoco se puede basar la limpieza en que la pestaña llegue a ejecutar una última operación al cerrarse.

En un modo exclusivamente en memoria, recargar, cerrar o sufrir una interrupción perdería la sesión y todo el material sin sincronizar, incluidos originales, marcas, participantes, respuestas y reintentos de guardado. Lo ya enviado al servidor y los archivos descargados permanecerían. El coste es perder la [recuperación tras reiniciar](PLAN-MEJORAS-ORIGINS.md#reinicio-audio). Por eso se ha evaluado como opción voluntaria futura con aviso antes de grabar. Esta versión no ofrece ese modo.

## Implementación y actualización

El [contrato compartido](../packages/shared/src/preferences.ts) identifica las operaciones con IA. El cliente consulta las preferencias antes de enviarlas. La API comprueba por separado la autorización de la cuenta y devuelve `403 AI_CONSENT` cuando falta. El [control de proveedores](../apps/server/src/quota.ts) vuelve a comprobar el permiso antes de cada llamada con contexto de cuenta, incluidas las tareas en segundo plano.

`PATCH /preferences` guarda `aiConsent` como `v1` u `off` y la hora del último cambio según el servidor en `ai_consent_at`. No conserva un historial completo. Una modificación sustancial de los fines o destinatarios requiere revisar los textos y la versión aceptada. Documenta el cambio antes de habilitar los nuevos usos.

Antes de actualizar, pausa todas las réplicas antiguas de la API y la cola. Aplica la [migración de consentimiento](../supabase/migrations/202612290006_ai_consent.sql) tras las anteriores y despliega la nueva API y los clientes compatibles. SQLite adapta el esquema al abrirlo. Una cuenta anterior no hereda autorización de IA. Evita volver a ejecutar procesos antiguos que ignoren la retirada.

## Revisión antes de publicar

- Identificar al responsable, domicilio, país, contacto de privacidad y delegado si corresponde. Confirmar las jurisdicciones y el tratamiento de datos de familiares, menores y perfiles de voz.
- Documentar finalidad, base jurídica, destinatarios, ubicación, transferencias, garantías y plazos reales de cada tratamiento. Incluir Railway, Supabase, Vercel, Resend, OpenAI, ElevenLabs y Google si se habilita. Verificar borrado, copias, registros, audio en directo y búsquedas externas con cada proveedor.
- Establecer atención a solicitudes de acceso, rectificación, supresión, limitación, oposición y portabilidad. Probar también el caso de pérdida de acceso al correo.
- Revisar el texto definitivo, sustituir el aviso de borrador y comprobar las dos URL públicas desde una sesión privada. Completar las declaraciones de datos en las tiendas según la compilación distribuida.
- Guardar evidencias de la [prueba de consentimiento](../apps/server/test/consent.test.ts), migración de cuentas anteriores y pruebas en dos dispositivos. Comprobar rechazo, reintento, retirada desde otro dispositivo, micrófono, solicitudes en curso y recuperación de audios locales.

Referencias para la revisión: [Apple, sección 5.1](https://developer.apple.com/app-store/review/guidelines/), [datos de usuario en Google Play](https://support.google.com/googleplay/android-developer/answer/10144311?hl=es), [eliminación de cuentas en Google Play](https://support.google.com/googleplay/android-developer/answer/13327111?hl=es) y, cuando resulte aplicable, [RGPD, artículos 7, 9 y 12 a 22](https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=es).
