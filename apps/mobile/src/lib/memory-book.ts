import {
  bookKey as keyOf,
  bookPieces as allowed,
  personPieces,
  linkedPeople,
  type LifeStory,
  certaintyLabels,
  formatTime,
  photo,
  type Library,
  type Piece,
} from "@raices/shared";
import { displayDate, timeline } from "./timeline";

export const types = {
  story: "Historias",
  photo: "Fotografías",
  document: "Documentos",
  person: "Personas",
};
export type BookChoice = {
  key: string;
  kind: keyof typeof types;
  label: string;
  detail: string;
  blocked?: string;
  permission?: {
    kind: "audio" | "document";
    id: string;
    revision: number | null;
  };
};
export type Selection = {
  keys: string[];
  title: string;
  auto?: { personId: string; story: LifeStory };
};
export const changedBook =
  "El contenido o los permisos han cambiado. Revisa la selección y prepara otra vista previa.";
const kindOf = (p: Piece) =>
  "segments" in p ? "story" : photo(p) ? "photo" : "document";
export function bookChoices(
  data: Library,
  keys: readonly string[],
  includePending = false,
) {
  const parts = includePending
    ? [...data.conversations, ...(data.documents ?? [])].filter(
        (p) => p.status === "ready" && !("segments" in p && p.demo),
      )
    : allowed(data);
  const selected = new Set(keys);
  const linked = new Map<string, string[]>();
  for (const p of parts) {
    if (
      !selected.has(keyOf(p)) ||
      p.media?.policy === "exclude" ||
      (p.media?.policy === "archive" && !p.media.canEdit)
    )
      continue;
    for (const id of linkedPeople(p)) {
      const titles = linked.get(id) ?? [];
      titles.push(p.title);
      linked.set(id, titles);
    }
  }
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const choices: BookChoice[] = parts.map((p) => ({
    key: keyOf(p),
    kind: kindOf(p),
    label: p.title,
    ...(p.media?.policy === "include"
      ? {}
      : p.media?.policy === "exclude"
        ? { blocked: "Excluido de perfiles y exportaciones" }
        : p.media?.canEdit === false
          ? { blocked: "Solo el responsable puede autorizarlo" }
          : {
              permission: {
                kind:
                  "segments" in p ? ("audio" as const) : ("document" as const),
                id: p.id,
                revision: p.media?.revision ?? null,
              },
            }),
    detail: [
      p.createdAt.slice(0, 10),
      ...linkedPeople(p).map((id) => names.get(id)),
    ]
      .filter(Boolean)
      .join(" · "),
  }));
  for (const p of data.people)
    if (linked.has(p.id))
      choices.push({
        key: "person:" + p.id,
        kind: "person",
        label: p.name,
        detail: linked.get(p.id)!.join(" · "),
      });
  return choices;
}

export type Block = {
  kind: "heading" | "date" | "body" | "quote" | "credit" | "photo";
  text: string;
  image?: string;
  target?: number;
};
export type Book = {
  title: string;
  names: string[];
  chapters: {
    title: string;
    category: string;
    blocks: Block[];
    narrative?: boolean;
    number?: number;
  }[];
  revisions: [string, number][];
};
export function buildBook(data: Library, selection: Selection): Book {
  const parts = new Map(allowed(data).map((p) => [keyOf(p), p]));
  const auto = selection.auto;
  if (
    auto &&
    JSON.stringify(personPieces(data, auto.personId).map(keyOf)) !==
      JSON.stringify(auto.story.keys)
  )
    throw Error(changedBook);
  const chosen = new Set(
    auto ? [...auto.story.keys, "person:" + auto.personId] : selection.keys,
  );
  const keys = [...chosen];
  const picked = keys.flatMap((k) => parts.get(k) ?? []);
  if (!picked.length)
    throw Error("Elige al menos una historia, fotografía o documento.");
  const linked = new Set(picked.flatMap(linkedPeople));
  if (auto) linked.add(auto.personId);
  const people = data.people.filter(
    (p) => linked.has(p.id) && chosen.has("person:" + p.id),
  );
  if (picked.length + people.length !== keys.length) throw Error(changedBook);
  const chapters: Book["chapters"] = [];
  const selected: Library = { people, conversations: [], documents: [] };
  const refs = new Map<string, number>();

  for (const [i, p] of picked.entries()) {
    if ("segments" in p) selected.conversations.push(p);
    else selected.documents!.push(p);
    refs.set(("segments" in p ? "a" : "d") + p.id, i);
  }
  if (auto) {
    for (const [index, chapter] of auto.story.chapters.entries()) {
      const blocks: Block[] = [];
      for (const paragraph of chapter.paragraphs) {
        blocks.push({ kind: "body", text: paragraph.text });
        for (const citation of paragraph.citations) {
          const target = citation.source - 1;
          if (!picked[target]) throw Error(changedBook);
          blocks.push({
            kind: "credit",
            target,
            text: `Fuente ${citation.source} · ${picked[target].title} · «${citation.quote}»`,
          });
        }
      }
      chapters.push({
        title: chapter.title,
        category: "Biografía con IA · Capítulo " + (index + 1),
        blocks,
        narrative: true,
      });
    }
  }
  const dates: Block[] = [];
  for (const e of timeline(selected)) {
    const target = refs.get((e.document ? "d" : "a") + e.source)!;
    const source = picked[target];
    dates.push({ kind: "date", text: displayDate(e) + " · " + e.description });
    dates.push({
      kind: "credit",
      text:
        e.conflict || e.alternatives.length
          ? "Versiones diferentes"
          : certaintyLabels[e.certainty],
    });
    for (const c of e.citations) {
      dates.push({ kind: "quote", text: c.quote });
      dates.push({
        kind: "credit",
        target,
        text: [
          target + 1 + ". " + e.title,
          c.start != null &&
            "segments" in source &&
            source.audioAvailable !== false &&
            "Audio · " + formatTime(c.start),
          c.revised && "Cita original con cambios posteriores",
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }
  }
  if (dates.length)
    chapters.push({
      title: "Cronología",
      category: "Fechas y fuentes",
      blocks: dates,
    });
  for (const [position, p] of picked.entries()) {
    const blocks: Block[] = [];
    const names = people
      .filter((q) => linkedPeople(p).includes(q.id))
      .map((q) => q.name);
    if (names.length) blocks.push({ kind: "credit", text: names.join(" · ") });
    if ("segments" in p) {
      const audio = p.audioAvailable !== false;
      if (!audio) blocks.push({ kind: "credit", text: "Solo transcripción" });
      if (p.summary.trim())
        blocks.push(
          { kind: "heading", text: "Resumen" },
          { kind: "body", text: p.summary },
        );
      if (p.segments.length)
        blocks.push({ kind: "heading", text: "Transcripción" });
      for (const seg of p.segments) {
        if (!seg.text.trim()) continue;
        const mark = [
          audio && "Audio · " + formatTime(seg.start),
          seg.originalText != null && "Texto corregido",
        ]
          .filter(Boolean)
          .join(" · ");
        if (mark) blocks.push({ kind: "credit", text: mark });
        blocks.push({ kind: "body", text: seg.text });
      }
      if (!p.segments.length && !p.summary.trim())
        blocks.push({
          kind: "credit",
          text: audio
            ? "Duración del audio · " + formatTime(p.duration)
            : "Sin transcripción disponible",
        });
    } else if (photo(p)) {
      blocks.push({ kind: "photo", text: p.title, image: p.id });
      if (p.approximateDate)
        blocks.push({
          kind: "credit",
          text: "Fecha aproximada · " + p.approximateDate,
        });
    } else {
      if (p.author) blocks.push({ kind: "credit", text: p.author });
      if (p.originalText != null)
        blocks.push({ kind: "credit", text: "Lectura corregida" });
      blocks.push({
        kind: "body",
        text: p.text.trim() || "Documento sin texto disponible.",
      });
    }
    chapters.push({
      title: p.title,
      category:
        position +
        1 +
        " · " +
        { story: "Historia", document: "Documento", photo: "Fotografía" }[
          kindOf(p)
        ],
      number: position + 1,
      blocks,
    });
  }
  return {
    title:
      selection.title.trim() ||
      (auto ? "La vida de " + people[0].name : "Libro de recuerdos"),
    names: people.map((p) => p.name),
    chapters,
    revisions: picked.map((p) => [keyOf(p), p.media!.revision]),
  };
}

export function validateBook(book: Book, data: Library, selection: Selection) {
  if (JSON.stringify(buildBook(data, selection)) !== JSON.stringify(book))
    throw Error(changedBook);
}
const escapeText = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export function validPhoto(uri: string) {
  return /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(uri);
}
export function bookHtml(book: Book, images: ReadonlyMap<string, string>) {
  const title = escapeText(book.title);
  function render(b: Block) {
    const text = escapeText(b.text);
    switch (b.kind) {
      case "heading":
      case "date":
        return "<h3>" + text + "</h3>";
      case "quote":
        return "<blockquote>«" + text + "»</blockquote>";
      case "credit":
        return (
          '<p class="credit">' +
          (b.target != null
            ? '<a href="#piece-' + b.target + '">' + text + "</a>"
            : text) +
          "</p>"
        );
      case "photo": {
        const url = images.get(b.image!);
        if (!url || !validPhoto(url))
          throw Error("Falta una fotografía autorizada.");
        return '<figure><img alt="' + text + '" src="' + url + '"></figure>';
      }
      default:
        return "<p>" + text + "</p>";
    }
  }

  const chapters = book.chapters.map((c, index) => {
    const id = c.narrative
      ? "chapter-" + index
      : c.number == null
        ? "dates"
        : "piece-" + (c.number - 1);
    return {
      id,
      title: escapeText(c.title),
      category: escapeText(c.category),
      content: c.blocks.map(render).join(""),
    };
  });
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:auto;max-width:43rem;padding:clamp(1rem,5vw,3rem);background:#faf8f1;color:#203b34;font:1.2rem/1.65 Georgia,serif;overflow-wrap:anywhere}
header{border-block:3px double #236552;text-align:center;padding:3rem 0}h1,h2,h3{line-height:1.18;break-after:avoid;text-wrap:balance}h1{font-size:clamp(2rem,7vw,3.8rem)}h2{font-size:2rem}a{color:#155a49;text-underline-offset:.2em}
section,nav{padding:2rem 0;border-bottom:1px solid #96b1a3}p,blockquote{white-space:pre-wrap;orphans:3;widows:3}blockquote{margin:1rem 0;border-left:.18rem solid #a87b49;padding-left:1rem;font-style:italic;break-after:avoid}
.credit,small,nav{font:1rem/1.55 system-ui,sans-serif;color:#456056}small{letter-spacing:.08em;text-transform:uppercase}figure{margin:1rem 0;text-align:center;break-inside:avoid}img{max-width:100%;height:auto;max-height:65vh;object-fit:contain}
@page{margin:20mm}@media print{body{background:white;padding:0;max-width:none;font-size:13pt}section{break-before:page}a{text-decoration:none}.credit,small,nav{font-size:11pt}}
</style></head><body><header><small>Origins · Memoria familiar</small><h1>${title}</h1><p>${book.names.map(escapeText).join(" · ")}</p></header>
<nav aria-label="Índice"><h2>Índice</h2><ol>${chapters
    .map((c) => '<li><a href="#' + c.id + '">' + c.title + "</a></li>")
    .join("")}</ol></nav>
<main>${chapters.map((c) => '<section id="' + c.id + '"><small>' + c.category + "</small><h2>" + c.title + "</h2>" + c.content + "</section>").join("")}</main></body></html>`;
}
