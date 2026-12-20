import { journal } from "./corrections.ts";
import type { Express } from "express";
import { z } from "zod";
import type { Sql } from "./db.ts";
import { FamilyConflict, lockFamily, visibleTreePeople } from "./store.ts";
import { proposeSummary } from "./branch-evidence.ts";

const uuid = z.uuid();
export const participants = z
  .array(uuid)
  .max(200)
  .transform((ids) => [...new Set(ids)]);
export async function addParticipants(
  tx: Sql,
  family: string,
  id: string,
  ids: string[],
) {
  if (!ids.length) return;
  const people = await visibleTreePeople(tx, family);
  for (const personId of ids) {
    if (!people.some((p) => p.id === personId))
      throw new FamilyConflict(
        "Participante no disponible. Revisa las fichas.",
      );
    await tx.all(
      "INSERT INTO conversation_participants(conversation_id,person_id) VALUES(?,?) ON CONFLICT DO NOTHING",
      [id, personId],
    );
  }
}

export function conversationReview(app: Express, db: Sql) {
  app.put("/conversations/:id/review", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const input = z
      .discriminatedUnion("kind", [
        z.object({
          kind: z.literal("participant"),
          personId: uuid,
          selected: z.boolean(),
        }),
        z.object({
          kind: z.literal("voice"),
          segmentId: uuid,
          personId: uuid.nullable(),
          inherit: z.boolean(),
          revision: z.number().int().nonnegative(),
        }),
        z.object({
          kind: z.literal("summary"),
          revision: z.number().int().nonnegative(),
          previous: z.string(),
          proposed: z.string(),
          segmentId: uuid,
          quote: z.string(),
        }),
      ])
      .parse(req.body);
    const found = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      const [c] = await tx.all(
        "SELECT summary,status FROM conversations WHERE id=? AND family_id=?" +
          (process.env.DATABASE_URL ? " FOR UPDATE" : ""),
        [id, family],
      );
      if (!c) return false;
      if (input.kind === "participant") {
        if (input.selected)
          await addParticipants(tx, family, id, [input.personId]);
        else
          await tx.all(
            "DELETE FROM conversation_participants WHERE conversation_id=? AND person_id=?",
            [id, input.personId],
          );
        return true;
      }
      if (c.status !== "ready")
        throw new FamilyConflict("Espera al procesamiento del recuerdo.");
      if (input.kind === "voice") {
        if (
          !(
            await tx.all(
              "SELECT id FROM segments WHERE id=? AND conversation_id=?",
              [input.segmentId, id],
            )
          ).length
        )
          return false;
        if (
          input.personId &&
          (input.inherit ||
            !(await visibleTreePeople(tx, family)).some(
              (p) => p.id === input.personId,
            ))
        )
          return false;
        const params = [
          input.personId,
          Number(input.inherit),
          res.locals.userId,
          input.segmentId,
        ];
        const result =
          input.revision === 0
            ? await tx.all(
                "INSERT INTO segment_speakers(person_id,inherit,changed_by,segment_id,revision) VALUES(?,?,?,?,1) ON CONFLICT DO NOTHING RETURNING revision",
                params,
              )
            : await tx.all(
                "UPDATE segment_speakers SET person_id=?,inherit=?,changed_by=?,revision=revision+1 WHERE segment_id=? AND revision=? RETURNING revision",
                [...params, input.revision],
              );
        if (!result.length)
          throw new FamilyConflict(
            "El fragmento ha cambiado. Revisa su voz de nuevo.",
          );
        return true;
      }
      return journal(tx,family,res.locals.userId,"summary","Corrección de rama aceptada con cita",async()=>{
      const [last] = await tx.all(
        "SELECT COALESCE(MAX(revision),0) AS rev FROM summary_revisions WHERE conversation_id=?",
        [id],
      );
      const rows = await tx.all(
        "SELECT s.*,o.text AS original FROM segments s JOIN source_segments o ON o.id=s.id WHERE s.conversation_id=? ORDER BY s.start_time" +
          (process.env.DATABASE_URL ? " FOR UPDATE OF s" : ""),
        [id],
      );
      const proposal = proposeSummary(
        c.summary,
        rows.map((s) => ({
          id: s.id,
          text: s.text,
          originalText: s.original === s.text ? undefined : s.original,
          start: s.start_time,
          end: s.end_time,
          speaker: s.speaker,
        })),
      );
      if (
        !proposal ||
        input.revision !== last.rev ||
        input.previous !== c.summary ||
        input.proposed !== proposal.summary ||
        input.segmentId !== proposal.segmentId ||
        input.quote !== proposal.quote
      )
        throw new FamilyConflict(
          "La propuesta o sus fuentes han cambiado. Vuelve a revisarlas.",
        );
      await tx.all(
        "INSERT INTO summary_revisions(conversation_id,revision,previous_summary,accepted_summary,evidence,changed_by,created_at) VALUES(?,?,?,?,?,?,?)",
        [
          id,
          last.rev + 1,
          c.summary,
          proposal.summary,
          JSON.stringify({
            segmentId: proposal.segmentId,
            quote: proposal.quote,
          }),
          res.locals.userId,
          new Date().toISOString(),
        ],
      );
      await tx.all(
        "UPDATE conversations SET summary=? WHERE id=? AND family_id=?",
        [proposal.summary, id, family],
      );
      return true;
      });
    });
    if (!found) return res.sendStatus(404);
    res.json({ ok: true });
  });
}
