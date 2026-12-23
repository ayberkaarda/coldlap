/** Numbers and texts in the chosen language. */

import { messages, type Locale, type Messages } from "../messages/index.ts";

export interface Words {
  readonly locale: Locale;
  readonly text: Messages;
  /** A number with a fixed count of digits after the decimal sign. */
  readonly number: (value: number, digits?: number) => string;
  /** The same with a plus or minus sign. */
  readonly signed: (value: number, digits?: number) => string;
}

const TAGS: Readonly<Record<Locale, string>> = { tr: "tr-TR", en: "en-GB" };

function createWords(locale: Locale): Words {
  const formats = new Map<number, Intl.NumberFormat>();
  const number = (value: number, digits = 0) => {
    let format = formats.get(digits);
    if (format === undefined) {
      format = new Intl.NumberFormat(TAGS[locale], {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
      formats.set(digits, format);
    }
    // Adding 0 turns a negative zero into a plain one.
    return format.format(Number(value.toFixed(digits)) + 0).replace("-", "−");
  };
  return {
    locale,
    text: messages[locale],
    number,
    signed: (value, digits = 0) => (Number(value.toFixed(digits)) < 0 ? "" : "+") + number(value, digits),
  };
}

export const words: Readonly<Record<Locale, Words>> = {
  tr: createWords("tr"),
  en: createWords("en"),
};

/** Puts values into the `{places}` of a message. */
export function fill(message: string, values: Readonly<Record<string, string>>): string {
  return message.replace(/\{(\w+)\}/g, (place, name: string) => values[name] ?? place);
}
