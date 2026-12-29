# Seguridad de la API y las aplicaciones móviles

## Despliegue

1. Aplicar las migraciones pendientes por orden, incluidas [revocaciones](../supabase/migrations/202612290003_session_revocations.sql) y [reservas](../supabase/migrations/202612290004_ai_quotas.sql). Ambas tablas tienen RLS y quedan fuera del acceso de los clientes.
2. Configurar [TLS](CONFIGURACION.md) y los mismos límites en todas las réplicas y procesos de cola. Actualizar primero la API y los trabajadores. Comprobar el acceso a la base de datos con el rol del servidor.
3. Publicar las aplicaciones con la URL HTTPS definitiva. Las pruebas de lanzamiento deben incluir inicio de sesión, sincronización y subida de un audio ficticio en iOS y Android contra el entorno de pruebas.

## Cierre sin conexión

Al salir, la aplicación deriva una credencial SHA-256 con el prefijo `origins-logout-v1:`, la guarda en SecureStore y elimina la sesión local sin esperar a la red. AsyncStorage solo indexa las entradas en móvil. El servidor guarda el hash de la credencial y lo asocia a una sesión. Registra las sesiones anteriores cuando vuelven a autenticarse, incluida la restauración mediante `/auth/me`.

La aplicación reintenta al arrancar, al volver a primer plano, cada 45 segundos mientras esté activa con cierres pendientes o al pulsar el botón de reintento. Solo envía la prueba a la API configurada originalmente. Una respuesta correcta de `POST /auth/revoke` permite retirarla. Repetirla después de iniciar otra sesión es inocuo. La revocación desde Seguridad en otro dispositivo sigue disponible.

Si falla el almacenamiento, la prueba solo persiste en memoria. Si se pierde el dispositivo, se desinstala la app o nunca se recupera la conexión, un token ya copiado podría usarse hasta el vencimiento original, como máximo **30 días desde su emisión**, salvo revocación remota. Si falla la derivación de la prueba, hay que usar la revocación remota.

**Transición propuesta.** Probar accesos de 15 minutos con una credencial de renovación rotatoria por dispositivo y una duración absoluta de 30 días. Revocar la cadena de renovación ante reutilización o cierre. Publicar primero la API compatible, intercambiar una vez las sesiones antiguas al restaurarlas sin prolongar su vencimiento y dejar de aceptar el formato anterior tras 30 días desde la última emisión. Antes del cambio, validar renovaciones concurrentes, modo avión y recuperación tras interrumpir una escritura en SecureStore. La versión actual mantiene el plazo anterior.

## Cuotas de IA

Valores iniciales de prueba basados en las [estimaciones del proyecto](AUDITORIA-IA-ORIGINS.md). Una hora de transcripción y mil caracteres de voz representan 0,28 USD estimados. Conviene ajustar estos valores con consumos de pruebas representativos y las facturas del proveedor.

| Variable | Valor inicial | Uso |
| --- | ---: | --- |
| AI_PERIOD_HOURS | 24 | Ventanas fijas desde el inicio de la época Unix, por defecto a medianoche UTC |
| AI_ACCOUNT_CALLS | 300 | Solicitudes por cuenta y periodo |
| AI_ACCOUNT_MINUTES | 180 | Audio y reservas de directo por cuenta |
| AI_ACCOUNT_CONCURRENCY | 4 | Solicitudes simultáneas por cuenta |
| AI_ACCOUNT_USD | 3 | Presupuesto estimado por cuenta |
| AI_GLOBAL_CALLS | 10000 | Solicitudes del servicio por periodo |
| AI_GLOBAL_CONCURRENCY | 32 | Solicitudes simultáneas del servicio |
| AI_GLOBAL_USD | 100 | Presupuesto global estimado |
| AI_TEXT_RESERVE_USD | 0.05 | Reserva por llamada a modelos de texto o imagen |
| AI_LIVE_RESERVE_USD | 1 | Reserva al abrir una sesión de voz |
| AI_LIVE_RESERVE_MINUTES | 60 | Duración presupuestada por sesión de voz |

- OpenAI cubre extracción, verificación, resumen, búsquedas, consultas, entrevistas, documentos, fotos y análisis del árbol. El servidor ajusta la reserva al uso estimado cuando conoce el modelo y los tokens. ElevenLabs usa duración medida con FFmpeg para la transcripción y caracteres para la síntesis.
- La voz en directo reserva una cantidad fija al abrir la sesión de entrevista o dictado. La concurrencia cubre la negociación. El audio posterior viaja directamente al proveedor y la API carece de medición final. El coste real puede superar la reserva. Configurar también límites y alertas en el proveedor. El servidor emite una advertencia en el registro al cruzar el 80 % con una reserva global.
- Las peticiones se atribuyen a la cuenta autenticada. Audio y documentos se atribuyen al gestor del archivo. El análisis familiar usa el primer gestor asociado por orden de conversación. A falta de gestor se emplea la familia. Los límites por IP se conservan.
- La reserva usa una transacción corta con bloqueo asesor en PostgreSQL o escritura inmediata en SQLite. El trabajo externo queda fuera de ella. Los fallos liberan la reserva y una interrupción del proceso deja de ocupar concurrencia a los 65 minutos. Los registros de consumo se depuran al reservar y conservan el periodo actual y el anterior, además de reservas activas.
- Para repetir una petición HTTP, reutilizar la misma cabecera `Idempotency-Key` de 12 a 100 letras ASCII, dígitos, guiones o guiones bajos. Una operación ya reservada o contabilizada devuelve 409. Sin clave válida cada petición es independiente. Los trabajos usan el identificador, la fecha de programación y la etapa. Se reutilizan las transcripciones, los datos extraídos y el texto de documentos ya guardados. Una caída tras la aceptación externa y antes de guardar el resultado, o una etapa parcialmente terminada, puede requerir llamadas nuevas. La base local no garantiza una única factura del proveedor.
- Una cuota agotada devuelve 429 con `Retry-After` y `retryAt`. Audio y documentos permanecen en cola sin gastar intentos de fallo. El análisis del árbol aplaza su ejecución. Un archivo que por sí solo excede el presupuesto requiere ajustar el límite o reducir el archivo.

## Verificación

Las pruebas de [transporte, cola y cuotas](../apps/server/test/security-phase3.test.ts) y [API](../apps/server/test/security.test.ts) usan datos sintéticos, un servidor TLS local, dos conexiones a SQLite y proveedores simulados. La prueba TLS requiere OpenSSL. Expo rechazó una exportación con HTTP y generó los paquetes de ambas plataformas con HTTPS.

Queda validar en preproducción la cadena de confianza de Supabase, el bloqueo entre réplicas PostgreSQL y el consumo de voz real. En dispositivos físicos, salir en modo avión, reiniciar, reconectar, entrar de nuevo y verificar desde otra sesión que desaparece únicamente la sesión antigua.
