const { apiEndpoint } = require("./src/lib/api-endpoint");
const updated = new Date().toISOString();
const build =
  process.env.EAS_BUILD_ID ||
  process.env.VERCEL_DEPLOYMENT_ID ||
  [process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 10) || "local", Date.now()].join(
    "-",
  );
module.exports = ({ config }) => {
  const args = process.argv;
  const profile = process.env.EAS_BUILD_PROFILE;
  const exportNative =
    (args.includes("export") && !args.includes("web")) ||
    (args.includes("export:embed") &&
      !args.includes("--dev=true") &&
      !(args.includes("--dev") && args[args.indexOf("--dev") + 1] === "true"));
  if (
    (profile && profile !== "development") ||
    exportNative ||
    (process.env.EAS_BUILD === "true" && profile !== "development")
  )
    apiEndpoint(process.env.EXPO_PUBLIC_API_URL, false, false);
  if (profile === "preview") {
    const expected = process.env.STAGING_API_HOST;
    if (!expected || new URL(process.env.EXPO_PUBLIC_API_URL).host !== expected || process.env.EXPO_PUBLIC_DEMO_MODE === "true")
      throw Error("Comprueba STAGING_API_HOST y la API de preproducción.");
    config = {
      ...config,
      name: "Origins Pruebas",
      scheme: "raices-staging",
      android: {...config.android, package: "com.raices.memoria.staging"},
      ios: {...config.ios, bundleIdentifier: "com.raices.memoria.staging"},
    };
  }
  return {
    ...config,
    extra: { ...config.extra, build, updated },
  };
};
