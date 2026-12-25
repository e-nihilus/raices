const updated = new Date().toISOString();
const build =
  process.env.EAS_BUILD_ID ||
  process.env.VERCEL_DEPLOYMENT_ID ||
  [process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 10) || "local", Date.now()].join(
    "-",
  );
module.exports = ({ config }) => ({
  ...config,
  extra: { ...config.extra, build, updated },
});
