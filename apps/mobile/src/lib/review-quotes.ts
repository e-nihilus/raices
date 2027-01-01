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

type SourceText = {
  text: string;
  originalText?: string;
  origin?: "capture" | "baseline";
};

// A stored claim can outlive its segment or the text it referred to.
// Never substitute the interpretation for a missing quotation.
export function verifiedQuotes(
  claim: Pick<Claim, "quote" | "originalQuote" | "quoteOrigin">,
  source?: SourceText,
) {
  if (!source)
    return {
      quotes: [],
      warning: "No se encuentra el fragmento vinculado a este dato.",
    };
  const original = source.originalText ?? source.text;
  const quotes = reviewQuotes({
    ...claim,
    quoteOrigin: claim.quoteOrigin ?? source.origin,
  });
  const verified = quotes.filter(
    ({ text }, i) =>
      !!text.trim() && (i === 0 ? original : source.text).includes(text),
  );
  const warning = !verified.length
    ? "No se ha podido localizar la cita en la fuente."
    : verified.length !== quotes.length
      ? "Una de las versiones de la cita no aparece en la fuente."
      : undefined;
  return { quotes: verified, warning };
}
