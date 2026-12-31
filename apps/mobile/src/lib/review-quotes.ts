import type { Claim } from "@raices/shared";

export function reviewQuotes({
  quote,
  originalQuote,
  quoteOrigin,
}: Pick<Claim, "quote" | "originalQuote" | "quoteOrigin">) {
  // La API omite el texto original si es idéntico al actual.
  const saved = originalQuote?.trim() ? originalQuote : undefined;
  const label =
    quoteOrigin === "capture"
      ? "Cita original"
      : quoteOrigin === "baseline"
        ? "Cita conservada al migrar el archivo"
        : "Cita conservada";

  if (saved && saved !== quote) {
    return [
      { label, text: saved },
      { label: "Cita corregida", text: quote },
    ];
  }
  if (!quoteOrigin && !saved) {
    return [{ label: "Solo se dispone de la cita actual", text: quote }];
  }
  return [{ label, text: quote }];
}
