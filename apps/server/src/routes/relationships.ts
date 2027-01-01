import { saveAliasInfo } from "../alias-info.ts";
import {
  coupleTypes,
  directKind,
  familyGraph,
  familyLinkError,
  familyVariant,
  manualRelativeRestrictions,
  normalizeName,
  parentChildEdge,
  personCouples,
  relationshipIdentityKey,
  relativeTypes,
  type Person,
  type Relationship,
} from "@raices/shared";
import type { Express } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Sql } from "../db.ts";
import {
  FamilyConflict,
  json,
  library,
  lockFamily,
  personFrom,
  recordedRelations,
  visibleTreePeople,
} from "../store.ts";

const uuid = z.uuid();

async function manualGraph(
  db: Sql,
  familyId: string,
): Promise<{ people: Person[]; relationships: Relationship[] }> {
  const people = (
    await db.all(
      "SELECT * FROM people WHERE family_id=? AND id NOT IN (SELECT person_id FROM conversation_pending_people)",
      [familyId],
    )
  ).map(personFrom);
  return { people, relationships: await recordedRelations(db, familyId) };
}
function sharedChildrenError(
  state: { people: Person[]; relationships: Relationship[] },
  anchor: string,
  partner: string,
  children: string[],
  type: string,
): string | null {
  if (!children.length) return null;
  const graph = familyGraph(state.people, state.relationships);
  const known = [
    ...state.relationships,
    { fromId: partner, toId: anchor, type: "pareja" },
  ];
  for (const child of new Set(children)) {
    const parents = graph.parentsByChild.get(child);
    if (!parents?.has(anchor) || child === partner)
      return "Uno de los hijos seleccionados ya no está vinculado a esta persona.";
    if (parents.size >= 2 && !parents.has(partner))
      return "Uno de los hijos ya tiene dos padres registrados. Revisa su ficha antes de añadir otro.";
    const link = { fromId: partner, toId: child, type };
    const error = familyLinkError(known, link);
    if (error) return error;
    known.push(link);
  }
  return null;
}
function additionalParentLinks(
  state: { people: Person[]; relationships: Relationship[] },
  anchor: string,
  relative: string,
  type: string,
  selected?: string[],
  coParentId?: string,
) {
  const links: { fromId: string; toId: string; type: string }[] = [];
  if (coParentId) {
    if (directKind(type) !== "child" || selected)
      throw new FamilyConflict(
        "La pareja solo puede vincularse al añadir un hijo o una hija.",
      );
    const graph = familyGraph(state.people, state.relationships);
    if (
      !graph.partners.some(
        (pair) => pair.includes(anchor) && pair.includes(coParentId),
      ) ||
      anchor === coParentId
    )
      throw new FamilyConflict("Esa persona ya no figura como pareja actual.");
    const parents = new Set(graph.parentsByChild.get(relative));
    parents.add(anchor);
    parents.add(coParentId);
    if (parents.size > 2)
      throw new FamilyConflict(
        "Revisa los progenitores registrados antes de añadir otro.",
      );
    const link = { fromId: relative, toId: coParentId, type };
    const error = familyLinkError(
      [...state.relationships, { fromId: relative, toId: anchor, type }],
      link,
    );
    if (error) throw new FamilyConflict(error);
    if (
      !state.relationships.some((r) => {
        const edge = parentChildEdge(r.fromId, r.toId, r.type);
        return edge?.[0] === coParentId && edge[1] === relative;
      })
    )
      links.push(link);
    return links;
  }
  if (!selected) return links; // Older clients only assert the sibling relationship.
  if (familyVariant(type) === "half" && selected.length !== 1)
    throw new FamilyConflict("Indica un único progenitor en común.");
  if (directKind(type) !== "sibling" || !selected.length)
    throw new FamilyConflict(
      "Selecciona al menos un padre o una madre en común para añadir un hermano.",
    );
  const graph = familyGraph(state.people, state.relationships);
  for (const id of new Set(selected)) {
    if (!graph.parentsByChild.get(anchor)?.has(id))
      throw new FamilyConflict(
        "Ese padre o madre ya no figura en la ficha de origen.",
      );
    const records = state.relationships.filter(
      (r) => r.fromId === id && r.toId === anchor,
    );
    const role = records
      .map((r) => directKind(r.type))
      .find((k) => k === "mother" || k === "father");
    const link = {
      fromId: id,
      toId: relative,
      type:
        role === "mother"
          ? "madre"
          : role === "father"
            ? "padre"
            : "progenitor",
    };
    const error = familyLinkError(
      [
        ...state.relationships,
        { fromId: relative, toId: anchor, type },
        ...links,
      ],
      link,
    );
    if (error) throw new FamilyConflict(error);
    if (
      !state.relationships.some(
        (r) => relationshipIdentityKey(r) === relationshipIdentityKey(link),
      )
    )
      links.push(link);
  }
  return links;
}

async function saveParentLinks(
  tx: Sql,
  family: string,
  links: ReturnType<typeof additionalParentLinks>,
) {
  for (const link of links)
    await tx.all(
      "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)",
      [randomUUID(), family, link.fromId, link.toId, link.type],
    );
}

async function saveSharedChildren(
  tx: Sql,
  familyId: string,
  state: { relationships: Relationship[] },
  partner: string,
  children: string[],
  type: string,
) {
  for (const child of new Set(children)) {
    if (
      state.relationships.some((r) => {
        const edge = parentChildEdge(r.fromId, r.toId, r.type);
        return edge?.[0] === partner && edge[1] === child;
      })
    )
      continue;
    await tx.all(
      "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)",
      [randomUUID(), familyId, partner, child, type],
    );
  }
}

export function relationshipRoutes(app: Express, db: Sql) {
  const directRelativeType = z.enum(relativeTypes);
  const sharedChildrenFields = {
    coParentId: z.uuid().optional(),
    sharedParents: z.array(z.uuid()).min(1).max(2).optional(),
    sharedChildren: z.array(z.uuid()).max(50).default([]),
    sharedParentType: z
      .enum(["padre", "madre", "progenitor"])
      .default("progenitor"),
  };
  app.post("/people/:id/relatives", async (req, res) => {
    const anchorId = uuid.parse(req.params.id);
    const input = z
      .object({
        name: z.string().trim().min(1).max(180),
        aliases: z.array(z.string().trim().min(1).max(100)).max(10).default([]),
        allowDuplicate: z.boolean().default(false),
        type: directRelativeType,
        ...sharedChildrenFields,
      })
      .parse(req.body);
    if (directKind(input.type) !== "partner" && input.sharedChildren.length)
      return res.status(400).json({
        error: "Los hijos compartidos solo se pueden indicar para una pareja.",
      });
    const visible = new Set(
      (await library(db, res.locals.familyId)).people.map((p) => p.id),
    );
    if (input.coParentId && !visible.has(input.coParentId))
      return res.sendStatus(404);
    if (!visible.has(anchorId)) return res.sendStatus(404);
    const id = randomUUID();
    const error = await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      const state = await manualGraph(tx, res.locals.familyId);
      if (!state.people.some((p) => p.id === anchorId)) return "missing";
      if (!input.allowDuplicate) {
        const matches = state.people.filter(
          (p) => normalizeName(p.name) === normalizeName(input.name),
        );
        const pending = new Set(
          (
            await tx.all(
              "SELECT d.person_id FROM document_pending_people d JOIN people p ON p.id=d.person_id WHERE p.family_id=?",
              [res.locals.familyId],
            )
          ).map((p) => p.person_id),
        );
        if (matches.some((p) => visible.has(p.id) || !pending.has(p.id)))
          return "Ya existe una persona con ese nombre. Puedes vincular su ficha o indicar que es otra persona.";
      }
      const reason = manualRelativeRestrictions(
        state.people,
        state.relationships,
        anchorId,
      )[input.type as "padre" | "madre" | "hermano" | "hermana"];
      if (reason) return reason;
      const conflict = familyLinkError(state.relationships, {
        fromId: id,
        toId: anchorId,
        type: input.type,
      });
      if (conflict) return conflict;
      const childError = sharedChildrenError(
        state,
        anchorId,
        id,
        input.sharedChildren,
        input.sharedParentType,
      );
      if (childError) return childError;
      const parentLinks = additionalParentLinks(
        state,
        anchorId,
        id,
        input.type,
        input.sharedParents,
        input.coParentId,
      );
      await tx.all(
        "INSERT INTO people(id,family_id,name,aliases,candidate_ids) VALUES(?,?,?,?,?)",
        [id, res.locals.familyId, input.name, json(input.aliases), "[]"],
      );
      await saveAliasInfo(tx, id, input.aliases, "manual");
      await tx.all(
        "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)",
        [randomUUID(), res.locals.familyId, id, anchorId, input.type],
      );
      await saveParentLinks(tx, res.locals.familyId, parentLinks);
      await saveSharedChildren(
        tx,
        res.locals.familyId,
        state,
        id,
        input.sharedChildren,
        input.sharedParentType,
      );
      return null;
    });
    if (error === "missing") return res.sendStatus(404);
    if (error) return res.status(409).json({ error });
    res.status(201).json({ id });
  });
  app.put("/family/reference-person", async (req, res) => {
    const { personId } = z.object({ personId: z.uuid() }).parse(req.body);
    const visible = (await library(db, res.locals.familyId)).people;
    if (!visible.some((person) => person.id === personId))
      return res.sendStatus(404);
    await db.all(
      "INSERT INTO family_reference_people(family_id,user_id,person_id) VALUES(?,?,?) ON CONFLICT(family_id,user_id) DO UPDATE SET person_id=excluded.person_id",
      [res.locals.familyId, res.locals.userId, personId],
    );
    res.json({ ok: true });
  });
  app.put("/family/relationships/status", async (req, res) => {
    const input = z
      .object({ fromId: z.uuid(), toId: z.uuid(), type: z.enum(coupleTypes) })
      .parse(req.body);
    const { fromId, toId, type } = input;
    if (fromId === toId)
      return res
        .status(400)
        .json({ error: "Selecciona dos personas distintas." });
    const family = res.locals.familyId;
    const result = await db.transaction(async (tx) => {
      await lockFamily(tx, family);
      const visible = new Set(
        (await visibleTreePeople(tx, family)).map((p) => p.id),
      );
      if (!visible.has(fromId) || !visible.has(toId)) return "missing";
      const links = (await recordedRelations(tx, family)).filter(
        (r) => visible.has(r.fromId) && visible.has(r.toId),
      );
      if (!personCouples(fromId, links).has(toId))
        return "Elige una pareja o dos personas con hijos en común.";
      const conflict = familyLinkError(links, input);
      if (conflict) return conflict;
      const manual = links.filter(
        (r) =>
          !r.claimId &&
          directKind(r.type) === "partner" &&
          ((r.fromId === fromId && r.toId === toId) ||
            (r.fromId === toId && r.toId === fromId)),
      );
      const id = manual[0]?.id ?? randomUUID();
      if (!manual.length) {
        await tx.all(
          "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)",
          [id, family, fromId, toId, type],
        );
      }
      for (const row of manual) {
        await tx.all(
          "UPDATE manual_relationships SET type=? WHERE family_id=? AND id=?",
          [type, family, row.id],
        );
      }
      return {
        id,
        fromId: manual[0]?.fromId ?? fromId,
        toId: manual[0]?.toId ?? toId,
        type,
        claimId: "",
      };
    });
    if (result === "missing") return res.sendStatus(404);
    if (typeof result === "string")
      return res.status(409).json({ error: result });
    res.json({ ok: true, relationship: result });
  });
  app.post("/family/relationships", async (req, res) => {
    const input = z
      .object({
        fromId: z.uuid(),
        toId: z.uuid(),
        type: directRelativeType,
        ...sharedChildrenFields,
      })
      .parse(req.body);
    if (directKind(input.type) !== "partner" && input.sharedChildren.length)
      return res.status(400).json({
        error: "Los hijos compartidos solo se pueden indicar para una pareja.",
      });
    if (input.fromId === input.toId)
      return res
        .status(400)
        .json({ error: "Selecciona dos personas distintas." });
    const visible = new Set(
      (await library(db, res.locals.familyId)).people.map(
        (person) => person.id,
      ),
    );
    if (input.coParentId && !visible.has(input.coParentId))
      return res.sendStatus(404);
    if (!visible.has(input.fromId) || !visible.has(input.toId))
      return res.sendStatus(404);
    const result = await db.transaction(async (tx) => {
      await lockFamily(tx, res.locals.familyId);
      const state = await manualGraph(tx, res.locals.familyId);
      const key = relationshipIdentityKey(input);
      const existing = state.relationships.some(
        (r) => relationshipIdentityKey(r) === key,
      );
      const conflict = familyLinkError(state.relationships, input);
      if (conflict) return { error: conflict };
      const parentLinks = additionalParentLinks(
        state,
        input.toId,
        input.fromId,
        input.type,
        input.sharedParents,
        input.coParentId,
      );
      if (
        existing &&
        directKind(input.type) !== "partner" &&
        !parentLinks.length
      )
        return { existing: true };
      const restrictions = manualRelativeRestrictions(
        state.people,
        state.relationships,
        input.toId,
      );
      const reason = restrictions[input.type as keyof typeof restrictions];
      if (reason) return { error: reason };
      const graph = familyGraph(state.people, state.relationships);
      const childError = sharedChildrenError(
        state,
        input.toId,
        input.fromId,
        input.sharedChildren,
        input.sharedParentType,
      );
      if (childError) return { error: childError };
      if (directKind(input.type) === "sibling") {
        const anchorParents =
          graph.parentsByChild.get(input.toId) || new Set<string>();
        const candidateParents =
          graph.parentsByChild.get(input.fromId) || new Set<string>();
        if (
          !input.sharedParents &&
          candidateParents.size &&
          ![...candidateParents].some((id) => anchorParents.has(id))
        )
          return {
            error:
              "Las dos personas ya tienen progenitores distintos. Revisa sus fichas antes de unirlas como hermanos.",
          };
      }
      const wanted = parentChildEdge(input.fromId, input.toId, input.type);
      if (wanted && wanted[1] === input.fromId) {
        const childRestrictions = manualRelativeRestrictions(
          state.people,
          state.relationships,
          input.fromId,
        );
        if (childRestrictions.progenitor)
          return { error: childRestrictions.progenitor };
      }

      if (!existing)
        await tx.all(
          "INSERT INTO manual_relationships(id,family_id,person_a,person_b,type) VALUES(?,?,?,?,?)",
          [
            randomUUID(),
            res.locals.familyId,
            input.fromId,
            input.toId,
            input.type,
          ],
        );
      await saveParentLinks(tx, res.locals.familyId, parentLinks);
      await saveSharedChildren(
        tx,
        res.locals.familyId,
        state,
        input.fromId,
        input.sharedChildren,
        input.sharedParentType,
      );
      return { existing };
    });
    if (result.error) return res.status(409).json({ error: result.error });
    if (result.existing) return res.json({ ok: true, existing: true });
    res.status(201).json({ ok: true });
  });
}
