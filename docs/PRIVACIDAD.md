# Privacidad y consentimiento de Origins

[Índice](README.md) · [Preproducción](PREPRODUCCION.md) · [Inventario móvil](SEGURIDAD-INVENTARIO-MOVIL.md)

**Borrador para pruebas con datos ficticios.** La [política que lee el usuario](../apps/mobile/src/lib/privacy.json) aparece en la pantalla de acceso y en Ajustes → Privacidad y permisos. El comando `npm run build:web` usa ese mismo texto para generar `/privacidad.html` y crea `/eliminar-cuenta.html` con instrucciones para la baja desde la web. Ambas páginas deben abrirse sin iniciar sesión. La baja sí exige autenticar la cuenta.

## Decisiones de la persona usuaria

| Acción | Efecto |
| --- | --- |
| Grabar en Escuchar o importar un audio | Se guarda en el dispositivo. El envío automático empieza desactivado. |
| Solicitar IA sin permiso | Se detiene la solicitud antes de enviar el contenido. Puedes continuar sin IA o autorizarla. Tras autorizar, repite la acción para enviar ese contenido. |
| Autorizar la IA | Permite usar ElevenLabs y OpenAI en la cuenta. Las entrevistas asistidas y el dictado en directo transmiten datos durante la sesión. Los trabajos pendientes del servidor pueden reanudarse. |
| Activar el envío automático | Es una segunda decisión en Ajustes → Inteligencia artificial. Afecta a las próximas grabaciones e importaciones. |
| Retirar el permiso | Impide nuevas llamadas de IA con esa cuenta y desactiva el envío automático. Hay que finalizar los directos abiertos. Las solicitudes en curso pueden terminar. |
| Eliminar datos | Retirar el permiso conserva lo ya procesado. Para borrar contenido usa las acciones del archivo o la baja de cuenta. La huella opcional de Mi voz se gestiona por separado. |

La autorización de una cuenta no sustituye al permiso de los participantes. La aplicación no detecta si una persona ha prestado consentimiento para ser grabada.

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
