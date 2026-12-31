import { z } from "zod";
import type { Library } from "./index.ts";

export const collections = [
  "conversations",
  "documents",
  "people",
  "relationships",
] as const;
export type Collection = (typeof collections)[number];
export type LibraryItem<K extends Collection> = NonNullable<Library[K]>[number];
export type LibraryMeta = Omit<Library, Collection>;
export type LibraryChanges = {
  [K in Collection]?: {
    upsert: LibraryItem<K>[];
    deleted: string[];
    order?: string[];
  };
};
export type SyncReply =
  | { type: "full"; revision: string; data: Library }
  | { type: "unchanged"; revision: string }
  | {
      type: "delta";
      base: string;
      revision: string;
      changes: LibraryChanges;
      meta: LibraryMeta;
    };

const revision = z.string().uuid();
const ids = z.array(z.string().min(1).max(128)).max(100);
const repair = z.strictObject({
  conversations: ids.optional(),
  documents: ids.optional(),
  relationships: ids.optional(),
});
export type SyncRepair = z.infer<typeof repair>;
export const syncRequest = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("offline"),
    revision: revision.optional(),
    repair: repair.optional(),
  }),
  z.strictObject({ mode: z.literal("index") }),
  z.strictObject({
    mode: z.literal("detail"),
    revision,
    collection: z.enum(collections),
    ids: ids.min(1),
  }),
]);
export type SyncRequest = z.infer<typeof syncRequest>;
