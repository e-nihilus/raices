import { X509Certificate } from "node:crypto";

export function postgresOptions(
  connectionString: string,
  production: boolean,
  verify: boolean,
  loadCA: () => string,
) {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw Error("DATABASE_URL inválida.");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname)
    throw Error("DATABASE_URL debe identificar un servidor PostgreSQL.");
  if (production && !verify)
    throw Error("Producción requiere DATABASE_SSL=true.");
  if (verify) {
    for (const key of url.searchParams.keys()) {
      if (!["application_name", "connect_timeout"].includes(key))
        throw Error(
          "Quita los parámetros de conexión incompatibles de DATABASE_URL. Configura TLS con DATABASE_SSL y la CA.",
        );
    }
    const ca = loadCA();
    if (!ca.includes("-----BEGIN CERTIFICATE-----"))
      throw Error("Falta el certificado de la CA de PostgreSQL.");
    new X509Certificate(ca);
    return { connectionString, ssl: { ca, rejectUnauthorized: true } };
  }
  return { connectionString };
}
