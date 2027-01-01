import {
  findCities,
  locate,
  mapItems,
  parseMap,
} from "../../mobile/src/lib/family-map.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  relationshipIdentityKey,
  type Library,
  type MediaSettings,
} from "@raices/shared";
import {
  profileDates,
  profileMedia,
} from "../../mobile/src/lib/person-profile.ts";
import { timeline } from "../../mobile/src/lib/timeline.ts";
import { relationshipCitations } from "../../mobile/src/lib/family-route.ts";

function fixture(): Library {
  const media: MediaSettings = {
    policy: "include",
    subjects: ["eva"],
    tags: [],
    canEdit: true,
    revision: 1,
  };
  const text = "Eva nació en 1952. Rosa es madre de Eva.";
  const relation = {
    id: "link",
    fromId: "rosa",
    toId: "eva",
    type: "madre",
    claimId: "c",
  };
  const claim = {
    id: "c",
    personId: "eva",
    quote: text,
    statement: text,
    certainty: "confirmed" as const,
  };
  const event = {
    id: "b",
    type: "birth",
    description: "Nacimiento",
    year: 1952,
    personIds: ["eva"],
    place: null,
    claimIds: ["c"],
    certainty: "confirmed" as const,
  };
  return {
    people: ["eva", "rosa"].map((id) => ({
      id,
      name: id,
      aliases: [],
      candidateIds: [],
    })),
    relationships: [relation],
    conversations: [
      {
        id: "a",
        createdAt: "",
        status: "ready",
        summary: "",
        error: null,
        duration: 12,
        bookmarks: [],
        title: "Audio",
        media,
        speakers: [{ label: "voz", personId: "eva", revision: 1 }],
        segments: [{ id: "s", speaker: "voz", text, start: 5, end: 12 }],
        claims: [{ ...claim, conversationId: "a", segmentId: "s" }],
        events: [{ ...event, conversationId: "a" }],
      },
    ],
    documents: [
      {
        id: "d",
        createdAt: "",
        status: "ready",
        summary: "",
        error: null,
        title: "Foto",
        kind: "foto",
        fileName: "foto.jpg",
        mimeType: "image/jpeg",
        text,
        media: { ...media },
        personIds: ["eva"],
        claims: [claim],
        events: [],
        relationships: [{ ...relation, sourceDocumentId: "d" }],
      },
    ],
  };
}
test("la voz exige permiso, audio y asignación del fragmento, incluso si hay un hablante general", () => {
  const data = fixture(),
    audio = data.conversations[0];
  assert.equal(profileMedia(data, "eva").voice?.segment.start, 5);
  audio.segments[0].voiceOverride = {
    inherit: false,
    personId: "rosa",
    revision: 1,
  };
  assert.equal(profileMedia(data, "eva").voice, undefined);
  assert.equal(profileMedia(data, "rosa").voice, undefined);
  delete audio.segments[0].voiceOverride;
  audio.audioAvailable = false;
  assert.equal(profileMedia(data, "eva").voice, undefined);
  audio.audioAvailable = true;
  audio.media!.policy = "archive";
  assert.equal(profileMedia(data, "eva").voice, undefined);
});
test("la cabecera omite fotos de grupo, material excluido e imágenes de otros documentos", () => {
  const data = fixture(),
    doc = data.documents![0];
  assert.equal(profileMedia(data, "eva").picture?.id, "d");
  doc.media!.subjects = ["eva", "rosa"];
  assert.equal(profileMedia(data, "eva").picture, undefined);
  doc.media!.subjects = ["eva"];
  doc.kind = "Documento familiar";
  assert.equal(profileMedia(data, "eva").picture, undefined);
  doc.kind = "foto";
  doc.media!.policy = "exclude";
  assert.equal(profileMedia(data, "eva").picture, undefined);
});
test("la ficha distingue fecha manual, fecha citada, discrepancias y hechos de varias personas", () => {
  const data = fixture();
  const list = timeline(data, "eva");
  assert.equal(profileDates(list)[0].entry?.citations[0].segment, "s");
  assert.equal(profileDates(list, "1953-02-01")[0].conflict, true);
  assert.equal(profileDates([], "1952-01-01")[0].entry, undefined);
  data.conversations[0].events[0].personIds.push("rosa");
  assert.deepEqual(profileDates(timeline(data, "eva")), []);
  data.conversations[0].events[0].personIds = ["eva"];
  data.conversations[0].events[0].type = "death";
  assert.equal(
    profileDates(timeline(data, "eva"))[0].label,
    "Fallecimiento · 1952",
  );
  data.conversations[0].media!.policy = "exclude";
  assert.deepEqual(
    timeline(data, "eva").map((entry) => entry.source),
    ["d"],
  );
  data.documents![0].media!.policy = "exclude";
  assert.deepEqual(timeline(data, "eva"), []);
});
test("cada parentesco enlaza solo a citas localizables de su fuente, aunque coincidan los ID de las citas", () => {
  const data = fixture();
  const key = relationshipIdentityKey(data.relationships![0]);
  const sources = () => relationshipCitations(data, undefined, "eva").get(key);
  assert.deepEqual(
    sources()?.map((c) => [c.id, c.segment]),
    [
      ["a", "s"],
      ["d", undefined],
    ],
  );
  data.relationships![0].sourceDocumentId = "d";
  assert.deepEqual(
    sources()?.map((c) => c.id),
    ["d"],
  );
  data.documents![0].text = "";
  assert.equal(sources(), undefined);
  data.documents![0].text = data.documents![0].claims[0].quote;
  data.documents![0].media!.policy = "exclude";
  assert.equal(sources(), undefined);
});

test("mapa · solo piezas incluidas, personas vinculadas y acontecimientos con cita", () => {
  const data = fixture();
  const audio = data.conversations[0];
  audio.events.push(
    { ...audio.events[0], id: "r", type: "residencia", year: 1970 },
    { ...audio.events[0], id: "x", type: "migración", year: 1980 },
    { ...audio.events[0], id: "sin", claimIds: [] },
  );
  const rows = mapItems(data, "eva");
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["birth", "home", "move", "story", "photo"],
  );
  assert.equal(rows[0].segment, "s");
  assert.equal(new Set(rows.map((r) => r.key)).size, 5);
  assert.deepEqual(mapItems(data, "rosa"), []);
  assert.deepEqual(mapItems(data, "otra"), []);
  audio.media!.policy = "archive";
  assert.deepEqual(
    mapItems(data).map((r) => r.kind),
    ["photo"],
  );
  data.documents![0].media!.policy = "exclude";
  assert.deepEqual(mapItems(data), []);
});
test("mapa · una localidad ambigua o una dirección no crean marcas por sí solas", () => {
  const [event] = mapItems(fixture());
  event.hint = "Jaén";
  const options = findCities(" jaen ");
  assert.ok(options.some((c) => c.label.includes("España")));
  assert.ok(options.some((c) => c.label.includes("Perú")));
  assert.equal(locate(event), undefined);
  assert.deepEqual(findCities("Calle Privada 42"), []);
  assert.throws(() =>
    parseMap(JSON.stringify({ a: { city: 1, street: "Calle Privada 42" } })),
  );
  const city = options[0].id,
    origin = findCities("Madrid")[0].id;
  assert.equal(locate(event, { city: -1 }), undefined);
  assert.equal(locate(event, { city, origin }), undefined);
  const trip = { ...event, kind: "move" as const };
  assert.equal(locate(trip, { city, origin: city }), undefined);
  assert.equal(locate(trip, { city, origin })?.origin?.id, origin);
  assert.equal(locate(trip, { city, origin })?.city.id, city);
});
