import { expect, test } from "vitest";
import { messages } from "./index.ts";

test("both languages are complete and use the same placeholders", () => {
  const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [key, text] of Object.entries(messages.tr)) {
    const other = messages.en[key as keyof typeof messages.en];
    expect(text.trim(), key).not.toBe("");
    expect(other.trim(), key).not.toBe("");
    expect(holes(other), key).toEqual(holes(text));
  }
});
