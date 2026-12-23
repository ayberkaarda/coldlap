import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { button, draw, line, open, title, whole } from "./visitor.ts";

const LANGUAGES = {
  tr: {
    why: "Neden yavaş?",
    learn: "Nasıl öğrendi?",
    back: "Sürüşe dön",
    sensors: "Ne ölçüyor?",
    race: "Sen sür",
    endRace: "Sürüşü bırak",
    map: /^(Büyük haritada çiz|Kendi yolunu çiz)/,
    refused: "Bu yol olmadı",
    points: "Noktalarla düzelt",
    cancel: "Örnek yola dön",
    drawn: "Senin yolun",
  },
  en: {
    why: "Why slow?",
    learn: "How did it learn?",
    back: "Back to driving",
    sensors: "What it measures",
    race: "Your turn",
    endRace: "Stop driving",
    map: /^(Draw on the large map|Draw your own road)/,
    refused: "This road does not work",
    points: "Repair with points",
    cancel: "Back to the example",
    drawn: "Your road",
  },
} as const;

async function expectNoFindings(page: Page, view: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const findings = violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join()}`);
  expect(findings, view).toEqual([]);
}

for (const [language, names] of Object.entries(LANGUAGES)) {
  for (const [device, viewport] of [
    ["desktop", { width: 1440, height: 900 }],
    ["phone", { width: 390, height: 844 }],
  ] as const) {
    test(`no findings in any view, ${language}, ${device}`, async ({ page }) => {
      test.slow();
      await page.setViewportSize(viewport);
      await open(page);
      if (language === "en") await button(page, "English").click();
      await expectNoFindings(page, "ride");
      await button(page, names.sensors).click();
      await expectNoFindings(page, "sensors");
      await button(page, names.why).first().click();
      await expect(page.getByRole("slider")).toBeVisible();
      await expectNoFindings(page, "why");
      await button(page, names.learn).click();
      await expectNoFindings(page, "learn");
      await button(page, names.back).click();
      await button(page, names.race).click();
      await expectNoFindings(page, "race");
      await button(page, names.endRace).click();
      await button(page, names.sensors).click();
      await button(page, names.map).click();
      await expect(button(page, names.cancel)).toBeVisible();
      await expectNoFindings(page, "map");
      await draw(page, line(whole(page), { part: 0.6 }));
      await expect(title(page)).toHaveText(names.refused);
      await expectNoFindings(page, "refused");
      await button(page, names.points).click();
      await expectNoFindings(page, "points");
      await button(page, names.cancel).click();
      await button(page, names.map).click();
      await expect(button(page, names.cancel)).toBeVisible();
      await draw(page, line(whole(page)));
      await expect(title(page)).toHaveText(names.drawn, { timeout: 15_000 });
      await expect(button(page, names.race)).toBeEnabled();
      await expectNoFindings(page, "drawn");
    });
  }
}
