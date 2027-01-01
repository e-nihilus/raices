import test from "node:test";
import assert from "node:assert/strict";
import { pickScanImage } from "../../mobile/src/lib/scan-picker.ts";

test("la galería y la web no piden permiso nativo, y cancelar no selecciona fotos", async () => {
  const calls: string[] = [];
  const cancel = { canceled: true, assets: null } as const;
  const picker = {
    async requestCameraPermissionsAsync() {
      calls.push("permiso");
      return { granted: false };
    },
    async launchCameraAsync() {
      calls.push("cámara");
      return cancel;
    },
    async launchImageLibraryAsync() {
      calls.push("galería");
      return cancel;
    },
  };
  assert.equal(await pickScanImage(picker, false, false), cancel);
  assert.equal(await pickScanImage(picker, true, true), cancel);
  assert.deepEqual(calls, ["galería", "cámara"]);
  await assert.rejects(pickScanImage(picker, true, false), /Sin acceso/);
  assert.equal(calls.join(","), "galería,cámara,permiso");
  picker.requestCameraPermissionsAsync = async () => {
    calls.push("permiso");
    return { granted: true };
  };
  assert.equal(await pickScanImage(picker, true, false), cancel);
  assert.deepEqual(calls.slice(-2), ["permiso", "cámara"]);
});
