/** What a visitor does with the page, for all the tests. */

import { expect, type Page } from "@playwright/test";

export type Line = readonly (readonly [x: number, y: number])[];

interface Shape {
  readonly part?: number;
  readonly eight?: boolean;
}

/** A line around the middle of a box: a lap, a part of one, or an eight that crosses itself. */
export function line(
  box: { x: number; y: number; width: number; height: number },
  { part = 1, eight = false }: Shape = {},
): Line {
  const steps = 70;
  return Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * 2 * Math.PI * part;
    const size = 1 + 0.16 * Math.sin(3 * angle);
    const [x, y] = eight
      ? [Math.sin(angle + 1), Math.sin(2 * angle + 2)]
      : [size * Math.cos(angle), size * Math.sin(angle)];
    return [box.x + box.width * (0.5 + 0.33 * x), box.y + box.height * (0.5 + 0.28 * y)] as const;
  });
}

export async function draw(page: Page, points: Line): Promise<void> {
  const [first, ...rest] = points;
  if (first === undefined) return;
  await page.mouse.move(...first);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(...point);
  await page.mouse.up();
}

/** The whole page as a box. */
export function whole(page: Page) {
  const size = page.viewportSize();
  if (size === null) throw new Error("The page has no fixed size");
  return { x: 0, y: 0, ...size };
}

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

export const title = (page: Page) => page.getByRole("heading", { level: 1 });

/** Opens the page and waits for the first lap of the red car. */
export async function open(page: Page, path = "./"): Promise<void> {
  await page.goto(path);
  await expect(button(page, "Sen sür")).toBeEnabled({ timeout: 30_000 });
}

export async function openMap(page: Page): Promise<void> {
  await button(page, /^(Büyük haritada çiz|Kendi yolunu çiz)/).click();
  await expect(button(page, "Noktalarla çiz")).toBeVisible();
}
