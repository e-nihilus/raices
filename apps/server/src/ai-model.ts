const tasks = {
  extraction: ["EXTRACTION_MODEL", "medium"],
  document: ["DOCUMENT_MODEL", "high"],
  verification: ["VERIFICATION_MODEL", "high"],
  summary: ["SUMMARY_MODEL", "low"],
  live: ["LIVE_TREE_MODEL", "low"],
  review: ["REVIEW_MODEL", "low"],
  interview: ["INTERVIEW_MODEL", "low"],
  search: ["SOURCE_SEARCH_MODEL", "low"],
} as const;

export function aiSettings(task: keyof typeof tasks) {
  const [variable, effort] = tasks[task];
  const configured = process.env[variable]?.trim();
  // Existing Railway deployments may still pin the retired default alias.
  const model =
    !configured || configured === "gpt-4.1-mini" ? "gpt-6-luna" : configured;
  return {
    model,
    store: false as const,
    ...(model.startsWith("gpt-6-luna") ? { reasoning: { effort } } : {}),
  };
}
