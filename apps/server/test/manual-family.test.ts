import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../src/db.ts";
import { createApp } from "./legacy-fixture.ts";
import { resolveReferencePerson, saveExtraction } from "../src/store.ts";
import { kinshipLabels } from "../../mobile/src/components/family-kinship.ts";
import { inferFamilySurnames } from "../../mobile/src/components/family-surnames.ts";

test("alta manual, referencia y revisión de una identidad en un recuerdo", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No address");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const account = await (
      await fetch(`${base}/fixtures/legacy`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "ArbolManual",
          password: "strong-password-123",
        }),
      })
    ).json();
    const headers = {
      authorization: `Bearer ${account.token}`,
      "content-type": "application/json",
    };
    const post = (path: string, value: unknown, method = "POST") =>
      fetch(`${base}${path}`, { method, headers, body: JSON.stringify(value) });
    const person = async (name: string, aliases: string[] = []) => {
      const response = await post("/people", { name, aliases });
      assert.equal(response.status, 201);
      return (await response.json()).id as string;
    };
    const me = await person("Germán Pardo Rayo");
    assert.equal(
      (
        await post(`/people/${me}/relatives`, {
          name: "Eugenio Pardo Rayo",
          type: "hermano",
        })
      ).status,
      409,
    );
    const newMother = await post(`/people/${me}/relatives`, {
      name: "María Rayo",
      type: "madre",
    });
    assert.equal(newMother.status, 201);
    assert.equal(
      (
        await post(`/people/${me}/relatives`, {
          name: "Otra madre",
          type: "madre",
        })
      ).status,
      409,
    );
    const newBrother = await post(`/people/${me}/relatives`, {
      name: "Eugenio Pardo Rayo",
      aliases: ["Uge"],
      type: "hermano",
    });
    assert.equal(newBrother.status, 201);
    const brother = (await newBrother.json()).id;
    assert.equal(
      (await post("/people", { name: "Eugenio Pardo Rayo" })).status,
      409,
    );
    assert.equal(
      (await post("/family/reference-person", { personId: me }, "PUT")).status,
      200,
    );
    assert.equal(
      (
        await post("/family/relationships", {
          fromId: brother,
          toId: me,
          type: "hermano",
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await post("/family/relationships", {
          fromId: brother,
          toId: me,
          type: "hermano",
        })
      ).status,
      200,
    );
    let data = await (await fetch(`${base}/library`, { headers })).json();
    assert.equal(
      (
        await post(`/people/${me}/relatives`, {
          name: "Abuelo",
          type: "abuelo materno",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post("/family/relationships", {
          fromId: brother,
          toId: me,
          type: "primo",
        })
      ).status,
      400,
    );
    assert.equal(data.referencePersonId, me);
    assert.equal(data.relationships.length, 2);
    assert.equal(kinshipLabels(me, data.relationships).get(brother), "hermano");
    await db.all("DELETE FROM family_reference_people WHERE user_id=?", [
      account.user.id,
    ]);
    await db.all("UPDATE app_users SET username=? WHERE id=?", [
      "GermanPardo",
      account.user.id,
    ]);
    data = await (await fetch(`${base}/library`, { headers })).json();
    assert.equal(data.referencePersonId, me);
    const outsider = await (
      await fetch(`${base}/fixtures/legacy`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "OtroArbol",
          password: "strong-password-123",
        }),
      })
    ).json();
    const outsiderResponse = await fetch(`${base}/family/reference-person`, {
      method: "PUT",
      headers: {
        authorization: `Bearer ${outsider.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ personId: me }),
    });
    assert.equal(outsiderResponse.status, 404);
    const familyId = (
      await db.all("SELECT family_id FROM app_family_members WHERE user_id=?", [
        account.user.id,
      ])
    )[0].family_id;
    const conversationId = randomUUID(),
      segmentId = randomUUID();
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,?,?,?,?,?)",
      [
        conversationId,
        familyId,
        "Recuerdo",
        new Date().toISOString(),
        "queued",
        "fixture",
        "audio/mp4",
      ],
    );
    await saveExtraction(
      db,
      conversationId,
      [
        {
          id: segmentId,
          start: 0,
          end: 1,
          text: "Mi hermano Uge",
          speaker: null,
        },
      ],
      {
        summary: "Mi hermano Uge",
        people: [
          { key: "uge", name: "Uge", aliases: [] },
          { key: "german", name: "Germán Pardo Rayo", aliases: [] },
        ],
        claims: [
          {
            key: "c",
            personKey: "uge",
            segmentId,
            quote: "Mi hermano Uge",
            statement: "Uge es mi hermano",
            certainty: "pending",
          },
        ],
        relationships: [
          { fromKey: "uge", toKey: "german", type: "hermano", claimKey: "c" },
        ],
        events: [],
      },
    );
    data = await (await fetch(`${base}/library`, { headers })).json();
    assert.equal(data.people.length, 3);
    assert.equal(data.relationships.length, 2);
    const nextId = randomUUID(),
      nextSegment = randomUUID();
    await db.all(
      "INSERT INTO conversations(id,family_id,title,created_at,status,audio_path,mime_type) VALUES(?,?,?,?,?,?,?)",
      [
        nextId,
        familyId,
        "Otro recuerdo",
        new Date().toISOString(),
        "queued",
        "fixture-2",
        "audio/mp4",
      ],
    );
    await saveExtraction(
      db,
      nextId,
      [
        {
          id: nextSegment,
          start: 0,
          end: 1,
          text: "Eugenio Pardo Rayo es mi hermano",
          speaker: null,
        },
      ],
      {
        summary: "Mi hermano Eugenio",
        people: [
          { key: "e", name: "Eugenio Pardo Rayo", aliases: [] },
          { key: "g", name: "Germán Pardo Rayo", aliases: [] },
        ],
        claims: [
          {
            key: "c",
            personKey: "e",
            segmentId: nextSegment,
            quote: "Eugenio Pardo Rayo es mi hermano",
            statement: "Eugenio es mi hermano",
            certainty: "pending",
          },
        ],
        relationships: [
          { fromKey: "e", toKey: "g", type: "hermano", claimKey: "c" },
        ],
        events: [],
      },
    );
    data = await (await fetch(`${base}/library`, { headers })).json();
    const next = data.conversations.find(
      (item: { id: string }) => item.id === nextId,
    );
    assert.equal(next.claims[0].personId, brother);
    assert.equal(next.pendingPeople.length, 0);
    assert.equal(data.people.length, 3);
    assert.equal(data.relationships.length, 2);
    const pending = data.conversations.find(
      (item: { id: string }) => item.id === conversationId,
    ).pendingPeople[0];
    assert.deepEqual(pending.candidateIds, [brother]);
    assert.equal(
      (
        await post(
          `/conversations/${conversationId}/pending-people/${pending.id}/resolve`,
          { action: "existing", targetId: brother },
        )
      ).status,
      200,
    );
    data = await (await fetch(`${base}/library`, { headers })).json();
    const resolved = data.conversations.find(
      (item: { id: string }) => item.id === conversationId,
    );
    assert.equal(resolved.pendingPeople.length, 0);
    assert.equal(resolved.claims[0].personId, brother);
    assert.equal(resolved.claims[0].quote, "Mi hermano Uge");
    assert.equal(data.people.length, 3);
    assert.equal(data.relationships.length, 2);
    const addRelative = async (anchor: string, name: string, type: string) => {
      const response = await post(`/people/${anchor}/relatives`, {
        name,
        type,
      });
      assert.equal(response.status, 201);
      return (await response.json()).id as string;
    };
    const father = await addRelative(me, "Eugenio Pardo Corzo", "padre");
    const grandfather = await addRelative(father, "Ramón Pardo", "padre");
    const uncle = await addRelative(father, "Antonio Pardo", "hermano");
    const cousin = await addRelative(uncle, "Isabel Pardo", "hija");
    data = await (await fetch(`${base}/library`, { headers })).json();
    const computed = kinshipLabels(me, data.relationships);
    assert.equal(computed.get(grandfather), "abuelo paterno");
    assert.equal(computed.get(cousin), "prima");
    const albertoId = await addRelative(me, "Alberto", "hermano");
    data = await (await fetch(`${base}/library`, { headers })).json();
    const proposedName = inferFamilySurnames(
      data.people,
      data.relationships,
    ).get(albertoId);
    assert.equal(proposedName, "Alberto Pardo Rayo");
    assert.equal(
      (
        await post(
          `/people/${albertoId}/name`,
          { originalName: "Nombre anterior", name: proposedName },
          "PATCH",
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await post(
          `/people/${albertoId}/name`,
          { originalName: "Alberto", name: proposedName },
          "PATCH",
        )
      ).status,
      200,
    );
    data = await (await fetch(`${base}/library`, { headers })).json();
    const renamed = data.people.find((p: { id: string }) => p.id === albertoId);
    assert.equal(renamed.name, "Alberto Pardo Rayo");
    assert.ok(renamed.aliases.includes("Alberto"));
    assert.equal(
      (
        await post(`/people/${me}/relatives`, {
          name: "Otro padre",
          type: "padre",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await post(`/people/${me}/relatives`, {
          name: "Otra madre",
          type: "madre",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await post(`/people/${me}/relatives`, {
          name: "Otro progenitor",
          type: "progenitor",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post("/family/relationships", {
          fromId: brother,
          toId: me,
          type: "padre",
        })
      ).status,
      409,
    );
    const afterRejected = await (
      await fetch(`${base}/library`, { headers })
    ).json();
    assert.equal(
      afterRejected.people.some(
        (p: { name: string }) => p.name === "Otro padre",
      ),
      false,
    );
    assert.equal(kinshipLabels(me, data.relationships).get(brother), "hermano");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  }
});

test("los parentescos se calculan respecto de la persona de referencia", () => {
  const r = (fromId: string, toId: string, type: string) => ({
    id: `${fromId}-${toId}`,
    fromId,
    toId,
    type,
    claimId: "",
  });
  const labels = kinshipLabels("yo", [
    r("madre", "yo", "madre"),
    r("abuela", "madre", "madre"),
    r("cuñado", "yo", "cuñado"),
  ]);
  assert.equal(labels.get("yo"), "Tú");
  assert.equal(labels.get("madre"), "madre");
  assert.equal(labels.get("abuela"), "abuela materna");
  assert.equal(labels.get("cuñado"), "cuñado");
  const inferred = kinshipLabels("yo", [
    r("madre", "yo", "madre"),
    r("tia", "madre", "hermana"),
    r("tia", "prima", "madre"),
    r("pareja", "yo", "pareja"),
    r("suegro", "pareja", "padre"),
    r("cunada", "pareja", "hermana"),
    r("abuela_pareja", "suegro", "madre"),
  ]);
  assert.equal(inferred.get("tia"), "tía");
  assert.equal(inferred.get("prima"), "primo/a");
  assert.equal(inferred.get("suegro"), "suegro");
  assert.equal(inferred.get("cunada"), "cuñada");
  assert.equal(inferred.get("abuela_pareja"), "abuela política");
});

test("identifica automáticamente al usuario solo con una coincidencia inequívoca", () => {
  const people = ["Germán Pardo Rayo", "Eugenio Pardo Rayo"].map(
    (name, index) => ({
      id: String(index),
      name,
      aliases: [],
      candidateIds: [],
    }),
  );
  assert.equal(resolveReferencePerson(people, null, "GermanPardo"), "0");
  assert.equal(
    resolveReferencePerson(people, "Germán Pardo Rayo", "otro"),
    "0",
  );
  assert.equal(
    resolveReferencePerson(people, "Otra Persona Distinta", "GermanPardo"),
    null,
  );
  assert.equal(
    resolveReferencePerson(
      [
        ...people,
        { id: "2", name: "Germán Pardo Corzo", aliases: [], candidateIds: [] },
      ],
      null,
      "GermanPardo",
    ),
    null,
  );
});

test("al añadir parejas e hijos solo se comparten las filiaciones elegidas", async () => {
  const db = createDatabase(":memory:");
  const server = createApp(db).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No address");
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const account = await (
      await fetch(`${base}/fixtures/legacy`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "ParejaConHijos",
          password: "strong-password-123",
        }),
      })
    ).json();
    const headers = {
      authorization: `Bearer ${account.token}`,
      "content-type": "application/json",
    };
    const post = (path: string, value: unknown) =>
      fetch(`${base}${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(value),
      });
    const root = (
      await (await post("/people", { name: "Eugenio Pardo Martín" })).json()
    ).id;
    const child = async (name: string) => {
      const response = await post(`/people/${root}/relatives`, {
        name,
        type: "hijo",
      });
      assert.equal(response.status, 201);
      return (await response.json()).id as string;
    };
    const first = await child("Eugenio Pardo Corzo"),
      second = await child("Daniel Pardo");
    const invalid = await post(`/people/${root}/relatives`, {
      name: "Pareja inválida",
      type: "pareja",
      sharedChildren: [randomUUID()],
      sharedParentType: "madre",
    });
    assert.equal(invalid.status, 409);
    const newPartner = await post(`/people/${root}/relatives`, {
      name: "Pilar Corzo Núñez",
      type: "pareja",
      sharedChildren: [first],
      sharedParentType: "madre",
    });
    assert.equal(newPartner.status, 201);
    const partner = (await newPartner.json()).id;
    const relative = (anchor: string, value: unknown) => post(`/people/${anchor}/relatives`, value);
    const halfSibling = await relative(first, { name: "Elena", type: "hermana", sharedParents: [partner] });
    assert.equal(halfSibling.status, 201);
    const halfId = (await halfSibling.json()).id;
    const savedParents = await db.all("SELECT person_a FROM manual_relationships WHERE person_b=?", [halfId]);
    assert.deepEqual(savedParents.map((r) => r.person_a), [partner]);
    assert.equal((await relative(first, { name: "Inválido", type: "hermano", sharedParents: [second] })).status, 409);
    assert.equal((await post("/family/relationships", { fromId: first, toId: root, type: "pareja" })).status, 409);
    assert.equal((await post("/family/relationships", { fromId: halfId, toId: first, type: "pareja" })).status, 409);
    assert.equal((await post("/family/relationships", { fromId: root, toId: first, type: "hermano" })).status, 409);
    assert.equal((await relative(halfId, { name: "Otra madre", type: "madre" })).status, 409);
    assert.equal((await db.all("SELECT id FROM people WHERE name IN ('Inválido','Otra madre')")).length, 0);
    const familyId = (await db.all("SELECT family_id FROM people WHERE id=?", [root]))[0].family_id;
    const doc = randomUUID(), claim = randomUUID();
    await db.all("INSERT INTO documents(id,family_id,title,kind,file_name,mime_type,storage_path,created_at,status) VALUES(?,?,?,?,?,?,?,?,'ready')", [doc, familyId, "Partida", "documento", "partida.pdf", "application/pdf", doc, new Date().toISOString()]);
    await db.all("INSERT INTO document_claims(id,document_id,person_id,quote,statement,certainty) VALUES(?,?,?,?,?,'pending')", [claim, doc, first, "cita original", "parentesco por revisar"]);
    await db.all("INSERT INTO document_relationships(id,document_id,family_id,person_a,person_b,type,claim_id) VALUES(?,?,?,?,?,'madre',?)", [randomUUID(), doc, familyId, second, first, claim]);
    const confirmation = await post(`/documents/${doc}/claims/${claim}/confirm`, {});
    assert.equal(confirmation.status, 409);
    assert.deepEqual((await db.all("SELECT certainty,quote FROM document_claims WHERE id=?", [claim])).map((c) => [c.certainty, c.quote]), [["pending", "cita original"]]);
    let data = await (await fetch(`${base}/library`, { headers })).json();
    assert.equal(
      data.people.some((p: { name: string }) => p.name === "Pareja inválida"),
      false,
    );
    assert.equal(
      data.relationships.some(
        (r: { fromId: string; toId: string; type: string }) =>
          r.fromId === partner && r.toId === first && r.type === "madre",
      ),
      true,
    );
    assert.equal(
      data.relationships.some(
        (r: { fromId: string; toId: string }) =>
          r.fromId === partner && r.toId === second,
      ),
      false,
    );
    assert.equal(
      (
        await post("/family/relationships", {
          fromId: partner,
          toId: root,
          type: "pareja",
          sharedChildren: [second],
          sharedParentType: "madre",
        })
      ).status,
      200,
    );
    data = await (await fetch(`${base}/library`, { headers })).json();
    assert.equal(
      data.relationships.some(
        (r: { fromId: string; toId: string; type: string }) =>
          r.fromId === partner && r.toId === second && r.type === "madre",
      ),
      true,
    );

    const couple = await relative(second, { name: "Ágata", type: "pareja" });
    assert.equal(couple.status, 201);
    const coParentId = (await couple.json()).id;
    const daughter = await relative(second, { name: "Irene", type: "hija", coParentId });
    assert.equal(daughter.status, 201);
    const irene = (await daughter.json()).id;
    const parentsOf = async (id: string) => (await db.all(
      "SELECT person_b FROM manual_relationships WHERE person_a=? AND type IN ('hija','hijo')",
      [id],
    )).map((row) => row.person_b).sort();
    assert.deepEqual(await parentsOf(irene), [second, coParentId].sort());
    const son = await relative(second, { name: "Leo", type: "hijo" });
    const leo = (await son.json()).id;
    assert.deepEqual(await parentsOf(leo), [second]);
    const share = (fromId: string) => post("/family/relationships", {
      fromId, toId: second, type: "hijo", coParentId,
    });
    assert.equal((await share(leo)).status, 200);
    assert.equal((await share(leo)).status, 200);
    assert.deepEqual(await parentsOf(leo), [second, coParentId].sort());
    const outsider = await child("Luis");
    assert.equal((await share(outsider)).status, 409);
    assert.deepEqual(await parentsOf(outsider), [root]);
    assert.equal((await relative(second, {
      name: "Sin guardar", type: "hija", coParentId: first,
    })).status, 409);
    assert.equal((await db.all("SELECT id FROM people WHERE name='Sin guardar'")).length, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  }
});

test("una hermana de la pareja también es cuñada cuando el vínculo pasa por su madre", () => {
  const links = [
    { fromId: "sara", toId: "yo", type: "pareja" },
    { fromId: "sonsoles", toId: "sara", type: "madre" },
    { fromId: "blanca", toId: "sonsoles", type: "hija" },
  ].map((r, i) => ({ ...r, id: String(i), claimId: "" }));
  assert.equal(kinshipLabels("yo", links).get("blanca"), "cuñada");
});
