import {limits} from "./quota.ts";
import { verifyVoiceSetup } from "./voice-profiles.ts";
import { cleanAccountFiles } from "./account-deletion.ts";
import { createDatabase } from "./db.ts";
import { createApp } from "./app.ts";
import { startWorker } from "./worker.ts";
import { aiConfigured } from "./ai.ts";
import { checkStagingTarget } from "./staging.ts";
checkStagingTarget(process.env);
limits();
if (
  !process.env.DATABASE_URL &&
  (process.env.NODE_ENV === "production" ||
    !process.env.DEV_API_TOKEN ||
    process.env.DEV_API_TOKEN.length < 24)
)
  throw new Error(
    "Configura DEV_API_TOKEN (24 caracteres mínimo) para desarrollo, o PostgreSQL y Supabase para producción.",
  );
if (
  process.env.DATABASE_URL &&
  (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)
)
  throw new Error(
    "El modo cloud requiere PostgreSQL, Supabase Auth y Storage configurados juntos.",
  );
const db = createDatabase();
await verifyVoiceSetup(db);
const stop = startWorker(db);
let cleaning = false;
async function clean() {
  if (cleaning) return;
  cleaning = true;
  try {
    await cleanAccountFiles(db);
  } catch {
    console.error("Limpieza de archivos pendiente.");
  } finally {
    cleaning = false;
  }
}
const cleanupTimer = setInterval(() => void clean(), 30000);
void clean();
const server = createApp(db).listen(
  Number(process.env.PORT || 3001),
  process.env.HOST || "127.0.0.1",
  () =>
    console.log(
      `Origins API en puerto ${process.env.PORT || 3001}. IA ${aiConfigured() ? "configurada" : "pendiente de configurar"}.`,
    ),
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    clearInterval(cleanupTimer);
    stop();
    server.close(() => void db.close().then(() => process.exit(0)));
  });
