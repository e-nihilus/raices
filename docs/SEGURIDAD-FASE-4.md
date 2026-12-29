# Validación previa a la publicación de Origins

**Decisión para la versión 0.3.0 del árbol de trabajo del 29 de diciembre de 2026** · Publicación bloqueada. Usar exclusivamente datos sintéticos en las pruebas internas. Faltan evidencias físicas de H1, H2 y H3, las comprobaciones de preproducción y el piloto. No se ha distribuido una compilación.

## Resultados locales

Pasaron `npm run lint`, `npm run typecheck` y `git diff --check`. Con `npm run security:voice:mac` pasaron **238 de 238 pruebas**, incluida CAMPPlus. Este comando ejecuta `npm test` con los modelos locales y muestras sintéticas temporales generadas por [el script de voz](../apps/server/test-voice-macos.sh). En otros entornos, proporcionar rutas de muestras autorizadas mediante `VOICE_TEST_SAMPLE` y `VOICE_TEST_MIX`. Comprobar que hay cero omisiones.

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
