import { cleanup } from "./cleanup-device";
import { planPrefix } from "./local-cleanup";
import { readPrivate, removePrivate } from "./private-store";
import type { InterviewPlan } from "./interview-plan";

const key = (owner: string, id: string) => planPrefix(owner) + id;
export function storePlan(owner: string, id: string, plan: InterviewPlan) {
  return cleanup.write(owner, key(owner, id), JSON.stringify(plan));
}
export function removePlan(owner: string, id: string) {
  return removePrivate(key(owner, id));
}
export async function readPlan(
  owner: string,
  id: string,
): Promise<InterviewPlan | undefined> {
  const raw = await readPrivate(key(owner, id));
  if (!raw) return;
  const plan: InterviewPlan = JSON.parse(raw);
  if (
    !plan?.personId ||
    !Array.isArray(plan.items) ||
    !plan.items.every(
      (i) => typeof i?.text === "string" && typeof i.topic === "string",
    )
  )
    throw Error("Preparación no válida");
  return plan;
}
