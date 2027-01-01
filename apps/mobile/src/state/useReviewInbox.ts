import { useMemo } from "react";
import { reviewInbox, reviewScope } from "../lib/review-inbox";
import { useLibrary } from "./LibraryProvider";
import { useDateDecisions } from "./useDateDecisions";

export function useReviewInbox(person = "", branch = false, enabled = true) {
  const { data, index, demo, deferrals } = useLibrary();
  const decisions = useDateDecisions(enabled);
  const tasks = useMemo(
    () =>
      enabled && !demo && deferrals.ids
        ? reviewInbox(data, deferrals.ids, decisions.rows)
        : [],
    [enabled, demo, data, deferrals.ids, decisions.rows],
  );
  const filtered = useMemo(() => {
    if (!person) return tasks;
    const ids = reviewScope(index.familyGraph, person, branch);
    return tasks.filter((t) => t.people.some((id) => ids.has(id)));
  }, [tasks, index, person, branch]);
  const pending = filtered.filter((t) => t.state === "pending").length;
  return { filtered, pending, decisions };
}
