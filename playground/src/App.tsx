import { useEffect, useState } from "react";
import { messages, storedLocale, storeLocale, type Locale } from "./messages/index.ts";

const LOCALES: readonly Locale[] = ["tr", "en"];

export function App() {
  const [locale, setLocale] = useState<Locale>(storedLocale);
  const text = messages[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
    storeLocale(locale);
  }, [locale]);

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-bold">{text.name}</h1>
      <p className="mt-4 text-lg">{text.summary}</p>
      <p className="mt-2">{text.stage}</p>
      <div role="group" aria-label={text.language} className="mt-8 flex gap-2">
        {LOCALES.map((code) => (
          <button
            key={code}
            type="button"
            lang={code}
            aria-pressed={code === locale}
            onClick={() => {
              setLocale(code);
            }}
            className="h-11 rounded border-2 border-ink px-4 font-semibold aria-pressed:bg-ink aria-pressed:text-salt"
          >
            {code === "tr" ? "Türkçe" : "English"}
          </button>
        ))}
      </div>
    </main>
  );
}
