import { AudioSavePanel } from "../../apps/mobile/src/components/AudioSavePanel";
import { createRoot } from "react-dom/client";
import {
  LibraryProvider,
  useLibrary,
} from "../../apps/mobile/src/state/LibraryProvider";
import Interview from "../../apps/mobile/src/app/interview";
import { log, end } from "./ports";
window.end = end;
function Probe() {
  window.lib = useLibrary();
  return lib.loaded && ["live", "turns"].includes(log.flow) ? (
    <Interview />
  ) : null;
}
createRoot(document.querySelector("main")).render(
  <LibraryProvider
    account={{ id: location.hash.slice(1) || "a" }}
    initialError=""
  >
    <Probe />
    <AudioSavePanel />
  </LibraryProvider>,
);
