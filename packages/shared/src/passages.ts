import { z } from "zod";
export const passageSchema = z
  .object({
    page: z.number().int().min(1).max(99999),
    zone: z.string().trim().min(1).max(140),
    quote: z.string().trim().min(1).max(2000),
  })
  .strict();
export type Passage = z.infer<typeof passageSchema>;
export const passageEdit = z
  .object({
    revision: z.number().int().nonnegative(),
    passages: z.array(passageSchema).max(12),
  })
  .strict();
