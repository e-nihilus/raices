function apiEndpoint(value, development, web) {
  const raw = (value || "").trim();
  if (!raw && (development || web)) return "";
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw Error(
      "Configura EXPO_PUBLIC_API_URL con una dirección HTTPS válida.",
    );
  }
  const local =
    /^(localhost|127(?:\.\d+){3}|\[::1\]|10(?:\.\d+){3}|192\.168(?:\.\d+){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d+){2})$/.test(
      url.hostname,
    );
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (development && local && url.protocol === "http:")
    )
  )
    throw Error(
      "Origins requiere una API HTTPS sin credenciales ni parámetros.",
    );
  return url.href.replace(/\/+$/, "");
}
module.exports = { apiEndpoint };
