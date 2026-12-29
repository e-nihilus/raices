# Auditoría de seguridad de Origins para iOS y Android

Revisión de la versión `7061b52` del 29 de diciembre de 2026.

**Recomendación de lanzamiento.** Antes de distribuir la aplicación con datos familiares reales, corregir la retención de entrevistas, proteger la biblioteca local y comprobar las copias del sistema en ambos dispositivos. Eliminar la web deja intactas la API, las sesiones, los proveedores de IA y el almacenamiento remoto.

La prioridad alta refleja la sensibilidad y persistencia de los datos. No se ha observado acceso por terceros ni una filtración. Los archivos privados tienen las protecciones del sistema operativo. La exposición local depende del acceso al dispositivo, a su contenedor o a una copia recuperable.

## Hallazgos de prioridad alta

### 1. La entrevista clásica puede dejar originales después de guardar

En [interview.tsx](../apps/mobile/src/app/interview.tsx#L60) se graba en documentos. Al [terminar una respuesta](../apps/mobile/src/app/interview.tsx#L169), la función [persistAudio](../apps/mobile/src/lib/audio-files.native.ts#L3) copia el archivo. El clip conserva únicamente la nueva ruta. [Al finalizar](../apps/mobile/src/app/interview.tsx#L401) se borra esa copia. El original queda sin una referencia de limpieza en este flujo. La [grabación normal](../apps/mobile/src/state/LibraryProvider.tsx#L327) sí elimina el original.

Conservar ambas rutas hasta confirmar la escritura del borrador. Eliminar el original solo después de comprobar que la copia es válida y recuperable. Registrar los fallos para reintentar. En instalaciones existentes, identificar los archivos antiguos con seguridad antes de limpiarlos para preservar grabaciones pendientes.

**Criterio de cierre.** Con datos sintéticos, contar los archivos antes de grabar, al recuperar un borrador y tras completar una entrevista de tres respuestas. Debe quedar una sola copia recuperable por respuesta pendiente y ninguna tras la limpieza final. Repetir con falta de espacio y cierre inesperado.

### 2. El borrado de cuenta omite borradores y sus audios

[AccountSecurity.tsx](../apps/mobile/src/components/AccountSecurity.tsx#L140) elimina la biblioteca, una preferencia, el bloqueo y los audios de las conversaciones enumeradas. El [borrador de entrevista](../apps/mobile/src/app/interview.tsx#L43) tiene su propia clave por cuenta y guarda historial, participantes y rutas de clips. Esa clave y sus archivos quedan fuera de la lista. El aviso de fallo solo cubre las operaciones que se intentaron.

Centralizar el inventario por cuenta. Detener las escrituras pendientes, recuperar las rutas antes de eliminar el índice y reintentar la limpieza si se interrumpe. Distinguir entre eliminar cuenta y cerrar sesión para preservar el trabajo local que todavía no se ha enviado. Explicar el alcance en otros dispositivos y en archivos exportados por el usuario.

**Criterio de cierre.** Crear un borrador, salir de la entrevista, eliminar la cuenta y reiniciar. Verificar que sus claves y archivos han desaparecido y que otra cuenta del dispositivo conserva sus datos.

### 3. Biblioteca e historial sin cifrado propio de la aplicación

[LibraryProvider.tsx](../apps/mobile/src/state/LibraryProvider.tsx#L84) serializa la biblioteca sincronizada, incluidas personas y conversaciones. [La entrevista](../apps/mobile/src/app/interview.tsx#L86) guarda también los turnos. Ambos usan [AsyncStorage, que React Native documenta como almacenamiento sin cifrar](https://reactnative.dev/docs/security). [SecureStore](../apps/mobile/src/lib/session-storage.ts#L5) protege la sesión nativa. El [bloqueo biométrico](../apps/mobile/src/components/DeviceLock.tsx#L53) controla la interfaz y la [restauración de la biblioteca](../apps/mobile/src/state/LibraryProvider.tsx#L161) ocurre antes de abrirla.

Reducir los campos persistidos. Cifrar los datos sensibles y audios con bibliotecas mantenidas y claves por cuenta protegidas por el sistema. Migrar los datos existentes con verificación antes de borrar los originales. Definir qué debe poder seguir grabándose con la pantalla bloqueada. Evitar cargar el historial protegido hasta completar el desbloqueo.

**Criterio de cierre.** En una compilación de pruebas, comprobar que los nombres y frases de prueba no aparecen legibles en el almacenamiento persistente. Verificar recuperación sin conexión, migración interrumpida, cancelación biométrica y grabación en segundo plano.

## Prioridad media

| Riesgo y evidencia | Medida y comprobación |
| --- | --- |
| **Copias del sistema pendientes de validar.** [app.json](../apps/mobile/app.json) incluye SecureStore, pero no especifica exclusiones para los audios o la biblioteca. [Android Auto Backup](https://developer.android.com/identity/data/autobackup) incluye por defecto muchos directorios privados. No se confirmó que estos archivos se hayan copiado. | Revisar el manifiesto generado, las reglas de copia y transferencia Android y los atributos de archivos iOS. Excluir cachés reconstruibles. Definir recuperación segura para originales únicos. Restaurar en otro dispositivo y comprobar qué datos y claves viajan juntos. |
| **Exportación JSON residual.** [shareJson](../apps/mobile/src/lib/audio-files.native.ts#L22) escribe un archivo fijo en caché antes de comprobar si puede compartir. No lo limpia al terminar ni al fallar. El ZIP sí incluye limpieza. La [interfaz](../apps/mobile/src/components/StoragePanel.tsx#L435) avisa de que las copias están sin cifrar. | Usar un temporal único, comprobar disponibilidad antes de escribir y limpiar tras compartir, cancelar o fallar. Limpiar temporales antiguos al arrancar. Probar que la aplicación receptora conserva la copia elegida. Ofrecer exportación cifrada para archivos completos. |
| **Cerrar sesión sin conexión no confirma la revocación.** [logout](../apps/mobile/src/lib/api.ts#L96) elimina primero la sesión local, ignora los fallos de red y no comprueba el estado HTTP. Una copia previa del token puede seguir siendo válida hasta el vencimiento de [30 días](../apps/server/src/auth.ts#L12) o la revocación. | Mantener el cierre local inmediato. Informar si la revocación remota queda pendiente y ofrecer gestión desde otra sesión. Evaluar tokens de acceso breves y renovación revocable. Probar modo avión y error del servidor sin conservar credenciales en texto plano. |
| **Transporte dependiente de configuración.** [api.ts](../apps/mobile/src/lib/api.ts#L7) acepta la URL del entorno sin exigir HTTPS. [db.ts](../apps/server/src/db.ts#L58) configura la CA explícita solo con DATABASE_SSL=true. La [guía del proyecto](CONFIGURACION.md) ya indica ese valor. No se verificó la configuración desplegada. | Rechazar en producción una API sin HTTPS o una conexión remota PostgreSQL sin verificación de identidad. Revisar [opciones SSL de pg](https://node-postgres.com/features/ssl) que pueden sobrescribir la configuración. Probar que una configuración inválida detiene la compilación o el arranque. |
| **Consumo de IA.** [app.ts](../apps/server/src/app.ts#L141) aplica límites por IP y por ruta. [usage.ts](../apps/server/src/usage.ts) estima costes. En el código revisado no se identificó un presupuesto acumulado por cuenta para transcripción y voz. | Aplicar cuotas compartidas entre réplicas por cuenta, minutos y concurrencia antes de enviar trabajos. Verificar que dos cuentas bajo la misma IP tienen cuotas independientes y que los reintentos no duplican cargos. |

## Controles existentes y alcance

- Hay tokens aleatorios con hash en servidor, revocación de sesiones, revalidación de contraseña para eliminar cuenta y cambio de contraseña con invalidación de sesiones en [security.ts](../apps/server/src/security.ts#L97).
- Las migraciones iniciales activan seguridad por fila en tablas familiares. Verificar en el entorno de despliegue las políticas efectivas, roles, permisos de buckets y aislamiento entre familias. El servidor sigue siendo responsable de autorizar cada operación.
- Antes de publicar, probar en iOS y Android físicos el selector de aplicaciones, las notificaciones, el retorno desde segundo plano, la reinstalación, los permisos de micrófono y el comportamiento tras revocar una sesión. Comprobar que los registros de servidor y proveedor excluyen tokens, enlaces firmados, audio y transcripciones. Documentar la retención real de los proveedores.
- Se revisaron código, configuración y migraciones locales. No se inspeccionaron binarios de distribución, producción, copias reales, consola de Supabase ni contratos de proveedores. No se realizó una auditoría de dependencias contra avisos externos ni pruebas ofensivas. La revisión web se limitó a componentes compartidos.
- Validación local con `npm run lint`, `npm run typecheck` y `npm test`. De 197 pruebas, 196 pasaron y una se omitió. La integración CAMPPlus requiere VOICE_TEST_SAMPLE y VOICE_TEST_MIX. Las pruebas del servidor no verifican la limpieza física de archivos móviles.
