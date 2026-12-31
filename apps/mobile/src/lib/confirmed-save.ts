import type { Library } from "@raices/shared";

export type ConfirmedSave =
  | { kind: "interview" | "document" | "review"; id: string }
  | { kind: "correction" };

export function includesSave(data: Library, save: ConfirmedSave) {
  switch (save.kind) {
    case "interview":
      return data.conversations.some((c) => c.id === save.id);
    case "document":
      return data.documents?.some((d) => d.id === save.id) ?? false;
    case "review":
      return data.conversations.some((c) =>
        c.claims.some(
          (claim) => claim.id === save.id && claim.certainty === "confirmed",
        ),
      );
    case "correction":
      // Las correcciones también pueden eliminar datos o deshacer una versión.
      return true;
  }
}

// Solo se invoca tras la confirmación del servidor. Reintentar no requiere el
// formulario, el audio ni la petición que realizó la escritura.
export async function syncConfirmedSave(
  save: ConfirmedSave,
  read: () => Promise<Library | undefined>,
) {
  try {
    const data = await read();
    return !!data && includesSave(data, save);
  } catch {
    return false;
  }
}
