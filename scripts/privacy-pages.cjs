const fs = require("node:fs");
const sections = require("../apps/mobile/src/lib/privacy.json");
const escapeText = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function page(file, title, body) {
  fs.writeFileSync(
    "apps/mobile/dist/" + file + ".html",
    `<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Origins</title>
<style>body{background:#faf9f2;color:#233f36;max-width:44rem;margin:3rem auto;padding:0 1.4rem;font:1.1rem/1.6 system-ui}h1,h2{font-family:Georgia,serif;line-height:1.15}h1{font-size:2.4rem}h2{margin-top:2rem}a{color:#155c48}nav{display:flex;flex-wrap:wrap;gap:1em}small{display:block;margin-top:2em}</style>
<nav><a href="/">Origins</a><a href="/privacidad.html">Privacidad</a><a href="/eliminar-cuenta.html">Eliminar cuenta</a></nav>
<main><small>PRUEBAS INTERNAS · BORRADOR</small><h1>${title}</h1>${body}</main></html>`,
  );
}
page(
  "privacidad",
  "Política de privacidad",
  sections
    .map(
      ([title, text]) =>
        "<h2>" + escapeText(title) + "</h2><p>" + escapeText(text) + "</p>",
    )
    .join(""),
);
page(
  "eliminar-cuenta",
  "Eliminar tu cuenta de Origins",
  `
<p>Puedes solicitar la baja desde este navegador. Antes de continuar, guarda tus entrevistas y exporta los originales que quieras conservar.</p>
<ol><li><a href="/preferences/security">Abre Cuenta y seguridad en Origins web</a> e inicia sesión. Si llegas al inicio, entra en Ajustes y selecciona Cuenta y seguridad.</li>
<li>Elige <strong>Eliminar mi cuenta</strong>. Si tu cuenta necesita una contraseña, configúrala primero.</li>
<li>Introduce tu usuario y contraseña, escribe <strong>ELIMINAR</strong> y confirma la baja definitiva.</li></ol>
<h2>Qué se elimina</h2><p>La baja es irreversible. Elimina tu cuenta, conexiones y espacios personales. Los archivos privados pueden requerir reintentos de limpieza. Los dispositivos vinculados pueden borrar grabaciones pendientes y borradores al abrir Origins con conexión.</p>
<h2>Qué se conserva</h2><p>Los espacios con otros miembros y las copias descargadas se conservan. Los plazos de conservación de registros y copias de proveedores están pendientes de verificación.</p>
<p>Si no puedes acceder, usa «He olvidado mi contraseña» en la <a href="/">pantalla de acceso</a>. El canal de atención para otras incidencias está pendiente de confirmación.</p>`,
);
