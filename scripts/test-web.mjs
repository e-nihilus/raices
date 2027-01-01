import { execFileSync } from "node:child_process";
import { accessSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2] || "apps/mobile/dist";
accessSync(join(root, "index.html"));

function check(script, env = {}, args = []) {
  console.log(script);
  execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/" + script, root, ...args],
    {
      stdio: "inherit",
      env: { ...process.env, CHECK_WAKE: "0", ...env },
    },
  );
}

check("check-mobile-web.mts", {
  CHECK_MODE: "1",
  CHECK_INBOX: "1",
  CHECK_QUESTIONS: "1",
});
check("check-live-web.mts", { CHECK_VOICE_UI: "1" });
check("check-sessions-web.mts");
check("check-sessions-web.mts", { CHECK_DISCOVERIES: "1" });
check("check-sessions-web.mts", { CHECK_PLAN: "1" });
check("check-shared-browser.mts", {}, ["--pending", "--interrupt"]);
check("check-shared-browser.mts", {}, ["--family-home"]);
check("check-shared-browser.mts", {}, ["--biography"]);
check("check-shared-browser.mts", {}, ["--family-map"]);
check("check-shared-browser.mts", {}, ["--book"]);
