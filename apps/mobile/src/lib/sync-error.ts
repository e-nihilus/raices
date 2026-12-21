export function syncMessage(status?: number, code?: string) {
  if (code === "SCHEMA_MISSING")
    return "Falta actualizar la base de datos de Origins. El administrador debe revisar las migraciones.";
  if (status === 401) return "Tu sesión ya no es válida. Vuelve a iniciar sesión.";
  if (status === 403) return "Esta cuenta no tiene acceso a la biblioteca.";
  if (status === 429) return "Hay demasiadas solicitudes. Espera un minuto antes de reintentar.";
  if (status) return "El servidor no pudo cargar la biblioteca (HTTP " + status + "). Inténtalo más tarde.";
  if (code === "AbortError") return "El servidor tardó demasiado en responder. Vuelve a intentarlo.";
  if (code === "storage") return "No se pudo guardar la biblioteca en este dispositivo. Comprueba el espacio disponible.";
  if (code === "invalid") return "La respuesta del servidor está incompleta. Vuelve a intentarlo más tarde.";
  return "No se pudo contactar con Origins. Comprueba tu conexión y vuelve a intentarlo.";
}
