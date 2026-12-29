# Preproducción aislada de Origins

[Índice](README.md) · [Privacidad](PRIVACIDAD.md) · [Validación de publicación](SEGURIDAD-FASE-4.md)

En Railway se ha creado el proyecto privado `origins-preproduccion` con el entorno `staging`. El servicio `origins-api-staging` y sus variables básicas están preparados como cambios pendientes. Faltan la base aislada, las credenciales, el código del candidato y el despliegue. Utiliza exclusivamente datos sintéticos.

**Creación remota aplazada.** Al comprobar el panel, las dos plazas gratuitas de Supabase estaban ocupadas. Se mantienen activos ambos proyectos. La configuración de desarrollo utiliza `Raices`. El arranque de preproducción, el inicializador y el comprobador remoto rechazan las referencias de los dos proyectos existentes. No pauses ni reutilices ninguno de ellos para esta prueba.

## Seguir desarrollando en local y Vercel

La preproducción es independiente. Conserva los archivos de entorno locales y las variables de Vercel con sus destinos actuales. Usa el perfil móvil `preview` únicamente para las pruebas aisladas. Los cambios de código se pueden seguir probando con los comandos habituales. Si una función requiere nuevas tablas o columnas, comprueba la compatibilidad con la API de cada entorno antes de desplegar sus clientes.

### Ensayo local sin credenciales

Desde la raíz, con las dependencias habituales del proyecto instaladas, ejecuta estos comandos para ensayar las migraciones. El paquete del ensayo tiene su propio archivo de dependencias y queda fuera de los workspaces de la aplicación.

```sh
npm ci --prefix scripts/staging --ignore-scripts
npm test --prefix scripts/staging
```

El [ensayo](../scripts/staging/rehearse.mjs) crea un PostgreSQL en memoria con PGlite. Simula las tablas y funciones mínimas de Auth y Storage, aplica los SQL en orden y comprueba la seguridad por filas en todas las tablas públicas. Crea dos identidades y dos familias ficticias y ejecuta el mismo [control de permisos](../apps/server/src/staging-permissions.ts) que la comprobación remota. Al terminar descarta la base. No lee los archivos de entorno de la aplicación.

El ensayo simula también una interrupción durante la instalación, confirma que se puede reiniciar desde cero y rechaza una segunda instalación sobre la base poblada. En el primer ensayo pasaron 31 migraciones y 71 tablas con seguridad por filas. La prueba cubre la visibilidad de metadatos. Siguen pendientes los archivos físicos, los permisos efectivos del proyecto alojado, la firma y caducidad de enlaces, la conexión TLS y la autenticación real. Este ensayo no acredita el control de Supabase del registro de publicación.

## 1. Preparar Supabase

1. Crea un proyecto de prueba vacío y registra su referencia independiente. Evita clonar datos, secretos o copias de producción.
2. Aplica las [migraciones](../supabase/migrations) en orden de nombre, incluida `202612290006_ai_consent.sql`. Comprueba los buckets privados `family-audio` y `family-documents`.
3. Crea dos usuarios de Supabase Auth de prueba. Asigna cada uno a una familia diferente en `family_members`. Prepara una conversación y un documento por familia con archivos sintéticos. Las rutas de Storage deben comenzar por el identificador de su familia seguido de una barra.
4. Prepara también dos cuentas de Origins para las pruebas de la API. Son cuentas distintas de las identidades de Supabase Auth usadas en la comprobación de permisos.

### Inicialización del esquema cuando haya una plaza disponible

El [inicializador](../scripts/staging/initialize.mjs) solo se usa para el paso 2, después de crear un proyecto vacío y antes de dar de alta usuarios o subir archivos. No crea proyectos, no contrata servicios ni se ejecuta durante el desarrollo o la compilación web.

En una sesión independiente, configura `SECURITY_STAGE_ENV=synthetic-only`, `SECURITY_STAGE_PROJECT_REF` con la referencia nueva, `SECURITY_STAGE_DATABASE_URL` con la conexión directa o el Session pooler de la base `postgres` en el puerto 5432 y `SECURITY_STAGE_CA_PATH` con la ruta del certificado de la CA. Usa un gestor de secretos. No cambies los archivos de entorno de la aplicación.

Cuando se decida activar el entorno, sustituye `REFERENCIA_NUEVA` por la referencia verificada en el panel para confirmar el destino de forma independiente.

```sh
node --import tsx scripts/staging/initialize.mjs REFERENCIA_NUEVA
```

El comando exige que coincidan las referencias y valida TLS. Se detiene si encuentra tablas de aplicación, usuarios de Auth, contenedores u objetos. Aplica las migraciones en una transacción y comprueba RLS, los dos contenedores privados y las columnas de consentimiento antes de confirmar. Anota la última migración aplicada y la revisión de Git. Esta instalación por SQL no registra el historial de la CLI de Supabase. Para actualizar, aplica solo los archivos posteriores y concilia el historial antes de usar la CLI. Si falla la conexión durante la confirmación, revisa el estado del proyecto antes de reintentar.

## 2. Conectar la API

En Railway, selecciona el proyecto de pruebas y revisa los cambios pendientes. Define los secretos en el servicio de destino. No los incluyas en el repositorio ni en variables públicas de Expo.

| Variables | Valor esperado |
| --- | --- |
| `ORIGINS_ENV`, `NODE_ENV`, `DATABASE_SSL` | `staging`, `production`, `true`. Se mantienen los requisitos de TLS de distribución. |
| `STAGING_SUPABASE_REF` | Referencia del proyecto de pruebas verificada de forma independiente. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | URL y clave privada del proyecto aislado. |
| `DATABASE_URL`, `SUPABASE_CA_CERT_BASE64` | Session pooler con usuario `postgres.<referencia>` o conexión directa al proyecto. Sigue la [configuración TLS](CONFIGURACION.md#2-railway). |
| `ALLOWED_ORIGINS` | Exclusivamente la URL HTTPS de la web de pruebas. |
| `RESEND_API_KEY`, `AUTH_EMAIL_FROM` | Remitente de prueba y buzones controlados para verificar cuentas. |

La [comprobación de arranque](../apps/server/src/staging.ts) rechaza discrepancias entre la referencia, la URL de Supabase y la conexión PostgreSQL. Depende de haber identificado correctamente la referencia de pruebas. Deja Google desactivado y las claves de IA sin definir hasta comprobar el aislamiento. Los presupuestos iniciales de IA son 1 USD por cuenta y 5 USD globales por periodo, con concurrencia 2 y 4. Son límites internos estimados. Configura límites independientes en cada proveedor.

Vincula la revisión candidata al servicio con el [Dockerfile](../Dockerfile) de la raíz. Revisa los cambios antes de desplegar. Comprueba en `/health` el almacenamiento `supabase` y la revisión esperada. No uses la API pública de producción para completar una prueba pendiente.

## 3. Preparar los clientes

Configura el entorno EAS `preview`. Usa `EXPO_PUBLIC_API_URL=https://<host-de-pruebas>`, `STAGING_API_HOST=<host-de-pruebas>` sin esquema y `EXPO_PUBLIC_DEMO_MODE=false`. La comprobación compara ambos destinos. La aplicación de prueba se llama **Origins Pruebas**, usa el identificador `com.raices.memoria.staging` en ambas plataformas y el esquema `raices-staging`. Necesita su propia firma y registro de dispositivos. Google debe seguir desactivado mientras el retorno móvil siga usando el esquema de producción.

La instalación separada sirve para el piloto. Para probar una migración instala primero una versión anterior con el mismo identificador de pruebas y datos sintéticos. Una instalación limpia no demuestra que la actualización conserve los originales.

## 4. Validar

Desde la raíz ejecuta `npm run security:staging` con las variables de sesión descritas en [Preproducción y proveedores](SEGURIDAD-FASE-4.md#preproducción-y-proveedores). El comprobador requiere `SECURITY_STAGE_ENV=synthetic-only` y una CA local. Mantén las credenciales del comprobador fuera de la aplicación. La prueba de solo lectura cubre también los permisos de `account_preferences` y las columnas de consentimiento.

Completa después las pruebas cruzadas de la API, escritura, vencimiento de enlaces, registros, cuotas y retirada del permiso. Registra el resultado por plataforma y revisión antes del piloto.
