/**
 * Reads the notes that the export put into an ONNX file.
 *
 * ONNX Runtime does not hand them out in the browser. An ONNX file is a protocol buffer, and the
 * notes are its field 14: messages with a key (field 1) and a value (field 2). Everything else is
 * skipped by its length. The file is untrusted, so every length is checked.
 */

const METADATA_FIELD = 14;
const VARINT = 0;
const FIXED64 = 1;
const BYTES = 2;
const FIXED32 = 5;

export class PolicyFileError extends Error {
  override name = "PolicyFileError";
}

class Reader {
  #at = 0;

  constructor(private readonly bytes: Uint8Array) {}

  get done(): boolean {
    return this.#at >= this.bytes.length;
  }

  varint(): number {
    let value = 0;
    // Seven groups of seven bits stay exact in a double. No length in a small file is larger.
    for (let shift = 0; shift < 49; shift += 7) {
      const byte = this.bytes[this.#at++];
      if (byte === undefined) break;
      value += (byte & 0x7f) * 2 ** shift;
      if (byte < 0x80) return value;
    }
    throw new PolicyFileError("The file is damaged");
  }

  take(length: number): Uint8Array {
    if (length > this.bytes.length - this.#at) throw new PolicyFileError("The file is damaged");
    const part = this.bytes.subarray(this.#at, this.#at + length);
    this.#at += length;
    return part;
  }

  /** Calls `found` for every field that has a length, and skips the others. */
  fields(found: (field: number, content: Uint8Array) => void): void {
    while (!this.done) {
      const tag = this.varint();
      const field = Math.floor(tag / 8);
      switch (tag % 8) {
        case VARINT:
          // A negative number takes ten bytes, more than `varint` accepts. Only skip it.
          this.#skipVarint();
          break;
        case FIXED64:
          this.take(8);
          break;
        case BYTES:
          found(field, this.take(this.varint()));
          break;
        case FIXED32:
          this.take(4);
          break;
        default:
          throw new PolicyFileError("The file is damaged");
      }
    }
  }

  #skipVarint(): void {
    for (let i = 0; i < 10; i++) {
      const [byte] = this.take(1);
      if (byte !== undefined && byte < 0x80) return;
    }
    throw new PolicyFileError("The file is damaged");
  }
}

export function readMetadata(file: Uint8Array): ReadonlyMap<string, string> {
  const text = new TextDecoder("utf-8", { fatal: true });
  const result = new Map<string, string>();
  new Reader(file).fields((field, content) => {
    if (field !== METADATA_FIELD) return;
    const pair = ["", ""];
    new Reader(content).fields((part, value) => {
      if (part !== 1 && part !== 2) return;
      try {
        pair[part - 1] = text.decode(value);
      } catch {
        throw new PolicyFileError("The file is damaged");
      }
    });
    const [key = "", value = ""] = pair;
    result.set(key, value);
  });
  return result;
}
