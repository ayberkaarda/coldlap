import { useEffect, useState } from "react";
import { useWords } from "./words.ts";

const SHOWN_FOR = 4000;

/** Copies the address, which holds the whole road after the `#`. */
export function ShareButton() {
  const { text } = useWords();
  const [result, setResult] = useState<"copied" | "blocked" | null>(null);

  useEffect(() => {
    if (result === null) return;
    const timer = setTimeout(() => {
      setResult(null);
    }, SHOWN_FOR);
    return () => {
      clearTimeout(timer);
    };
  }, [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setResult("copied");
    } catch {
      setResult("blocked");
    }
  };

  return (
    <>
      <button
        type="button"
        className="button button-quiet"
        onClick={() => {
          void copy();
        }}
      >
        {text.share}
      </button>
      <Notice>
        {result === null ? null : result === "copied" ? text.shareCopied : text.shareInAddress}
      </Notice>
    </>
  );
}

/** A short message over the picture. The empty region stays, so that readers announce the text. */
export function Notice({ children }: { readonly children: string | null }) {
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-1/3 z-10 grid justify-center px-4"
    >
      {children !== null && (
        <p className="rounded bg-ink px-4 py-2.5 text-[16px]/[22px] font-semibold text-white">
          {children}
        </p>
      )}
    </div>
  );
}
