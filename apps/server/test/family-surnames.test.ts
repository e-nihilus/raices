import { test } from "node:test";
import assert from "node:assert/strict";
import { inferFamilySurnames } from "../../mobile/src/components/family-surnames.ts";
import type { Person, Relationship } from "@raices/shared";

const person = (id: string, name: string): Person => ({
  id,
  name,
  aliases: [],
  candidateIds: [],
});
const rel = (fromId: string, toId: string, type: string): Relationship => ({
  id: `${fromId}-${toId}-${type}`,
  fromId,
  toId,
  type,
  claimId: "claim",
});

test("deduce ambos apellidos para hermanos y el correspondiente para cada padre", () => {
  const people = [
    person("e", "Eugenio Pardo Rayo"),
    person("g", "Germán"),
    person("f", "Fernando Pardo Rayo"),
    person("j", "José"),
    person("m", "Juana"),
  ];
  const names = inferFamilySurnames(people, [
    rel("g", "e", "hermano"),
    rel("j", "f", "padre"),
    rel("m", "f", "madre"),
  ]);
  assert.equal(names.get("g"), "Germán Pardo Rayo");
  assert.equal(names.get("j"), "José Pardo");
  assert.equal(names.get("m"), "Juana Rayo");
  assert.equal(people[1].name, "Germán");
});

test("puede identificar hermanos mediante dos padres registrados", () => {
  const people = [
    person("e", "Eugenio Pardo Rayo"),
    person("g", "Germán"),
    person("f", "Fernando"),
    person("m", "María"),
  ];
  const names = inferFamilySurnames(people, [
    rel("f", "e", "padre"),
    rel("m", "e", "madre"),
    rel("f", "g", "padre"),
    rel("m", "g", "madre"),
  ]);
  assert.equal(names.get("g"), "Germán Pardo Rayo");
});

test("deduce los apellidos de un hermano a partir de un nombre compuesto", () => {
  const people = [
    person("m", "María del Mar Rayo Matas"),
    person("f", "Francisco"),
  ];
  assert.equal(
    inferFamilySurnames(people, [rel("f", "m", "hermano")]).get("f"),
    "Francisco Rayo Matas",
  );
});

test("propone los apellidos de los padres cuando se conocen sus roles", () => {
  const people = [
    person("s", "Sonsoles Obeso Blázquez"),
    person("p", "Mariano"),
    person("m", "Remedios"),
  ];
  const names = inferFamilySurnames(people, [
    rel("p", "s", "padre"),
    rel("m", "s", "madre"),
  ]);
  assert.equal(names.get("p"), "Mariano Obeso");
  assert.equal(names.get("m"), "Remedios Blázquez");
});

test("no asigna el apellido a un progenitor si no se sabe cuál de los dos es", () => {
  const people = [
    person("s", "Sonsoles Obeso Blázquez"),
    person("p", "Mariano"),
    person("m", "Remedios"),
  ];
  const names = inferFamilySurnames(people, [
    rel("p", "s", "progenitor"),
    rel("m", "s", "progenitor"),
  ]);
  assert.equal(names.size, 0);
});

test("no deduce apellidos cuando hay versiones distintas o nombres difíciles de separar", () => {
  const people = [
    person("g", "Germán"),
    person("e", "Eugenio Pardo Rayo"),
    person("x", "Andrés Pérez Díaz"),
    person("z", "María del Mar Rayo"),
    person("j", "José"),
    person("n", "Juana Blanco"),
  ];
  const names = inferFamilySurnames(people, [
    rel("g", "e", "hermano"),
    rel("g", "x", "hermano"),
    rel("j", "z", "padre"),
    rel("n", "e", "madre"),
  ]);
  assert.equal(names.has("g"), false);
  assert.equal(names.has("j"), false);
  assert.equal(names.has("n"), false);
});

test("no inventa parentescos ni encadena apellidos ya deducidos", () => {
  const people = [
    person("e", "Eugenio Pardo Rayo"),
    person("g", "Germán"),
    person("p", "Pedro"),
    person("j", "José"),
  ];
  const names = inferFamilySurnames(people, [
    rel("g", "e", "hermano"),
    rel("p", "g", "padre"),
    rel("j", "e", "progenitor"),
  ]);
  assert.equal(names.get("g"), "Germán Pardo Rayo");
  assert.equal(names.has("p"), false);
  assert.equal(names.has("j"), false);
});

test("con un solo padre compartido no propone los dos apellidos del hermano", () => {
  const people = [
    person("a", "Carmen Gil Rubio"),
    person("b", "Ana"),
    person("p", "Ramón"),
    person("m", "Luisa"),
  ];
  const names = inferFamilySurnames(people, [
    rel("p", "a", "padre"),
    rel("m", "a", "madre"),
    rel("m", "b", "madre"),
    rel("b", "a", "hermana"),
  ]);
  assert.equal(names.has("b"), false);
});

test("completa el segundo apellido por hermano o progenitores sin alterar la ficha", () => {
  const people = [
    person("d", "Daniel Pardo"),
    person("h", "Javier Pardo Gil"),
    person("f", "José Pardo López"),
    person("m", "Eva Gil Pérez"),
  ];
  const sibling = rel("h", "d", "hermano");
  const parents = [rel("m", "d", "madre"), rel("f", "d", "padre")];
  for (const links of [[sibling], parents, [sibling, ...parents]]) {
    assert.equal(
      inferFamilySurnames(people, links).get("d"),
      "Daniel Pardo Gil",
    );
  }
  assert.equal(people[0].name, "Daniel Pardo");
  assert(
    !inferFamilySurnames(people, [rel("h", "d", "medio hermano")]).has("d"),
  );
  assert(!inferFamilySurnames(people, [rel("h", "d", "sobrino")]).has("d"));
  people[1].name = "Javier Pardo Díaz";
  assert(!inferFamilySurnames(people, [sibling, ...parents]).has("d"));
  people[1].name = "Javier Díaz Martín";
  assert(!inferFamilySurnames(people, [sibling]).has("d"));
});
test("no presupone el orden de los progenitores genéricos sin un apellido conocido", () => {
  const people = [
    person("d", "Daniel"),
    person("f", "José Pardo"),
    person("m", "Eva Gil"),
  ];
  const links = [rel("d", "f", "hijo"), rel("d", "m", "hijo")];
  assert(!inferFamilySurnames(people, links).has("d"));
  people[0].name = "Daniel Gil";
  assert.equal(inferFamilySurnames(people, links).get("d"), "Daniel Gil Pardo");
});
