# Inventario y validación de las fases 0 y 1

Este inventario describe el punto de partida. La [fase 2](SEGURIDAD-FASE-2.md) sustituye los registros privados y audios persistentes por copias cifradas en dispositivos nativos.

El [plan](PLAN-SEGURIDAD-MOVIL.md) cubre el alcance completo. Este inventario distingue los datos necesarios para recuperar material único de las copias que pueden limpiarse. Se aplica a las instalaciones móviles que incorporan los cambios.

| Datos | Ubicación y alcance | Ciclo de vida previsto |
| --- | --- | --- |
| Biblioteca sincronizada y conversaciones locales | AsyncStorage, `raices-library-{cuenta}-v1` | Puede incluir originales pendientes. Mantener al salir. Borrar tras baja confirmada. La biblioteca local sin cuenta es independiente. |
| Audio de conversación | Documentos, UUID con extensión de audio | Conservar si es la única copia. Al eliminar la cuenta comprobar si otra biblioteca conserva la misma ruta. |
| Entrevista clásica | `origins-interview-v1/{cuenta}` y archivos del grabador en Audio o ExpoAudio | Conservar durante la entrevista y al fallar la subida. Retirar al confirmar el guardado, el descarte o la baja. Admitir los clips copiados de la versión anterior. |
| Limpieza interrumpida | `origins-finished-v1/{cuenta}/{entrevista}` | Lista de rutas sin transcripciones. Reintentar al arrancar. Nunca retirar el índice de una entrevista nueva. |
| Preferencias por cuenta | `origins-skipped-v1/{cuenta}` y `origins-history-pilot-v1/{cuenta}/…` | Eliminar solo para la cuenta dada de baja. Conservar ajustes generales del dispositivo y recordatorios genéricos. |
| Sesión y bloqueo | SecureStore en móvil, sesión fragmentada y `origins.lock.{cuenta}` | Cerrar la sesión local al salir. Retirar el bloqueo y las credenciales de la cuenta eliminada. |
| Comprobante de baja | `origins-deletion-watch-v1/{cuenta}` y tabla privada deletion_receipts | El comprobante aleatorio solo permite consultar el estado de baja. Al borrar la cuenta, la FK queda nula. El servidor conserva el comprobante sin identificador de usuario para dispositivos desconectados. El móvil lo retira tras limpiar. |
| Exportación y descarga | Caché privada, nombres únicos por operación | Eliminar al terminar, cancelar o fallar. Buscar restos con nombres conocidos al arrancar, incluido origins-recuerdos.json. Las copias guardadas en otras aplicaciones quedan bajo control del destinatario. |
| Documentos y muestras de voz | Metadatos de biblioteca, cachés temporales de selección, archivos remotos y perfiles de voz | Verificar en dispositivo los temporales del selector y del grabador. En servidor comprobar borrado de perfiles y cola de archivos de familias privadas. Conservar familias con otros miembros. |

## Despliegue en pruebas

1. Aplicar primero la [migración de comprobantes](../supabase/migrations/202612290002_deletion_receipts.sql) en una base de pruebas. Verificar que anon y authenticated no tienen acceso directo. No retirar la tabla mientras existan versiones que dependan de ella.
2. Desplegar la API con las rutas de comprobante y estado. Instalar después el cliente. Un cliente actualizado necesita ese servidor para iniciar una baja. Comprobar HTTPS en distribución.
3. Preparar dos cuentas ficticias A y B en el mismo equipo y A en otro equipo. Abrir la app con conexión en ambos para registrar los comprobantes. Reservar una instalación anterior con originales de prueba para validar la actualización. Mantenerla separada de datos reales.
4. Ejecutar `npm test`, `npm run lint` y `npm run typecheck`. Las [pruebas locales](../apps/server/test/local-cleanup.test.ts) simulan archivos y claves. Las [pruebas de API](../apps/server/test/security.test.ts) usan SQLite en memoria. Ninguna accede a cuentas de producción.

## Comprobaciones pendientes en iOS y Android físicos

Registrar versión, plataforma, conteos iniciales y finales y resultado. No adjuntar grabaciones, claves, rutas personales ni tokens.

- [ ] Actualizar la versión antigua y abrir un borrador de tres respuestas. Interrumpir, volver a abrir y comprobar la reproducción. Guardar o descartar. Las nuevas respuestas utilizan una única ruta. Los originales antiguos sin referencia fiable se conservan para revisión y no se atribuyen automáticamente a ninguna cuenta.
- [ ] Repetir con almacenamiento lleno, cierre forzado al guardar y error de red. Un borrador que no se pudo escribir puede requerir guardar sin salir. No borrar archivos desconocidos por su antigüedad.
- [ ] Rechazar una baja, cerrar sesión e iniciar de nuevo. Verificar que siguen los pendientes. Confirmar después la baja de A, interrumpir la limpieza y reiniciar. Verificar que B conserva su biblioteca, bloqueo y originales.
- [ ] Abrir el segundo equipo sin conexión y luego reiniciar con red. Solo limpiar tras una respuesta afirmativa para su comprobante. Una instalación anterior que nunca obtuvo comprobante no puede verificar una baja remota.
- [ ] Enviar y cancelar JSON, ZIP, clips y legado. Probar también cierre durante la creación. Verificar que el receptor puede abrir su copia y revisar la caché tras reiniciar.
- [ ] Exportar con una frase de 16 caracteres o más y extraer Origins.zip con un lector ZIP AES. Abrir el ZIP interior y comparar el inventario y los originales. Durante el cifrado se genera primero un ZIP temporal en claro. Prever espacio para ambos archivos. Comprobar el comportamiento con archivos grandes, contraseña incorrecta y cancelación.
