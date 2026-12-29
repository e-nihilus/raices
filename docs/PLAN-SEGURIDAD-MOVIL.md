# Plan de seguridad de Origins para iOS y Android

Este plan cubre los ocho hallazgos de la [auditoría de seguridad móvil](AUDITORIA-SEGURIDAD-MOVIL.md). Las fases 0 a 3 tienen cambios implementados y validaciones pendientes. La fase 4 está en validación. Consulta el [inventario y las pruebas pendientes](SEGURIDAD-INVENTARIO-MOVIL.md). Los números H1 a H8 siguen el orden del informe. Los cambios se agrupan por dependencia para poder revisarlos y probarlos por separado.

**Orden propuesto.** Empezar por el inventario y los casos de prueba. En móvil, resolver H1 antes de H2 y aprovechar el inventario común para H5. Diseñar H3 y H4 conjuntamente antes de migrar datos. El servidor puede avanzar en H7, H6 y H8 desde el primer día. Probar los cambios de sesión en móvil después de desplegar la API compatible en pruebas.

## 0. Preparar las pruebas y proteger los datos existentes

- [ ] Crear dos cuentas ficticias A y B en el mismo dispositivo y una segunda sesión de A en otro. Preparar una conversación sincronizada, otra solo local, una entrevista incompleta, un documento y una exportación con datos sintéticos identificables.
- [x] Inventariar por cuenta las claves, archivos y temporales de grabación, reproducción, importación y exportación. Registrar qué se puede reconstruir, qué es irremplazable y cuándo caduca cada copia. Incluir el modo local sin cuenta.
- [ ] Conservar una instalación de prueba de la versión anterior para validar actualizaciones. Registrar conteos y resultados sin guardar contenido, identificadores personales ni credenciales en los informes.

**Resultado esperado.** Poder comparar el estado del dispositivo antes y después de cada operación y detectar tanto residuos como pérdidas de datos.

## 1. Corregir el ciclo de vida de los archivos

### H1 · Alta · Originales de entrevistas

Puntos de cambio en [interview.tsx](../apps/mobile/src/app/interview.tsx) y [audio-files.native.ts](../apps/mobile/src/lib/audio-files.native.ts).

- [x] Usar en el borrador la ruta persistente del grabador nativo. Así se conserva el original sin crear una segunda copia.
- [x] Evitar originales redundantes en las nuevas entrevistas. Registrar las limpiezas pendientes para reintentarlas al iniciar. Aplicar el mismo criterio al finalizar o descartar una entrevista.
- [ ] Clasificar los archivos anteriores. Si se desconoce su propietario o si existe otra copia, excluirlos del borrado automático y ofrecer una revisión al usuario.

**Cierre.** Grabar tres respuestas, interrumpir y recuperar la entrevista. Comprobar una copia por respuesta pendiente y ninguna copia de trabajo tras finalizar o descartar. Repetir con almacenamiento lleno y cierre durante la copia.

### H2 · Alta · Eliminación completa de la cuenta en el dispositivo

Puntos de cambio en [AccountSecurity.tsx](../apps/mobile/src/components/AccountSecurity.tsx), [LibraryProvider.tsx](../apps/mobile/src/state/LibraryProvider.tsx) y [account-deletion.ts](../apps/server/src/account-deletion.ts).

- [x] Antes de solicitar la eliminación, detener nuevas escrituras de esa cuenta, esperar las pendientes y preparar un inventario recuperable de sus archivos, incluidos los clips de entrevista. Si el servidor rechaza la operación, reanudar el uso normal sin borrar datos.
- [x] Tras confirmar la baja, cerrar el acceso local, limpiar archivos, borradores, cachés, preferencias y credenciales. Mantener el mínimo registro necesario para reintentar operaciones fallidas incluso sin sesión. Si se pierde la respuesta, reconciliar el estado antes de destruir originales únicos.
- [ ] Comprobar la limpieza remota de documentos, audios y perfiles de voz. En otros dispositivos, limpiar al recibir confirmación de baja. Diferenciar una baja de una sesión caducada. Explicar los límites para equipos desconectados y copias externas.

**Cierre.** Eliminar A con un borrador activo, interrumpir la limpieza y reiniciar. No quedan datos privados de A tras el reintento. Los datos de B permanecen intactos. Una baja rechazada o un cierre de sesión normal conserva las grabaciones pendientes.

### H5 · Media · Exportaciones temporales

Puntos de cambio en [audio-files.native.ts](../apps/mobile/src/lib/audio-files.native.ts) y [backup.ts](../apps/mobile/src/lib/backup.ts).

- [x] Comprobar disponibilidad antes de escribir. Usar un archivo único por exportación y limpiarlo al terminar, cancelar o fallar, una vez que el receptor haya podido leerlo.
- [x] Retirar al arrancar los temporales abandonados, incluido el antiguo JSON de nombre fijo. Respetar las operaciones en curso. Mantener el aviso de privacidad y ofrecer una opción cifrada para copias completas con una biblioteca mantenida.

**Cierre.** Probar JSON, ZIP y legado con envío, cancelación, fallo y cierre de la aplicación. La copia recibida abre correctamente y la caché queda limpia. Verificar la restauración de la opción cifrada.

## 2. Proteger los datos almacenados y su recuperación

Consulta el [estado de la implementación y las pruebas de recuperación](SEGURIDAD-FASE-2.md).

### H3 · Alta · Biblioteca, borradores y audios

Puntos de cambio en [LibraryProvider.tsx](../apps/mobile/src/state/LibraryProvider.tsx), [DeviceLock.tsx](../apps/mobile/src/components/DeviceLock.tsx) y [session-storage.ts](../apps/mobile/src/lib/session-storage.ts).

- [x] Cifrar los datos privados. Conservar en AsyncStorage preferencias e índices mínimos para la limpieza. Elegir almacenamiento cifrado compatible con la versión de Expo y archivos grandes. Guardar las claves por cuenta en el almacenamiento seguro del sistema.
- [x] Definir junto con H4 cómo recuperar originales únicos antes de desplegar el cifrado. Separar el acceso al historial de la grabación en curso para poder bloquear la pantalla sin interrumpir el audio.
- [x] Si el bloqueo está activo, desbloquear antes de cargar contenido privado. Revisar la vista de aplicaciones recientes, las notificaciones y el retorno desde segundo plano.
- [x] Migrar por lotes con espacio comprobado, escritura cifrada, lectura de verificación y retirada del original solo al confirmar cada lote. Permitir reanudación. Integrar la eliminación de claves en H2.

**Cierre.** Actualizar desde la versión anterior y comprobar que las grabaciones se reproducen y los borradores se recuperan. Buscar las marcas sintéticas en los almacenes persistentes fuera de las exportaciones solicitadas. Probar migración interrumpida, biometría cancelada, cambio de cuenta, falta de espacio y grabación larga con pantalla bloqueada.

### H4 · Media · Copias y transferencia entre dispositivos

Puntos de cambio en [app.json](../apps/mobile/app.json) y la configuración nativa generada por Expo.

- [x] Excluir cachés reconstruibles, archivos temporales y credenciales de las copias y transferencias. Para originales únicos, ofrecer recuperación cifrada verificable o avisar claramente si solo están en el dispositivo. Respetar la preferencia de no subir audio.
- [x] Inspeccionar las reglas generadas de copia y transferencia en Android y las exclusiones y la protección de archivos generadas para iOS.
- [ ] Probar reinstalación, restauración y transferencia en dispositivos físicos de ambas plataformas.

**Cierre.** Documentar qué se recupera en cada plataforma. El dispositivo nuevo exige autenticación y no muestra datos de otra cuenta. Los originales que se anuncian como recuperables se abren con el método previsto.

## 3. Reforzar el servidor y las comunicaciones

Implementación y pruebas locales en [Seguridad de la fase 3](SEGURIDAD-FASE-3.md). Quedan pendientes las verificaciones con PostgreSQL y dispositivos físicos.

### H7 · Media · Transporte seguro

- [x] En [api.ts](../apps/mobile/src/lib/api.ts) y la compilación de distribución, rechazar una URL de API ausente o sin HTTPS. Conservar las excepciones locales exclusivamente en desarrollo.
- [x] En [db.ts](../apps/server/src/db.ts), exigir verificación del certificado y del servidor PostgreSQL en producción. Rechazar configuraciones contradictorias. Actualizar [Configuración](CONFIGURACION.md).

**Cierre.** Una compilación de distribución con HTTP falla. Una conexión de prueba con certificado no válido se rechaza. La configuración válida permite iniciar sesión, sincronizar y subir un audio.

### H6 · Media · Cierre de sesión sin conexión

- [x] En [api.ts](../apps/mobile/src/lib/api.ts), cerrar localmente de inmediato, comprobar la respuesta del servidor y mostrar si la revocación sigue pendiente. Mantener accesible la gestión de sesiones desde otro equipo.
- [x] En [auth.ts](../apps/server/src/auth.ts) y [security.ts](../apps/server/src/security.ts), habilitar una credencial que solo permita revocar la sesión correspondiente. Guardarla de forma segura para reintentos sin conservar el token de acceso tras salir. Hacer idempotente la revocación y retirar el registro al confirmarla.
- [x] Evaluar sesiones de acceso breves con renovación revocable. Planificar la transición de sesiones antiguas y el plazo máximo de exposición si el dispositivo nunca vuelve a conectarse.

**Cierre.** Probar modo avión, error del servidor, reinicio y reconexión. La sesión anterior queda revocada al recuperar conexión. Un reintento tardío no afecta a un nuevo inicio de sesión. Documentar el riesgo residual mientras el equipo está desconectado.

### H8 · Media · Cuotas de IA

- [x] Inventariar transcripción, voz en directo, generación de voz, documentos, consultas y trabajos en segundo plano en [app.ts](../apps/server/src/app.ts), [worker.ts](../apps/server/src/worker.ts) y [usage.ts](../apps/server/src/usage.ts).
- [x] Fijar límites configurables por cuenta, periodo, minutos y concurrencia con datos de consumo de prueba. Definir un techo global y alertas. Mantener los límites por IP.
- [x] Reservar cuota de forma atómica en almacenamiento compartido antes de llamar al proveedor. Conciliar el consumo real, liberar reservas fallidas y evitar cargos duplicados por reintentos. Explicar en la app cuándo se restablece el servicio y conservar el trabajo pendiente.

**Cierre.** Simular dos réplicas, solicitudes simultáneas, cuentas bajo una misma IP y trabajos repetidos. Verificar con un proveedor simulado que no se envían trabajos por encima del límite ni se contabiliza dos veces la misma operación.

## 4. Validar y decidir la publicación

**Publicación bloqueada.** Consulta el [registro de la fase 4](SEGURIDAD-FASE-4.md) para reproducir los controles y completar la evidencia por plataforma.

- [x] Ejecutar `npm run lint`, `npm run typecheck` y `npm test`. Incluir regresiones para cada corrección y ejecutar la prueba CAMPPlus con muestras autorizadas mediante `VOICE_TEST_SAMPLE` y `VOICE_TEST_MIX`.
- [ ] Completar los criterios de H1 a H8 en un entorno de pruebas. Para cada recorrido móvil, registrar versión, dispositivo físico, sistema operativo, resultado y evidencia anonimizada en iOS y Android.
- [x] Automatizar la validación del registro, las exclusiones de copia, la lectura v1, la caducidad local de enlaces y la protección de registros de error.
- [ ] Verificar en Supabase los permisos efectivos de tablas y archivos con dos familias ficticias. Revisar caducidad de enlaces firmados, registros de errores y retención de datos de los proveedores.
- [ ] Distribuir primero a un grupo interno. Detener la ampliación ante pérdida de originales, acceso cruzado o fallos de migración. Conservar un lector compatible con los datos ya migrados para poder corregir la versión sin volver a guardar información en claro.

**Criterio propuesto de publicación.** Cerrar los tres hallazgos altos antes de usar datos familiares reales. Para publicar en tiendas, reunir evidencia de los ocho cierres o documentar expresamente cualquier riesgo medio aceptado, su responsable y la fecha de revisión.
