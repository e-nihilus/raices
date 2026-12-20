// Aggregate observations only. Never include a transcript, name or recording.
import { readFileSync } from "node:fs";
import { z } from "zod";
const count = z.number().int().nonnegative();
const schema = z
  .array(
    z
      .object({
        mode: z.enum(["turnos", "natural"]),
        completed: z.boolean(),
        unassisted: z.boolean(),
        ease: z.number().int().min(1).max(5),
        interruptions: count,
        checked: count,
        correct: count,
        usd: z.number().nonnegative().nullable(),
      })
      .strict()
      .refine((s) => s.correct <= s.checked),
  )
  .min(1);
const demo = [
  {
    mode: "turnos",
    completed: true,
    unassisted: false,
    ease: 3,
    interruptions: 0,
    checked: 5,
    correct: 4,
    usd: 0.25,
  },
  {
    mode: "natural",
    completed: true,
    unassisted: true,
    ease: 4,
    interruptions: 1,
    checked: 5,
    correct: 4,
    usd: 0.25,
  },
];
const file = process.argv[2];
if (!file) throw Error("Indica un JSON o --ejemplo");
const data = schema.safeParse(
  file === "--ejemplo" ? demo : JSON.parse(readFileSync(file, "utf8")),
);
if (!data.success)
  throw Error("Muestra no válida. Revisa los campos y recuentos.");
if (file === "--ejemplo")
  console.log("Solo datos inventados para comprobar la calculadora");
for (const mode of ["turnos", "natural"]) {
  const rows = data.data.filter((s) => s.mode === mode);
  if (!rows.length) continue;
  const total = (key) => rows.reduce((n, s) => n + (s[key] ?? 0), 0);
  const completed = rows.filter((s) => s.completed).length;
  console.log(
    JSON.stringify({
      mode,
      sessions: rows.length,
      completed,
      unassisted: rows.filter((s) => s.unassisted && s.completed).length,
      ease: total("ease") / rows.length,
      interruptions: total("interruptions"),
      checked: total("checked"),
      correct: total("correct"),
      usdPerCompleted:
        completed && rows.every((s) => s.usd !== null)
          ? total("usd") / completed
          : null,
    }),
  );
}
