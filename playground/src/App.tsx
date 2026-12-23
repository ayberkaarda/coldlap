import { useEffect, useMemo, useState } from "react";
import { storedLocale, storeLocale, type Locale } from "./messages/index.ts";
import { siteSources } from "./state/sources.ts";
import { Playground } from "./state/playground.ts";
import { Page } from "./views/Page.tsx";
import { WordsContext } from "./views/words.ts";
import { words } from "./words/format.ts";

export function App() {
  const [locale, setLocale] = useState<Locale>(storedLocale);
  const [playground] = useState(() => new Playground(siteSources()));

  useEffect(() => {
    document.documentElement.lang = locale;
    storeLocale(locale);
  }, [locale]);

  const context = useMemo(
    () => ({
      ...words[locale],
      changeLocale: () => {
        setLocale(locale === "tr" ? "en" : "tr");
      },
    }),
    [locale],
  );

  return (
    <WordsContext value={context}>
      <Page playground={playground} />
    </WordsContext>
  );
}
