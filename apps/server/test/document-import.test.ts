import assert from "node:assert/strict";
import test from "node:test";
import { maxDocumentBytes } from "@raices/shared";
import {
  draftError,
  suggestion,
  type Draft,
} from "../../mobile/src/lib/document-import.ts";

const asset = (name: string, size = 1) => ({
  name,
  size,
  lastModified: 0,
  uri: "file://test",
});

test("sugiere por el nombre del escaneo y respeta el formato del vídeo", () => {
  assert.equal(suggestion(asset("Carta_1940.JPG")), "Carta");
  assert.equal(suggestion(asset("acta-bautismo.pdf")), "Documento oficial");
  assert.equal(suggestion(asset("reliquia.png")), "Objeto familiar");
  assert.equal(suggestion(asset("familia.webp")), "Fotografía antigua");
  assert.equal(suggestion(asset("carta.mp4")), "Vídeo");
  assert.equal(suggestion(asset("árbol.ged")), "Documento familiar");
  assert.equal(suggestion(asset("foto.exe")), undefined);
});

test("cada archivo se valida de forma independiente antes de subirlo", () => {
  const draft: Draft = {
    kind: "Carta",
    file: asset("carta.md", maxDocumentBytes),
    title: "Carta",
    author: "",
    perspective: "",
    date: "",
    prevent: true,
  };
  assert.equal(draftError(draft), null);
  assert.match(draftError({ ...draft, title: " " })!, /título/);
  assert.match(
    draftError({ ...draft, file: asset("foto.jpg", maxDocumentBytes + 1) })!,
    /20 MB/,
  );
  assert.match(draftError({ ...draft, kind: "Vídeo" })!, /MP4/);
});
