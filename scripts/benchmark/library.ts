import { mkdirSync, writeFileSync, truncateSync } from "node:fs";
import { join } from "node:path";
import type { Sql } from "../../apps/server/src/db.ts";

export const profiles = { small: 10, medium: 100, large: 500 } as const;
export type Profile = keyof typeof profiles;

const id = (kind: number, index: number) =>
  `0000000${kind}-0000-4000-8000-${String(index).padStart(12, "0")}`;
const date = (index: number) =>
  new Date(Date.UTC(2020, 0, index + 1)).toISOString();

// Sparse, valid PCM files. Unwritten samples are zero (silence).
function silence(path: string, seconds: number) {
  const size = seconds * 16000;
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(size + 36, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(8000, 24);
  header.writeUInt32LE(16000, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(size, 40);
  writeFileSync(path, header, { flag: "wx" });
  truncateSync(path, size + 44);
  return size + 44;
}

export async function seedLibrary(db: Sql, dir: string, profile: Profile) {
  const count = profiles[profile];
  const family = id(0, 1),
    user = id(0, 2);
  const volume = {
    memories: count,
    people: 2 * count,
    links: 2 * count - 1,
    events: count,
    longAudio: 0,
    seconds: 0,
    audioBytes: 0,
    segments: 0,
    documents: 0,
    documentBytes: 0,
    corrections: 0,
    excluded: 0,
  };
  for (const folder of ["audio", "documents"])
    mkdirSync(join(dir, folder, family), { recursive: true });
  await db.transaction(async (tx) => {
    await tx.all(
      "INSERT INTO families(id,name,created_at) VALUES(?,'Prueba',?)",
      [family, date(0)],
    );
    await tx.all(
      "INSERT INTO app_users(id,username,username_key,password_hash,created_at) VALUES(?,'prueba','prueba','disabled',?)",
      [user, date(0)],
    );
    await tx.all(
      "INSERT INTO app_family_members(family_id,user_id) VALUES(?,?)",
      [family, user],
    );
    for (let i = 0; i < volume.people; i++) {
      const person = id(1, i);
      await tx.all(
        "INSERT INTO people(id,family_id,name,aliases) VALUES(?,?,?,?)",
        [
          person,
          family,
          i === 0 ? "José Prueba" : "Persona " + String(i).padStart(4, "0"),
          JSON.stringify(["Alias " + i]),
        ],
      );
      if (i)
        await tx.all(
          "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,'progenitor')",
          [id(2, i), family, id(1, Math.floor((i - 1) / 2)), person],
        );
    }
    await tx.all(
      "INSERT INTO family_reference_people(family_id,user_id,person_id) VALUES(?,?,?)",
      [family, user, id(1, 0)],
    );
    for (let i = 0; i < count; i++) {
      const memory = id(3, i),
        person = id(1, i * 2),
        claim = id(5, i),
        event = id(6, i);
      const duration = i % 50 === 0 ? 1800 : 60;
      const corrected = i % 5 === 0,
        excluded = i % 10 === 9;
      const path = family + "/" + memory;
      volume.seconds += duration;
      if (duration === 1800) volume.longAudio++;
      volume.audioBytes += silence(join(dir, "audio", path), duration);
      await tx.all(
        "INSERT INTO conversations(id,family_id,title,created_at,duration,status,summary,audio_path,mime_type,bookmarks) VALUES(?,?,?,?,?,'ready',?,?,'audio/wav','[15]')",
        [
          memory,
          family,
          "Recuerdo " + i,
          date(i),
          duration,
          corrected ? "Resumen revisado" : "Resumen inicial",
          path,
        ],
      );
      await tx.all(
        "INSERT INTO conversation_participants(conversation_id,person_id) VALUES(?,?)",
        [memory, id(1, i * 2 + 1)],
      );
      await tx.all(
        "INSERT INTO media_permissions(id,conversation_id,manager,policy) VALUES(?,?,?,?)",
        ["audio:" + memory, memory, user, excluded ? "exclude" : "archive"],
      );
      if (excluded) volume.excluded++;
      const first = id(4, i * 1000);
      for (let start = 0; start < duration; start += 10) {
        const text =
          start === 0
            ? "Llegamos al pueblo."
            : `Tramo ${start} del viaje ${i}. Caminamos junto al río hasta la plaza.`;
        await tx.all(
          "INSERT INTO segments(id,conversation_id,start_time,end_time,text,speaker) VALUES(?,?,?,?,?,'Voz 1')",
          [id(4, i * 1000 + start / 10), memory, start, start + 10, text],
        );
        volume.segments++;
      }
      await tx.all(
        "INSERT INTO claims(id,conversation_id,person_id,segment_id,quote,statement,certainty) VALUES(?,?,?,?,'Llegamos al pueblo.','Llegada al pueblo','confirmed')",
        [claim, memory, person, first],
      );
      if (corrected) {
        // Go through the normal capture triggers before editing the current version.
        await tx.all(
          "UPDATE segments SET text='Llegamos al pueblo en ferrocarril.' WHERE id=?",
          [first],
        );
        await tx.all(
          "UPDATE claims SET quote='Llegamos al pueblo en ferrocarril.', statement='Llegada en tren' WHERE id=?",
          [claim],
        );
        await tx.all(
          "INSERT INTO summary_revisions(conversation_id,revision,previous_summary,accepted_summary,evidence,changed_by,created_at) VALUES(?,1,'Resumen inicial','Resumen revisado','[]',?,?)",
          [memory, user, date(i)],
        );
        volume.corrections++;
      }
      await tx.all(
        "INSERT INTO events(id,conversation_id,description,type,year,place,certainty) VALUES(?,?,'Llegada','other',?,'Pueblo','confirmed')",
        [event, memory, 1930 + (i % 80)],
      );
      await tx.all("INSERT INTO event_people(event_id,person_id) VALUES(?,?)", [
        event,
        person,
      ]);
      await tx.all("INSERT INTO event_claims(event_id,claim_id) VALUES(?,?)", [
        event,
        claim,
      ]);
      if (i % 5 !== 0) continue;
      const doc = id(7, i),
        file = family + "/" + doc,
        original = "Carta de prueba " + i + ".";
      writeFileSync(join(dir, "documents", file), original, { flag: "wx" });
      volume.documentBytes += Buffer.byteLength(original);
      volume.documents++;
      await tx.all(
        "INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status,extracted_text) VALUES(?,?,?,'other','carta.txt','text/plain',?,?,'ready',?)",
        [doc, family, "Carta " + i, file, date(i), original],
      );
      await tx.all("UPDATE documents SET extracted_text=? WHERE id=?", [
        original + " Revisada.",
        doc,
      ]);
      await tx.all(
        "INSERT INTO document_people(document_id,person_id) VALUES(?,?)",
        [doc, person],
      );
      await tx.all(
        "INSERT INTO document_claims(id,document_id,person_id,quote,statement,certainty) VALUES(?,?,?,?,?,'confirmed')",
        [id(8, i), doc, person, original, original],
      );
    }
  });
  return { user, volume };
}
