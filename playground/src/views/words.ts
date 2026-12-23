import { createContext, use } from "react";
import { words, type Words } from "../words/format.ts";

export interface PageWords extends Words {
  readonly changeLocale: () => void;
}

export const WordsContext = createContext<PageWords>({
  ...words.tr,
  changeLocale: () => undefined,
});

/** Texts and number formats of the chosen language. */
export const useWords = (): PageWords => use(WordsContext);
