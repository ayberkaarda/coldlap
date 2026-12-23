import { expect, test } from "@playwright/test";

const port = Number(process.env["PLAYGROUND_PORT"] ?? 4273) + 1;

test("this browser drives like the Python simulator", async ({ page, browserName }) => {
  await page.goto(`http://127.0.0.1:${String(port)}/`);
  const result = await page.evaluate(() => window.parity);
  expect(result.differences).toEqual([]);
  expect(result.actions).toBeLessThan(1e-5);
  expect(result.lap.endings).toEqual(["finished", "finished"]);
  expect(Math.abs(result.lap.browser - result.lap.python)).toBeLessThan(0.05);
  console.log(`${browserName}: ${result.millisecondsPerDecision.toFixed(3)} ms per decision`);
  expect(result.millisecondsPerDecision).toBeLessThan(2);
});
