import type { Library } from "@raices/shared";
import { answerQuestions } from "./archive-answer";
import { words } from "./archive-intent";
import type { Source } from "./archive-search";
import type { LibraryIndex } from "./library-index";
import { familyGroups } from "./tree-views";

export type ArchiveResponse = ReturnType<typeof answerQuestions>[number] & {
  tree?: {
    personId: string;
    relatives: { id: string; inferred: boolean; description: string }[];
  };
};

// Only an explicit tree request can bypass literal retrieval. Recording and
// scoped questions continue to require their own original passages.
export function archiveResponses(
  data: Library,
  index: LibraryIndex,
  input: string,
  picked: Record<number, string> = {},
): ArchiveResponse[] {
  if (!input.trim()) return [];
  const match = words(input).match(
    /^que familiares tiene (.+) en el arbol(?: familiar)?$/,
  );
  if (!match)
    return answerQuestions(
      {
        ...data,
        conversations: data.conversations.filter(
          (c) => c.media?.policy !== "exclude",
        ),
        documents: data.documents?.filter((d) => d.media?.policy !== "exclude"),
      },
      input,
      picked,
    );
  const choices = data.people.filter((p) =>
    [p.name, ...p.aliases].some((n) => words(n) === match[1]),
  );
  const target =
    choices.length === 1 ? choices[0] : choices.find((p) => p.id === picked[0]);
  if (!target)
    return [
      choices.length
        ? {
            choices,
            text: "Hay varias fichas con ese nombre. Elige una para consultar el árbol.",
            sources: [],
          }
        : {
            text: "No encuentro esa ficha. Prueba con el nombre completo o un alias.",
            sources: [],
          },
    ];
  const groups = familyGroups(data.people, index, target.id);
  const relatives = [...groups]
    .filter(([id]) => index.people.has(id))
    .map(([id, links]) => {
      if (links.length)
        return {
          id,
          inferred: false,
          description: links
            .map((link) =>
              [
                index.people.get(link.fromId)?.name,
                link.type,
                index.people.get(link.toId)?.name,
              ].join(" · "),
            )
            .join(" / "),
        };
      const parents = index.familyGraph.parentsByChild;
      const shared = [...(parents.get(target.id) ?? [])]
        .filter((parent) => parents.get(id)?.has(parent))
        .map((parent) => index.personName(parent));
      return {
        id,
        inferred: true,
        description: shared.length
          ? "Ambas fichas comparten progenitor en el árbol (" +
            shared.join(" y ") +
            "). El parentesco entre ellas está por confirmar."
          : "El árbol conecta las fichas a través de otros vínculos. Revisa el recorrido para comprobarlo.",
      };
    });
  const name = index.personName(target.id);
  return [
    {
      text: relatives.length
        ? "Familia de " + name
        : "No hay vínculos registrados para " + name + ".",
      tree: { personId: target.id, relatives },
      sources: [],
    },
  ];
}

export function sourceNote(s: Source) {
  const notes: string[] = [];
  if (s.disputed)
    notes.push(
      "Hay información contradictoria. Compara las versiones antes de elegir una.",
    );
  if (s.hypothesis) notes.push("Es una hipótesis que necesita más pruebas.");
  if (s.inferred)
    notes.push(
      "Es una deducción a partir de la fuente. La cita no necesariamente lo afirma.",
    );
  if (s.approximate) notes.push("El dato es aproximado.");
  if (s.pending) notes.push("La familia aún debe revisar este dato.");
  if (s.qualified && !notes.length)
    notes.push("La interpretación o su respaldo necesitan revisión.");
  return notes.join(" ");
}

export function responseOrigin(answer: ArchiveResponse) {
  if (answer.tree) return "Árbol familiar";
  if (answer.choices) return "Identidad por aclarar";
  if (!answer.sources.length) return "Sin evidencia suficiente";
  const origins = new Set(
    answer.sources.map((s) => (s.document ? "Documento" : "Conversación")),
  );
  return [...origins].join(" · ");
}
