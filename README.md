# Origins

Origins es una aplicación web y móvil para conservar la memoria familiar. Permite grabar entrevistas, guardar documentos y construir un árbol genealógico por voz. La IA propone datos y relaciones que puedes revisar junto a sus fuentes.

## Probar la demo

Necesitas **Node.js 22.13 o superior** y **npm**. Ejecuta estos comandos desde la raíz del proyecto.

```sh
npm install
npm run web
```

Abre [localhost:8081](http://localhost:8081). Sin una API configurada, verás una familia ficticia. Puedes explorar la demo sin cuenta ni claves.

Si ya tienes una API configurada, activa `EXPO_PUBLIC_DEMO_MODE=true` en `apps/mobile/.env` y reinicia la web. Vuelve a ponerlo en `false` para usar datos reales.

## Trabajar con datos reales en local

1. Ejecuta `npm run setup:local` para crear los dos archivos `.env`. Si alguno ya existe, el comando se detiene. Crea el que falte a partir de la plantilla correspondiente de [la app](apps/mobile/.env.example) o [el servidor](apps/server/.env.example).
2. Configura los servicios que necesites en `apps/server/.env`. Para usar SQLite sin Supabase, añade `DEV_API_TOKEN` con un valor aleatorio de al menos 24 caracteres. Puedes generarlo con `openssl rand -hex 24`.
3. Ejecuta `npm run server` en una terminal y `npm run web` en otra. Comprueba [el estado de la API](http://localhost:3001/health) y abre [la aplicación](http://localhost:8081).

| Función | Configuración del servidor |
| --- | --- |
| Registro y recuperación por correo | `RESEND_API_KEY` y `AUTH_EMAIL_FROM` con un dominio verificado |
| Análisis de documentos | `OPENAI_API_KEY` |
| Transcripción y análisis de grabaciones | `OPENAI_API_KEY`, `ELEVENLABS_API_KEY` y FFmpeg |
| Árbol por voz en directo | Ambas claves de IA y permiso de ElevenLabs para `realtime_scribe` |

Si faltan las claves de IA, los audios quedan en cola. Mantén la aplicación abierta hasta que termine la subida y revisa las propuestas antes de aplicarlas al árbol.

## Despliegue

| Servicio | Responsabilidad |
| --- | --- |
| Supabase | Base de datos y archivos privados. Aplica las [migraciones pendientes](supabase/migrations) en orden antes de actualizar la API. |
| Railway | API y procesamiento de archivos. Usa el [Dockerfile](Dockerfile) del repositorio. |
| Vercel | Web. Configura `EXPO_PUBLIC_API_URL` con la URL pública de Railway. |

**Guarda las claves privadas solo en el servidor.** Las variables `EXPO_PUBLIC_*` son visibles para quien usa la aplicación.

Consulta la [guía de configuración y uso](docs/CONFIGURACION.md) para desplegar paso a paso, conectar un teléfono y configurar las cuentas, la IA y las copias de seguridad.

## Comandos útiles

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Inicia Expo para probar la app móvil |
| `npm run typecheck` | Comprueba los tipos de TypeScript |
| `npm run lint` | Revisa el código de la app |
| `npm test` | Ejecuta las pruebas automatizadas |
| `npm run build:web` | Genera la web en `apps/mobile/dist` |

[Arquitectura](docs/ARQUITECTURA.md) · [IA y costes](docs/AUDITORIA-IA-ORIGINS.md) · [Documentación y estado del proyecto](docs/README.md)
