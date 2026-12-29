# Fase 2 · Protección local y cambio de teléfono

La implementación cubre los clientes nativos de Origins. Para probarla hay que generar una nueva compilación de cada plataforma. Expo Go y una actualización únicamente de JavaScript no incorporan el [plugin de privacidad](../apps/mobile/plugins/with-private-data.js).

## Qué se recupera

| Datos | Al cambiar de teléfono o reinstalar |
| --- | --- |
| Biblioteca sincronizada | Tras iniciar sesión se puede solicitar la copia que conserve el servidor. Si la cuenta solo conserva transcripciones, el audio original no estará disponible en el servidor. |
| Audio sin enviar | Solo está en el teléfono. Antes de cambiarlo, enviar el audio si se desea o guardar y verificar un ZIP completo con contraseña fuera de la aplicación. La migración no cambia la preferencia de envío. |
| Entrevista sin finalizar | El borrador no está en el ZIP. Terminar y guardar la entrevista antes de cambiar de teléfono. |
| Exportaciones | Se mantienen donde el usuario las guardó. El ZIP protegido permite extraer Origins.zip en un lector compatible con ZIP AES. No hay importación automática ni recuperación de contraseñas. |
| Sesión, biometría y claves | Volver a iniciar sesión y configurar la biometría en el dispositivo nuevo. En iOS, la primera actualización que incorpora la marca de instalación también solicita iniciar sesión. |

## Protección y límites

- [La biblioteca](../apps/mobile/src/state/LibraryProvider.tsx) se monta dentro del bloqueo. Una sesión restaurada con biometría activada espera a que se desbloquee. El inicio explícito con credenciales sigue siendo una alternativa. Al pasar a segundo plano el bloqueo cubre el contenido sin desmontar el grabador. No se garantiza el borrado de la memoria del proceso.
- El [almacén privado](../apps/mobile/src/lib/vault.ts) usa [AES-GCM de Expo](https://docs.expo.dev/versions/v57.0.0/sdk/crypto/) con una clave aleatoria de 256 bits por cuenta en [SecureStore](https://docs.expo.dev/versions/v57.0.0/sdk/securestore/). La clave de datos puede usarse después del primer desbloqueo del teléfono para terminar las grabaciones. La biometría controla la entrada a la interfaz, no cada operación con la clave.
- Los audios usan bloques de 512 KiB. Cada bloque se autentica con el identificador de archivo, cuenta, formato, tamaño total y posición. La biblioteca y el borrador se cifran individualmente. Los índices de limpieza conservan identificadores, referencias, tamaños y formatos. No contienen transcripciones, nombres de familiares ni historial de preguntas una vez migrados. El cierre de sesión conserva pendientes. La baja confirmada retira el directorio cifrado y su clave.
- La grabación en curso usa el archivo del grabador. Al terminar se protege y se verifica antes de eliminar el original. Si falta espacio se conserva el original. Reproducción, envío, uso compartido y preparación del ZIP pueden crear temporales legibles. Se retiran al terminar la operación y se revisan restos conocidos al arrancar. Esta protección no cubre copias externas, proveedores ni datos del servidor.
- La migración ocurre por cuenta al abrirla. Los datos de una cuenta que aún no se ha abierto pueden seguir en el formato anterior. Los archivos antiguos sin propietario fiable no se borran. El proceso no garantiza el borrado forense de restos previos. Una versión antigua no sabe abrir los índices nuevos. Para revertir, distribuir una corrección compatible que conserve la lectura del formato cifrado.
- En Android se deshabilita la copia y se excluyen los dominios locales de copia y transferencia mediante [reglas de extracción](https://developer.android.com/identity/data/autobackup). En Android 13 o posterior se excluye la vista de recientes. En versiones anteriores FLAG_SECURE también limita capturas y proyección. En iOS se cubren las ventanas al perder actividad y se marcan las carpetas privadas y grabaciones anteriores reconocidas con [la exclusión de copia de Apple](https://developer.apple.com/documentation/foundation/urlresourcevalues/isexcludedfrombackup).
- Las notificaciones programadas usan un recordatorio genérico. Los avisos de análisis en la aplicación indican cantidades. No se han añadido nombres ni transcripciones a las notificaciones.

## Verificación

Las [pruebas del almacén](../apps/server/test/vault.test.ts) usan archivos y llaveros simulados con AES-GCM de Node. Cubren recuperación de texto y audio, falta de espacio, copia interrumpida, pérdida de clave, documento incompleto, separación de cuentas y limpieza de entrevistas. Los paquetes Hermes de ambas plataformas se han generado. En una copia temporal se ejecutó Expo Prebuild, se inspeccionaron manifiesto y XML de Android y se comprobó la sintaxis Swift del delegado de iOS. Estas verificaciones no ejecutan el proveedor criptográfico de Expo en un teléfono.

### Pendiente antes de publicar

- [ ] En dispositivos físicos, actualizar una instalación con datos sintéticos y verificar el cifrado tras abrir cada cuenta. Repetir con poco espacio, cierre forzado y una cuenta secundaria con material pendiente.
- [ ] Cancelar la biometría en apertura y al volver del segundo plano. Verificar selector de aplicaciones, notificaciones, grabación prolongada con pantalla bloqueada y reproducción al desbloquear.
- [ ] Conservar un ZIP de prueba comprobado antes de reinstalar. Restaurar en otro iPhone y otro Android y ensayar la transferencia directa. Comprobar que no aparecen claves, sesiones, grabaciones ni datos de otra cuenta antes de autenticarse.
- [ ] Validar en cada plataforma el envío, reproducción, exportación y borrado con archivos grandes. Comprobar que la caché se limpia y que una cuenta que desactivó el envío automático sigue sin transmitir audios.
