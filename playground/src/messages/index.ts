import { en } from "./en.ts";
import { tr } from "./tr.ts";

export type Messages = Readonly<Record<keyof typeof tr, string>>;
export type Locale = "tr" | "en";

export const messages: Readonly<Record<Locale, Messages>> = { tr, en };

const KEY = "direksiyon.locale";

/** The stored choice, or Turkish. Storage can be blocked by the browser. */
export function storedLocale(): Locale {
  try {
    return localStorage.getItem(KEY) === "en" ? "en" : "tr";
  } catch {
    return "tr";
  }
}

export function storeLocale(locale: Locale): void {
  try {
    localStorage.setItem(KEY, locale);
  } catch {
    // The choice then lasts until the page is closed.
  }
}
