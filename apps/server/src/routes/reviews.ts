import { certaintySchema, familyLinkError } from "@raices/shared";
import type { Express, RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import { reviewClaim, transcribe } from "../ai.ts";
import { correctionRoutes, journal } from "../corrections.ts";
import type { Sql } from "../db.ts";
import { recordedRelations } from "../store.ts";

const uuid = z.uuid();

export function reviewRoutes(
  app: Express,
  db: Sql,
  resumeQuota: RequestHandler,
) {
  correctionRoutes(app, db);
  // Older clients cannot preview the scope and would edit the whole library.
  app.post("/conversations/:id/correct", (_req, res) => {
    res.status(409).json({
      error:
        "Actualiza la aplicación para revisar el alcance antes de corregir.",
    });
  });
  app.post(
    "/review/transcribe",
    multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }).single("audio"),
    resumeQuota,
    async (req, res) => {
      if (!req.file)
        return res.status(400).json({ error: "Falta la grabación" });
      if (
        ![
          "audio/webm",
          "audio/mp4",
          "audio/m4a",
          "audio/x-m4a",
          "audio/ogg",
        ].includes(req.file.mimetype)
      )
        return res
          .status(400)
          .json({ error: "Formato de audio no compatible" });
      const segments = await transcribe(req.file.buffer, req.file.mimetype);
      res.json({ text: segments.map((segment) => segment.text).join(" ") });
    },
  );
  app.post("/claims/:id/review", async (req, res) => {
    const input = z
      .object({
        answer: z.string().trim().min(1).max(2000),
        history: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              text: z.string().max(2000),
            }),
          )
          .max(12),
      })
      .parse(req.body);
    const [claim] = await db.all(
      "SELECT cl.* FROM claims cl JOIN conversations c ON c.id=cl.conversation_id WHERE cl.id=? AND c.family_id=?",
      [uuid.parse(req.params.id), res.locals.familyId],
    );
    if (!claim) return res.sendStatus(404);
    const relations = await db.all(
      "SELECT id,type FROM audio_relationship_assertions WHERE family_id=? AND claim_id=?",
      [res.locals.familyId, claim.id],
    );
    const relation = relations.length === 1 ? relations[0] : null;
    const result = await reviewClaim({
      statement: claim.statement,
      quote: claim.quote,
      relationshipType: relation?.type || null,
      ...input,
    });
    res.json({
      ...result,
      relationshipId: relation?.id || null,
      originalStatement: claim.statement,
    });
  });
  app.post("/claims/:id/review/apply", async (req, res) => {
    const input = z
      .object({
        originalStatement: z.string().min(1).max(2000),
        statement: z.string().trim().min(1).max(2000),
        relationshipId: z.string().uuid().nullable(),
        relationshipType: z.string().trim().min(1).max(100).nullable(),
        originalQuote: z.string().optional(),
        reviewedRelationship: z
          .object({
            fromId: uuid,
            toId: uuid,
            type: z.string(),
          })
          .optional(),
      })
      .parse(req.body);
    const claimId = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const result = await db.transaction(async (tx) =>
      journal(
        tx,
        res.locals.familyId,
        res.locals.userId,
        "review",
        "Revisión de la afirmación y sus vínculos",
        async () => {
          const [claim] = await tx.all(
            "SELECT cl.* FROM claims cl JOIN conversations c ON c.id=cl.conversation_id WHERE cl.id=? AND c.family_id=?",
            [claimId, family],
          );
          if (!claim) return "missing";
          if (
            claim.statement !== input.originalStatement ||
            (input.originalQuote !== undefined &&
              claim.quote !== input.originalQuote) ||
            claim.certainty === "confirmed"
          )
            return "changed";
          if (input.relationshipType) {
            const reviewed = input.reviewedRelationship;
            if (!reviewed || !input.relationshipId)
              return {
                reason: "Revisa el cambio de parentesco antes de guardar.",
              };
            const relations = await tx.all(
              "SELECT id,anchor_id,person_a,person_b,type FROM audio_relationship_assertions WHERE id=? AND claim_id=? AND family_id=?",
              [input.relationshipId, claimId, family],
            );
            if (
              relations.length !== 1 ||
              relations[0].person_a !== reviewed.fromId ||
              relations[0].person_b !== reviewed.toId ||
              relations[0].type !== reviewed.type
            )
              return "changed";
            const known = (await recordedRelations(tx, family)).filter(
              (r) => r.id !== input.relationshipId,
            );
            const reason = familyLinkError(known, {
              fromId: relations[0].person_a,
              toId: relations[0].person_b,
              type: input.relationshipType,
            });
            if (reason) return { reason };
            const table =
              relations[0].id === relations[0].anchor_id
                ? "relationships"
                : "audio_relationship_citations";
            await tx.all(
              `UPDATE ${table} SET type=? WHERE id=? AND claim_id=?`,
              [input.relationshipType, input.relationshipId, claimId],
            );
          }
          await tx.all(
            "UPDATE claims SET statement=?,certainty='confirmed' WHERE id=?",
            [input.statement, claimId],
          );
          return "ok";
        },
      ),
    );
    if (typeof result === "object")
      return res.status(409).json({ error: result.reason });
    if (result === "missing") return res.sendStatus(404);
    if (result === "changed")
      return res
        .status(409)
        .json({ error: "El dato cambió. Actualízalo antes de continuar." });
    res.json({ ok: true });
  });
  app.patch("/claims/:id", async (req, res) => {
    const input = z
      .object({
        certainty: certaintySchema.optional(),
        originalCertainty: certaintySchema.optional(),
        statement: z.string().trim().min(1).max(2000).optional(),
        quote: z.string().trim().min(1).max(2000).optional(),
        originalQuote: z.string().min(1).max(2000).optional(),
        originalStatement: z.string().min(1).max(2000).optional(),
        replaceThroughout: z
          .object({
            from: z.string().min(1).max(200),
            to: z.string().min(1).max(200),
          })
          .optional(),
      })
      .refine(
        (value) =>
          value.certainty !== undefined ||
          value.statement !== undefined ||
          value.quote !== undefined,
      )
      .parse(req.body);
    const result = await db.transaction(async (tx) =>
      journal(
        tx,
        res.locals.familyId,
        res.locals.userId,
        "claim",
        "Edición o confirmación de una afirmación",
        async () => {
          const [claim] = await tx.all(
            "SELECT cl.* FROM claims cl JOIN conversations c ON c.id=cl.conversation_id WHERE cl.id=? AND c.family_id=?",
            [req.params.id, res.locals.familyId],
          );
          if (!claim) return "missing";
          if (
            (input.originalCertainty !== undefined &&
              claim.certainty !== input.originalCertainty) ||
            (input.originalQuote !== undefined &&
              claim.quote !== input.originalQuote) ||
            (input.originalStatement !== undefined &&
              claim.statement !== input.originalStatement)
          )
            return "changed";
          if (input.replaceThroughout) return "previewRequired";
          const quoteChanged =
            input.quote !== undefined && input.quote !== claim.quote;
          const statementChanged =
            input.statement !== undefined &&
            input.statement !== claim.statement;
          if (quoteChanged) {
            const [segment] = await tx.all(
              "SELECT text FROM segments WHERE id=? AND conversation_id=?",
              [claim.segment_id, claim.conversation_id],
            );
            if (!segment) return "missing";
            const start = segment.text.indexOf(claim.quote);
            if (
              start < 0 ||
              segment.text.indexOf(claim.quote, start + 1) !== -1
            )
              return "ambiguous";
            const updatedText =
              segment.text.slice(0, start) +
              input.quote +
              segment.text.slice(start + claim.quote.length);
            const related = await tx.all(
              "SELECT id,quote FROM claims WHERE segment_id=? AND id<>?",
              [claim.segment_id, claim.id],
            );
            // Keep every other quotation grounded in its segment; identical citations
            // refer to the same passage and are updated together.
            if (
              related.some(
                (other) =>
                  other.quote !== claim.quote &&
                  !updatedText.includes(other.quote),
              )
            )
              return "overlap";
            await tx.all("UPDATE segments SET text=? WHERE id=?", [
              updatedText,
              claim.segment_id,
            ]);
            await tx.all(
              "UPDATE claims SET quote=?,certainty='pending' WHERE segment_id=? AND quote=?",
              [input.quote, claim.segment_id, claim.quote],
            );
          }
          await tx.all(
            "UPDATE claims SET certainty=?,statement=?,quote=? WHERE id=?",
            [
              input.certainty ??
                (quoteChanged || statementChanged
                  ? "pending"
                  : claim.certainty),
              input.statement ?? claim.statement,
              input.quote ?? claim.quote,
              claim.id,
            ],
          );
          return "ok";
        },
      ),
    );
    if (result === "missing") return res.sendStatus(404);
    if (result === "changed")
      return res.status(409).json({
        error: "El texto ha cambiado. Actualiza la página antes de guardarlo.",
      });
    if (result === "previewRequired")
      return res.status(409).json({
        error:
          "Actualiza la aplicación para revisar el alcance antes de corregir.",
      });
    if (result === "ambiguous")
      return res.status(409).json({
        error:
          "No se puede identificar la cita de forma única en la transcripción.",
      });
    if (result === "overlap")
      return res.status(409).json({
        error:
          "Esta cita se solapa con otra cita. Corrige primero la transcripción desde el recuerdo.",
      });
    res.json({ ok: true });
  });
}
