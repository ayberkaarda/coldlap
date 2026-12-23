/** A policy file, checked and ready to decide. */

import type { InferenceSession, Tensor as OrtTensor } from "onnxruntime-web/wasm";
import { z } from "zod";
import { INPUTS } from "../sim/car.ts";
import { PolicyFileError, readMetadata } from "./metadata.ts";

const FORMAT = "1";
const MAX_BYTES = 1_000_000;

const jsonNames = z
  .string()
  .max(5000)
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue({ code: "custom", message: "not JSON" });
      return z.NEVER;
    }
  })
  .pipe(z.array(z.string()));

const Notes = z.object({
  format: z.literal(FORMAT),
  inputs: jsonNames,
  outputs: jsonNames,
  decisions: z.string().regex(/^\d{1,15}$/).transform(Number),
  seed: z.string().regex(/^\d{1,15}$/).transform(Number),
  commit: z.string().max(40),
});

export type PolicyNotes = z.infer<typeof Notes>;

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((name, i) => name === b[i]);

/** Checks that this version of the page can use the file. Throws `PolicyFileError` if not. */
export function checkPolicyFile(file: Uint8Array): PolicyNotes {
  if (file.length > MAX_BYTES) throw new PolicyFileError("The file is too large for a policy");
  const metadata = readMetadata(file);
  const notes = Notes.safeParse(
    Object.fromEntries(
      Object.keys(Notes.shape).map((name) => [name, metadata.get(`coldlap.${name}`)]),
    ),
  );
  if (!notes.success) throw new PolicyFileError("The file is not a policy of this version");
  if (!same(notes.data.inputs, INPUTS) || !same(notes.data.outputs, ["steering", "pedal"])) {
    throw new PolicyFileError("The policy expects other inputs than this page provides");
  }
  return notes.data;
}

/** The part of ONNX Runtime that is used here. Tests in Node.js pass their own. */
export interface Runtime {
  InferenceSession: {
    create(file: Uint8Array, options?: InferenceSession.SessionOptions): Promise<InferenceSession>;
  };
  Tensor: new (type: "float32", data: Float32Array, dims: readonly number[]) => OrtTensor;
}

export class Policy {
  private constructor(
    readonly notes: PolicyNotes,
    private readonly session: InferenceSession,
    private readonly runtime: Runtime,
  ) {}

  static async load(runtime: Runtime, file: Uint8Array): Promise<Policy> {
    const notes = checkPolicyFile(file);
    const session = await runtime.InferenceSession.create(file, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
    });
    return new Policy(notes, session, runtime);
  }

  /** Steering and pedal for each row of observations. */
  async decide(observations: Float32Array): Promise<Float32Array> {
    const rows = observations.length / INPUTS.length;
    const input = new this.runtime.Tensor("float32", observations, [rows, INPUTS.length]);
    const { action } = await this.session.run({ observation: input });
    if (!(action?.data instanceof Float32Array) || action.data.length !== 2 * rows) {
      throw new PolicyFileError("The policy gave no usable action");
    }
    return action.data;
  }
}
