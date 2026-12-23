/** The list of files that the export wrote for this page. */

import { z } from "zod";

// The content security policy forbids the compiled validators that Zod would otherwise try.
z.config({ jitless: true });

const count = z.number().int().min(0).max(1e15);
const fileName = z.string().regex(/^[\w-]+\.(onnx|bin)$/);

const Site = z
  .object({
    format: z.literal(1),
    /** Unseen tracks on which every stage was tested. */
    tracks: z.number().int().min(1),
    stages: z
      .array(z.object({ file: fileName, decisions: count, finished: count }))
      .min(1)
      .max(200),
    examples: z.array(fileName).min(1).max(50),
  })
  .refine(({ stages, tracks }) => stages.every(({ finished }) => finished <= tracks))
  .refine(({ stages }) =>
    stages.every(({ decisions }, i) => i === 0 || decisions > (stages[i - 1]?.decisions ?? 0)),
  );

export type Site = z.infer<typeof Site>;
export type Stage = Site["stages"][number];

export const readSite = (json: unknown): Site => Site.parse(json);
