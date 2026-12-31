# Origins

Origins permite grabar historias familiares, conservar documentos y construir un árbol genealógico en web, iOS y Android. Desde una ficha puedes volver a los recuerdos que la documentan. Antes de aceptar un parentesco sugerido por la IA, puedes contrastar las citas con la grabación o el documento original.

[Guía de uso](docs/USO.md) · [Configuración](docs/CONFIGURACION.md) · [Arquitectura y API](docs/ARQUITECTURA.md) · [Privacidad](docs/PRIVACIDAD.md) · [Preproducción](docs/PREPRODUCCION.md) · [Toda la documentación](docs/README.md)

> **Estado de publicación**
> La [última revisión de seguridad](docs/SEGURIDAD-FASE-4.md) mantiene bloqueada la publicación de la versión móvil 0.3.0. Quedan pruebas en dispositivos físicos, preproducción y piloto. Usa datos ficticios en las pruebas internas.

## Iniciar la aplicación en local

Necesitas **Node.js 22.13 o superior** y **npm**. La primera vez, ejecuta `npm ci` desde la raíz del repositorio y [configura la API local](#conectar-la-aplicación-a-una-api-local).

Para usar tu cuenta con la API local, **abre dos terminales en la raíz del repositorio** y deja ambos procesos en ejecución mientras uses la aplicación.

1. **Terminal 1** — Ejecuta `npm run server` y comprueba que [la API responde](http://localhost:3001/health).
2. **Terminal 2** — Ejecuta `npm run web` y abre manualmente [localhost:8081](http://localhost:8081) o la dirección que indique Expo.

## Explorar la demo web

Para probar la demo sin servidor, deja `EXPO_PUBLIC_API_URL` sin configurar y ejecuta `npm run web` tras instalar las dependencias con `npm ci`. Abre la dirección que indique Expo. Verás una familia ficticia sin necesidad de cuenta ni claves. En **Familia**, busca una persona y cambia la perspectiva del árbol. En **Recuerdos**, abre una conversación y consulta la transcripción.

Si ya configuraste el servidor, pon `EXPO_PUBLIC_DEMO_MODE=true` en `apps/mobile/.env` y reinicia Expo para volver a la demo.

## Conectar la aplicación a una API local

Una vez instaladas las dependencias, detén Expo y ejecuta lo siguiente.

```sh
npm run setup:local
openssl rand -hex 24
```

1. El [asistente](scripts/setup-local.mjs) crea `apps/server/.env` y `apps/mobile/.env` solo si faltan ambos. Si ya existe uno, copia únicamente la plantilla que falte del [servidor](apps/server/.env.example) o de la [aplicación](apps/mobile/.env.example).
2. Añade `DEV_API_TOKEN=` seguido del valor generado a **`apps/server/.env`**. Para SQLite deja `DATABASE_URL` vacía. El token de desarrollo permite arrancar el servidor. El acceso a la biblioteca requiere una sesión de usuario.
3. En **`apps/mobile/.env`** usa `EXPO_PUBLIC_API_URL=http://localhost:3001` y `EXPO_PUBLIC_DEMO_MODE=false`. Las variables `EXPO_PUBLIC_*` son visibles en el cliente. Guarda las claves privadas solo en el servidor.
4. Ejecuta `npm run server` en una terminal. Abre [el estado de la API](http://localhost:3001/health) y comprueba que aparecen `"ok": true` y `"storage": "local"`. Sin claves de IA es normal ver `"aiConfigured": false`.
5. Ejecuta `npm run web` en otra terminal. Para crear una cuenta por correo configura antes el remitente de Resend y reinicia la API. Para probar en un [teléfono](docs/CONFIGURACION.md#probar-en-un-teléfono), usa `npm run dev`.

### Servicios según la función

| Función | Requisitos del servidor |
| --- | --- |
| Registro y recuperación por correo | `RESEND_API_KEY` y `AUTH_EMAIL_FROM` de un dominio verificado |
| Extracción de datos de documentos | `OPENAI_API_KEY` |
| Transcripción y análisis de recuerdos, entrevistas por turnos | `OPENAI_API_KEY`, `ELEVENLABS_API_KEY` y FFmpeg |
| Entrevista en directo | OpenAI, micrófono y HTTPS o localhost |
| Árbol por voz en directo | Ambas claves de IA y permiso de ElevenLabs para `realtime_scribe` |
| Reconocimiento opcional del titular | [Modelos locales y clave de perfil](docs/CONFIGURACION.md#reconocer-la-voz-del-titular) |

Las llamadas a proveedores pueden generar costes. Consulta [modelos y consumo](docs/AUDITORIA-IA-ORIGINS.md) y [cuotas](docs/SEGURIDAD-FASE-3.md). Si una grabación queda pendiente, distingue entre el archivo local y la cola del servidor con la [guía de diagnóstico](docs/USO.md#resolver-problemas).

## Desarrollar y verificar cambios

El repositorio usa npm workspaces. Los paquetes conservan el prefijo interno `@raices/`.

| Ruta | Contenido |
| --- | --- |
| [apps/mobile/src](apps/mobile/src) | Pantallas de Expo Router, componentes, estado y almacenamiento del dispositivo |
| [apps/server/src](apps/server/src) | API Express, sesiones, permisos, archivos y procesamiento en segundo plano |
| [packages/shared/src](packages/shared/src) | Tipos y validaciones compartidos |
| [supabase/migrations](supabase/migrations) | Cambios de PostgreSQL, independientes del [esquema SQLite](apps/server/src/schema.sql) |

| Comando | Resultado |
| --- | --- |
| `npm run typecheck` | Comprueba TypeScript en los paquetes |
| `npm run lint` | Revisa la aplicación Expo |
| `npm test` | Ejecuta la [suite automatizada](apps/server/test) |
| `npm run build:web` | Genera la web en `apps/mobile/dist` |

Para preparar un entorno de pruebas, sigue la [guía de despliegue](docs/CONFIGURACION.md). Aplica primero las migraciones de Supabase, despliega la API en Railway con el [Dockerfile](Dockerfile) y compila la web en Vercel con la URL HTTPS de la API. SQLite queda en el equipo de desarrollo. Revisa el [recorrido de validación](docs/VALIDACION.md) y las [evidencias de seguridad pendientes](docs/SEGURIDAD-FASE-4.md) antes de distribuir una versión.
