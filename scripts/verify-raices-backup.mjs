// Offline only. Without --extract no plaintext is written.
import { createDecipheriv, createHash } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { homedir } from "node:os";
import assert from "node:assert/strict";

const [dir, flag, target] = process.argv.slice(2);
if (!dir || (flag && (flag !== "--extract" || !target))) {
  throw Error(
    "Uso: node scripts/verify-raices-backup.mjs CARPETA [--extract DESTINO_NUEVO]",
  );
}
const key = readFileSync(
  join(homedir(), ".config", "raices", "keys", basename(dir) + ".key"),
);
const archive = readFileSync(join(dir, "backup.enc"));
const decrypt = createDecipheriv("aes-256-gcm", key, archive.subarray(0, 12));
decrypt.setAuthTag(archive.subarray(-16));
const data = JSON.parse(
  Buffer.concat([decrypt.update(archive.subarray(12, -16)), decrypt.final()]),
);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const dump = Buffer.from(data.dump, "base64");
assert.ok(
  hash(dump) === data.dumpHash && dump.subarray(0, 5).toString() === "PGDMP",
);
const files = data.objects.map(({ data: payload, ...metadata }, index) => {
  const bytes = Buffer.from(payload, "base64");
  assert.ok(
    bytes.length === Number(metadata.metadata.size) &&
      hash(bytes) === metadata.sha256,
  );
  return { bytes, entry: { ...metadata, file: `object-${index}.bin` } };
});
console.log(
  "Copia autenticada. Archivos comprobados",
  files.length,
  "SHA-256",
  hash(archive),
);
if (target) {
  mkdirSync(target, { mode: 0o700 });
  const save = (file, contents) =>
    writeFileSync(join(target, file), contents, { flag: "wx", mode: 0o600 });
  save("public.dump", dump);
  for (const { bytes, entry } of files) save(entry.file, bytes);
  save(
    "manifest.json",
    JSON.stringify(
      {
        info: data.info,
        buckets: data.buckets,
        inventory: data.inventory,
        objects: files.map((f) => f.entry),
      },
      null,
      2,
    ),
  );
}
