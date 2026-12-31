# Validación previa a la publicación de Origins

**Decisión del 31 de diciembre de 2026 para Origins 0.3.0 · Publicación bloqueada.** Pasaron las comprobaciones locales. Faltan pruebas en teléfonos, preproducción, revisión de proveedores y piloto. No se ha distribuido una compilación ni se ha aceptado ningún riesgo.

## Registro local de 1.14

Se probó el árbol de trabajo sobre `4897c9723663f4eb694664e0eff723d2aa9b345a`, incluidos cambios sin confirmar. La referencia local `local-4897c97-90a5ef330017` identifica el manifiesto de fuentes y pruebas. No sustituye a la revisión de una compilación firmada. Entorno de pruebas con macOS 27.3 arm64, Node 26.12.1, Expo 57, cuentas ficticias, SQLite temporal y micrófono sintético.

| Plataforma | Artefacto o dispositivo | Resultado y alcance |
| --- | --- | --- |
| Web | Chromium 149.0.7827.55, ventanas de 320 a 768 px. Entrada JS `ea9e687e3d82663e` | Pasaron la grabación, recuperación, navegación, baja, sincronización y exportación. Se generaron las páginas de privacidad y baja y se comprobaron las 16 secciones de privacidad. |
| Web con voz activada | Chrome 159.0.8154.113. Entrada JS `62c7b63d04c20311` | Pasaron el directo y las consultas con respuestas simuladas, incluida la recuperación de errores. Este recorrido no acredita el piloto con personas. |
| iOS | Paquete Hermes de preview `b2a2d211069bae12` | Exportado. No se instaló en un iPhone. Las pruebas de la rama iOS usaron adaptadores simulados en Chromium. H1–H8 físicos pendientes. |
| Android | Paquete Hermes de preview `6012df2927f1e41d` | Exportado. No se instaló en un teléfono Android. H1–H8 físicos pendientes. |

Los identificadores de artefacto son los 16 primeros caracteres del SHA-256 de la entrada de cada paquete. Se usó un destino ficticio de pruebas. En este equipo solo están disponibles las herramientas de línea de comandos de Apple, sin `simctl` ni Xcode completo, y no se encontró `adb`. No hay números de compilación instalados ni resultados físicos que atribuir a los paquetes.

### Pruebas ejecutadas

| Caso | Resultado observado y evidencia |
| --- | --- |
| Grabación sin red y disco lleno simulado | El [recorrido móvil en Chromium](../scripts/check-mobile-web.mts) pausó y continuó la grabación. Se inyectó `QuotaExceededError` al escribir el índice local. Tras reintentar, reconectar y recargar quedó un único audio no vacío en IndexedDB. Sincronizar conservó un pendiente y no creó otra conversación en el servidor. |
| Interrupciones y reinicios | El [ensayo de audio](../scripts/audio-interruptions/check.mjs) pasó 89 escenarios, 44 web y 45 de la rama iOS simulada. Incluyen 18 reaperturas. No se llenó el disco real. |
| Baja y aislamiento | En [dos cuentas locales](../scripts/check-shared-browser.mts), una contraseña incorrecta conservó sesión, biblioteca y borrador de A. La baja confirmada eliminó la cuenta del servidor de prueba y sus datos exclusivos. Tras recargar, B accedió a su biblioteca y se conservaron sus audios y el compartido. También pasaron el cierre en dos pestañas y el borrado local sin baja. |
| Permisos, reintentos y copias | El mismo script verificó retirada del permiso sin subir audio, selección de envíos y reintento tras HTTP 503. Cancelar el ZIP no produjo descarga. Se rechazó una contraseña incorrecta y se recuperaron tres WAV idénticos a los originales. |
| Directo y voz | En [Chrome](../scripts/check-live-web.mts) se simuló la caída inicial, se reintentó y se guardó tras silenciar y reactivar. Se comprobó el reintento tras agotar la cuota al escribir en IndexedDB, navegación y descarte con y sin consultas, activación por voz, marca, deshacer y reproducción desde un destacado. |
| Interfaz | Teclado, foco, participantes, búsqueda, cronologías, citas, reproducción, tema oscuro, texto ampliado, contraste y movimiento reducido tras recargar. Quedan la prueba con personas mayores, los lectores de pantalla y el recorrido completo de notificaciones. |
| Migraciones de servidor | [Ensayo aislado](PREPRODUCCION.md#ensayo-local-sin-credenciales) con PGlite, 31 migraciones, 71 tablas con seguridad por filas y dos familias ficticias. Se probó reiniciar tras una interrupción y rechazar la reinstalación sobre una base poblada. |

### Resultado del control de publicación

El registro privado local se guardó en `.data/validacion-20261231/`, fuera de Git. Contiene `candidato.json`, `revision.txt`, `fuentes.sha256`, `suite.txt`, `interrupciones.txt` y `resultado.txt`. Solo se acreditaron la suite con CAMPPlus y el lector v1. El [verificador](../scripts/security-release.cjs) devolvió código 1 con **27 entradas pendientes**. Son 16 controles físicos, dos fichas de dispositivo, seis controles generales y tres incidentes que aún deben descartarse. Son comprobaciones pendientes, no 27 fallos observados.

1. Preparar una revisión identificable y la [preproducción aislada](PREPRODUCCION.md). Railway mostró el entorno `staging` y el servicio `origins-api-staging` sin despliegues. Faltaban las variables de sesión `SECURITY_STAGE_*`. El comprobador se detuvo antes de conectarse. No se utilizaron producción ni las bases de desarrollo.
2. Verificar los cinco controles remotos de Supabase, enlaces, registros, retención y PostgreSQL. Incluir la API desplegada, dos familias, los archivos y el vencimiento real. Faltan también el correo, el análisis largo, las propuestas familiares y la revisión independiente de [Validación](VALIDACION.md).
3. Completar H1–H8 de la tabla inferior en cada plataforma con una compilación interna, modelo y sistema identificados. Descartar pérdida de originales, acceso cruzado y fallo de migración con evidencia. Detener la distribución ante un incidente.
4. Documentar el piloto autorizado con datos sintéticos. Emitir un registro nuevo para la revisión compilada y repetir el verificador antes de decidir. No trasladar automáticamente el resultado local a otro candidato.

### Cómo repetir las comprobaciones web

Desde la raíz, con `playwright-core`, Chromium, Chrome y FFmpeg disponibles. Si Playwright se instaló aparte, definir `M0_TOOLS` y `MOBILE_TOOLS` con su directorio. Usar una sesión sin credenciales de servicios externos. La prueba de activación usa la voz sintética Paulina de macOS.

```sh
salida=$(mktemp -d)
export EXPO_NO_DOTENV=1 EXPO_OFFLINE=1 EXPO_PUBLIC_API_URL=https://origins.test/api EXPO_PUBLIC_DEMO_MODE=false
(cd apps/mobile && ../../node_modules/.bin/expo export --platform web --clear --output-dir "$salida/web")
(cd apps/mobile && EXPO_PUBLIC_LISTEN_PILOT=web=wake ../../node_modules/.bin/expo export --platform web --clear --output-dir "$salida/pilot")
(cd apps/mobile && EAS_BUILD_PROFILE=preview STAGING_API_HOST=origins.test ../../node_modules/.bin/expo export --platform ios --platform android --output-dir "$salida/native")
node scripts/audio-interruptions/check.mjs
node --import tsx scripts/check-mobile-web.mts "$salida/web"
node --import tsx scripts/check-shared-browser.mts "$salida/web"
node --import tsx scripts/check-shared-browser.mts "$salida/web" --deletion
node --import tsx scripts/check-shared-browser.mts "$salida/web" --providers
node --import tsx scripts/check-shared-browser.mts "$salida/web" --pending
node --import tsx scripts/check-shared-browser.mts "$salida/web" --pending --interrupt
node --import tsx scripts/check-live-web.mts "$salida/pilot"
CHECK_VOICE_UI=1 node --import tsx scripts/check-live-web.mts "$salida/pilot"
CHECK_WAKE=1 node --import tsx scripts/check-live-web.mts "$salida/pilot"
```

## Resultados locales

Pasaron `npm run lint`, `npm run typecheck` y `git diff --check`. Con `npm run security:voice:mac` pasaron **289 de 289 pruebas**, incluida CAMPPlus. Este comando ejecuta `npm test` con los modelos locales y muestras sintéticas temporales generadas por [el script de voz](../apps/server/test-voice-macos.sh). En otros entornos, proporcionar rutas de muestras autorizadas mediante `VOICE_TEST_SAMPLE` y `VOICE_TEST_MIX`. Comprobar que hay cero omisiones.

| Hallazgo | Evidencia automatizada | Pendiente en iOS y Android |
| --- | --- | --- |
| H1 | [Recuperación y limpieza de tres respuestas](../apps/server/test/local-cleanup.test.ts) | Interrumpir una copia, simular disco lleno, recuperar y contar originales al terminar y descartar. |
| H2 | [Baja, reintento y separación de cuentas](../apps/server/test/local-cleanup.test.ts) | Eliminar A con borrador, reiniciar y comprobar que B conserva sus archivos. Probar también cierre normal y baja rechazada. |
| H3 | [Migración y lectura compatible v1](../apps/server/test/vault.test.ts) | Actualizar con datos anteriores, cancelar biometría, buscar marcas sintéticas en disco, grabar con pantalla bloqueada y reproducir. |
| H4 | [Reglas del plugin nativo](../apps/server/test/security-phase4.test.ts) | Restaurar copia y transferir a otro teléfono. Comprobar autenticación, permisos, originales recuperables y vista de recientes. |
| H5 | [Limpieza y restauración cifrada](../apps/server/test/local-cleanup.test.ts) | Compartir y abrir JSON, ZIP y legado. Probar cancelación, fallo, cierre forzado y caché tras reinicio. |
| H6 | [Cola sin red](../apps/server/test/security-phase3.test.ts) y [revocación](../apps/server/test/security.test.ts) | Salir en modo avión, reiniciar, reconectar y confirmar desde otro equipo que solo desaparece la sesión original. |
| H7 | [Rechazo de HTTP y certificado no fiable](../apps/server/test/security-phase3.test.ts) | Iniciar sesión contra preproducción, sincronizar y subir audio mediante HTTPS. |
| H8 | [Cuotas y reanudación con dos conexiones SQLite](../apps/server/test/security-phase3.test.ts) | Repetir con dos procesos PostgreSQL, cuentas bajo una IP, proveedor simulado y comprobación del aviso en pantalla. |

La prueba del plugin inspecciona el manifiesto, los XML y el código generado a partir de plantillas de prueba. La del lector abre una biblioteca y audio de formato v1 generados independientemente del escritor actual. Ambas son simulaciones locales.

## Preproducción y proveedores

- Ejecutar `npm run security:staging` en un entorno aislado con dos usuarios **Supabase Auth** de prueba y familias distintas en `family_members`. Preparar una conversación con audio y un documento por familia en sus respectivos buckets privados. Los identificadores de `app_users` corresponden a otra vía de autenticación.
- Proporcionar por el gestor de secretos las variables `SECURITY_STAGE_PROJECT_REF`, `SECURITY_STAGE_DATABASE_URL`, `SECURITY_STAGE_CA_PATH`, `SECURITY_STAGE_USER_A`, `SECURITY_STAGE_USER_B`, `SECURITY_STAGE_FAMILY_A` y `SECURITY_STAGE_FAMILY_B`. Establecer `SECURITY_STAGE_ENV=synthetic-only` tras comprobar el destino. La conexión necesita poder asumir los roles anon y authenticated. El [comprobador](../apps/server/src/check-staging.ts) usa TLS y una transacción de solo lectura. Comprueba los controles positivos, permisos de tablas privadas seleccionadas y visibilidad de conversaciones y objetos bajo ambos roles. La política esperada permite al usuario autenticado leer audio de su propia familia y reserva los documentos a la API. Referencias de [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) y [Storage](https://supabase.com/docs/guides/storage/security/access-control).
- Repetir en la API con dos cuentas de Origins. Verificar acceso propio y denegación cruzada de biblioteca, exportaciones, archivos y emisión de enlaces. Abrir audio, respuesta y documento antes y después de 600 segundos desde un cliente sin caché. Los [ensayos locales](../apps/server/test/storage.test.ts) adelantaron el reloj y comprobaron el rechazo al vencimiento. También se exige `no-store` en la respuesta que entrega el enlace. Falta medir la caducidad efectiva en Storage y revisar las políticas de escritura en el proyecto de prueba.
- Provocar un error controlado con una marca sintética. Revisar API, proxy, tareas, trazas y registros del proveedor para descartar contenido, cabeceras, credenciales y URL firmadas. La [regresión local](../apps/server/test/security.test.ts) comprueba la respuesta y la consola de la API.
- Registrar proveedor, tipo de dato, plazo efectivo, borrado, excepciones y responsable. Revisar copias y registros de Supabase y Railway, [OpenAI](https://developers.openai.com/api/docs/guides/your-data/) y [ElevenLabs](https://elevenlabs.io/docs/eleven-api/resources/zero-retention-mode). Se verificó `store: false` en los ajustes de Responses. Queda confirmar la configuración contractual de cada servicio, incluido directo y correo, sin asumir retención cero.

## Registro y decisión

Crear un archivo privado por candidato. Usar el identificador de la revisión que se compiló y anotar el número de compilación de cada plataforma.

```sh
npm run --silent security:release -- --plantilla > /ruta/privada/candidato.json
npm run security:release -- /ruta/privada/candidato.json REVISION_COMPILADA
```

En cada plataforma anotar modelo físico, sistema y compilación. Para cada recorrido y control indicar `resultado` igual a `ok` y una referencia a evidencia anonimizada. Registrar los tres incidentes como `false` solo tras descartarlos. No guardar datos personales, números de serie, tokens, enlaces de descarga ni material familiar en el registro.

Para una aceptación explícita de riesgo medio, indicar `riesgo` con evidencia en esa plataforma y añadir a `riesgos` una entrada como `ios-H4` con `motivo`, `responsable` y `revision` futura en formato AAAA-MM-DD. Un resultado pendiente o fallido bloquea el control. Ninguna excepción cubre H1, H2, H3 ni los incidentes críticos.

Distribuir primero la compilación interna del perfil `preview` a un grupo autorizado con datos sintéticos. Registrar el piloto y revisar la evidencia antes de ampliar. Si se pierde un original, aparece acceso cruzado o falla la migración, parar la distribución, conservar los datos y corregir con una versión que mantenga el lector v1. Evitar reinstalar o volver a una versión incapaz de leer los datos migrados.

El [comando de revisión](../scripts/security-release.cjs) devuelve un código distinto de cero ante ausencias o excepciones caducadas. Comprueba el registro declarado. La autenticidad de las evidencias requiere revisión humana. El comando no publica ni intercepta una distribución manual en EAS.
