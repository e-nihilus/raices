import { saveAliasInfo } from "../alias-info.ts";
import {
  familyLinkError,
  genderOptions,
  normalizeName,
  validBirthday,
} from "@raices/shared";
import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { searchSources } from "../ai.ts";
import { journal } from "../corrections.ts";
import type { Sql } from "../db.ts";
import { researchResults, researchRoutes } from "../research.ts";
import {
  FamilyConflict,
  json,
  library,
  lockFamily,
  mergePeople,
  recordedRelations,
  visibleTreePeople,
} from "../store.ts";

const uuid = z.uuid();

export function peopleRoutes(app: Express, db: Sql) {
  app.post("/people", async (req, res) => {
    const input = z
      .object({
        name: z.string().trim().min(1).max(180),
        aliases: z.array(z.string().trim().min(1).max(100)).max(10).default([]),
        allowDuplicate: z.boolean().default(false),
      })
      .parse(req.body);

    const id = randomUUID();
    const created = await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      if ((await visibleTreePeople(tx, res.locals.familyId)).length)
        return false;
      await tx.all(
        "INSERT INTO people(id,family_id,name,aliases,candidate_ids) VALUES(?,?,?,?,?)",
        [id, res.locals.familyId, input.name, json(input.aliases), "[]"],
      );
      await saveAliasInfo(tx, id, input.aliases, "manual");
      await tx.all(
        "INSERT INTO family_reference_people(family_id,user_id,person_id) VALUES(?,?,?) ON CONFLICT(family_id,user_id) DO UPDATE SET person_id=excluded.person_id",
        [res.locals.familyId, res.locals.userId, id],
      );
      return true;
    });
    if (!created)
      return res
        .status(409)
        .json({ error: "Añade familiares desde una ficha existente." });
    res.status(201).json({ id });
  });
  app.patch("/people/:id/aliases", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const value = z
      .string()
      .trim()
      .min(1)
      .max(100)
      .transform((s) => s.replace(/\s+/g, " "));
    const index = z.number().int().nonnegative();
    const input = z
      .object({
        previous: z.array(z.string()),
        name: z.string(),
        change: z.discriminatedUnion("action", [
          z.object({ action: z.literal("add"), value }),
          z.object({ action: z.literal("edit"), index, value }),
          z.object({ action: z.literal("remove"), index }),
          z.object({ action: z.literal("confirm"), index }),
        ]),
      })
      .parse(req.body);
    const found = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      const person = (await visibleTreePeople(tx, family)).find(
        (p) => p.id === id,
      );
      if (!person) return false;
      const change = input.change;
      const aliases = [...person.aliases];
      if (
        person.name !== input.name ||
        json(aliases) !== json(input.previous) ||
        ("index" in change && change.index >= aliases.length)
      )
        throw new FamilyConflict(
          "La ficha ha cambiado. Actualízala antes de editar los alias.",
        );
      if ("value" in change) {
        const norm = normalizeName(change.value);
        if (
          norm === normalizeName(person.name) ||
          aliases.some(
            (a, i) =>
              (change.action === "add" || i !== change.index) &&
              normalizeName(a) === norm,
          )
        )
          throw new FamilyConflict("Ese nombre o alias ya está en esta ficha.");
        if (change.action === "add") {
          if (aliases.length >= 10)
            throw new FamilyConflict(
              "Puedes añadir hasta diez alias por ficha.",
            );
          aliases.push(change.value);
        } else aliases[change.index] = change.value;
      } else if (change.action === "remove") aliases.splice(change.index, 1);
      if (change.action !== "confirm")
        await tx.all("UPDATE people SET aliases=? WHERE id=? AND family_id=?", [
          json(aliases),
          id,
          family,
        ]);
      await saveAliasInfo(
        tx,
        id,
        aliases,
        "manual",
        person.aliases,
        change.action === "confirm" ? aliases[change.index] : undefined,
      );
      return true;
    });
    if (!found)
      return res
        .status(404)
        .json({ error: "Ficha no disponible en tu árbol." });
    res.json({ ok: true });
  });
  app.put("/people/:id/gender", async (req, res) => {
    const personId = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const choice = z.enum(genderOptions).nullable();
    const { gender, previous } = z
      .object({ gender: choice, previous: choice })
      .parse(req.body);
    const found = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      if (!(await visibleTreePeople(tx, family)).some((p) => p.id === personId))
        return false;
      const [row] = await tx.all(
        "SELECT gender FROM person_genders WHERE person_id=?",
        [personId],
      );
      const current = row?.gender ?? null;
      if (current === gender) return true;
      if (current !== previous)
        throw new FamilyConflict(
          "El género cambió en otra sesión. Actualiza la ficha antes de editarlo.",
        );
      if (gender === null)
        await tx.all("DELETE FROM person_genders WHERE person_id=?", [
          personId,
        ]);
      else
        await tx.all(
          "INSERT INTO person_genders(person_id,gender) VALUES(?,?) ON CONFLICT(person_id) DO UPDATE SET gender=excluded.gender",
          [personId, gender],
        );
      return true;
    });
    if (!found)
      return res
        .status(404)
        .json({ error: "No se encontró la ficha en tu árbol." });
    res.json({ gender });
  });
  app.put("/people/:id/birthday", async (req, res) => {
    const personId = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const { date, previous } = z
      .object({
        date: z.string().nullable(),
        previous: z.string().nullable(),
      })
      .parse(req.body);
    if (date !== null && !validBirthday(date))
      return res.status(400).json({
        error: "Indica una fecha de nacimiento válida que no sea futura.",
      });
    const found = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      if (!(await visibleTreePeople(tx, family)).some((p) => p.id === personId))
        return false;
      const [row] = await tx.all(
        "SELECT CAST(birth_date AS TEXT) AS date FROM person_birthdays WHERE person_id=?",
        [personId],
      );
      const current = row?.date ?? null;
      if (current === date) return true;
      if (current !== previous)
        throw new FamilyConflict(
          "La fecha cambió en otra sesión. Actualiza la ficha antes de editarla.",
        );
      if (date === null)
        await tx.all("DELETE FROM person_birthdays WHERE person_id=?", [
          personId,
        ]);
      else
        await tx.all(
          "INSERT INTO person_birthdays(person_id,birth_date) VALUES(?,?) ON CONFLICT(person_id) DO UPDATE SET birth_date=excluded.birth_date",
          [personId, date],
        );
      return true;
    });
    if (!found)
      return res
        .status(404)
        .json({ error: "No se encontró la ficha en tu árbol." });
    res.json({ date });
  });
  app.patch("/people/:id/name", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const input = z
      .object({
        originalName: z.string().trim().min(1).max(180),
        name: z.string().trim().min(1).max(180),
      })
      .parse(req.body);
    const result = await db.transaction(async (tx) =>
      journal(
        tx,
        res.locals.familyId,
        res.locals.userId,
        "rename",
        "Cambio del nombre de la ficha",
        async () => {
          const [person] = await tx.all(
            "SELECT * FROM people WHERE id=? AND family_id=?",
            [id, res.locals.familyId],
          );
          if (!person) return "missing";
          if (person.name !== input.originalName) return "changed";
          const others = await tx.all(
            "SELECT name FROM people WHERE family_id=? AND id<>?",
            [res.locals.familyId, id],
          );
          if (
            others.some(
              (other) =>
                normalizeName(other.name) === normalizeName(input.name),
            )
          )
            return "duplicate";
          const aliases = [
            ...new Set([...JSON.parse(person.aliases), person.name]),
          ];
          await tx.all(
            "UPDATE people SET name=?,aliases=? WHERE id=? AND family_id=?",
            [input.name, json(aliases), id, res.locals.familyId],
          );
          await saveAliasInfo(
            tx,
            id,
            aliases,
            "rename",
            JSON.parse(person.aliases),
          );
          return "ok";
        },
      ),
    );
    if (result === "missing") return res.sendStatus(404);
    if (result === "changed")
      return res.status(409).json({
        error: "El nombre ha cambiado. Actualiza la ficha antes de confirmar.",
      });
    if (result === "duplicate")
      return res.status(409).json({
        error:
          "Ya existe una persona con ese nombre. Revisa si corresponde a la misma ficha.",
      });
    res.json({ ok: true });
  });
}

export function personSourceRoutes(app: Express, db: Sql) {
  app.get("/people/:id/sources", async (req, res) => {
    const id = uuid.parse(req.params.id);
    const family = res.locals.familyId;
    const [person] = await db.all(
      "SELECT id FROM people WHERE id=? AND family_id=?",
      [id, family],
    );
    if (!person) return res.sendStatus(404);
    const rows = await db.all(
      "SELECT id,query,result,created_at FROM person_source_searches WHERE person_id=? AND family_id=? ORDER BY created_at DESC LIMIT 20",
      [id, family],
    );
    res.json(await researchResults(db, family, id, rows));
  });
  researchRoutes(app, db);
  app.post(
    "/people/:id/sources",
    rateLimit({
      windowMs: 60 * 60_000,
      limit: 10,
      keyGenerator: (_req, res) => res.locals.familyId,
      message: {
        error:
          "Has alcanzado el límite de búsquedas por hora. Vuelve a intentarlo más tarde.",
      },
    }),
    async (req, res) => {
      const id = uuid.parse(req.params.id);
      const family = res.locals.familyId;
      const { query } = z
        .object({ query: z.string().trim().min(5).max(500) })
        .parse(req.body);
      const [person] = await db.all(
        "SELECT id FROM people WHERE id=? AND family_id=?",
        [id, family],
      );
      if (!person) return res.sendStatus(404);
      if (!process.env.OPENAI_API_KEY)
        return res
          .status(503)
          .json({ error: "La búsqueda de fuentes no está configurada" });
      const result = await searchSources(query);
      const search = {
        id: randomUUID(),
        query,
        createdAt: new Date().toISOString(),
        ...result,
      };
      await db.all(
        "INSERT INTO person_source_searches(id,family_id,person_id,query,result,created_at) VALUES(?,?,?,?,?,?)",
        [
          search.id,
          family,
          id,
          query,
          JSON.stringify(result),
          search.createdAt,
        ],
      );
      res.status(201).json(search);
    },
  );
}

export function personResolutionRoutes(app: Express, db: Sql) {
  app.post("/people/:id/merge", async (req, res) => {
    await mergePeople(
      db,
      res.locals.familyId,
      uuid.parse(req.params.id),
      uuid.parse(req.body.targetId),
    );
    res.json({ ok: true });
  });
  app.post(
    "/conversations/:id/pending-people/:personId/resolve",
    async (req, res) => {
      const conversationId = uuid.parse(req.params.id);
      const personId = uuid.parse(req.params.personId);
      const input = z
        .discriminatedUnion("action", [
          z.object({ action: z.literal("existing"), targetId: z.uuid() }),
          z.object({ action: z.literal("new") }),
        ])
        .parse(req.body);
      const [pending] = await db.all(
        "SELECT p.id FROM conversation_pending_people cpp JOIN people p ON p.id=cpp.person_id JOIN conversations c ON c.id=cpp.conversation_id WHERE cpp.person_id=? AND cpp.conversation_id=? AND c.family_id=? AND p.family_id=?",
        [personId, conversationId, res.locals.familyId, res.locals.familyId],
      );
      if (!pending) return res.sendStatus(404);
      if (input.action === "new") {
        await db.transaction(async (tx) => {
          await lockFamily(tx, res.locals.familyId);
          const known = await recordedRelations(tx, res.locals.familyId);
          for (const link of await recordedRelations(
            tx,
            res.locals.familyId,
            true,
          )) {
            if (link.fromId !== personId && link.toId !== personId) continue;
            const reason = familyLinkError(known, link);
            if (reason) throw new FamilyConflict(reason);
            known.push(link);
          }
          await tx.all(
            "UPDATE people SET candidate_ids='[]' WHERE id=? AND family_id=?",
            [personId, res.locals.familyId],
          );
          await tx.all(
            "DELETE FROM conversation_pending_people WHERE person_id=? AND conversation_id=?",
            [personId, conversationId],
          );
        });
      } else {
        const target = (await library(db, res.locals.familyId)).people.find(
          (person) => person.id === input.targetId,
        );
        if (!target || target.id === personId) return res.sendStatus(404);
        try {
          await mergePeople(db, res.locals.familyId, personId, input.targetId);
        } catch (error) {
          if (error instanceof FamilyConflict)
            return res.status(409).json({ error: error.message });
          throw error;
        }
      }
      res.json({ ok: true });
    },
  );
  app.post("/people/:id/distinct", async (req, res) => {
    const result = await db.all(
      "UPDATE people SET candidate_ids='[]' WHERE id=? AND family_id=? RETURNING id",
      [uuid.parse(req.params.id), res.locals.familyId],
    );
    if (!result.length) return res.sendStatus(404);
    res.json({ ok: true });
  });
}
