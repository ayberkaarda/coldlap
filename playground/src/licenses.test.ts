import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the licence file names every package of the page in its current version", () => {
  const manifest = JSON.parse(readFileSync("package.json", "utf-8")) as {
    dependencies: Record<string, string>;
  };
  const text = readFileSync("public/licenses.txt", "utf-8");
  for (const [name, version] of Object.entries(manifest.dependencies))
    expect(text).toContain(`\n${name} ${version} (`);
});
