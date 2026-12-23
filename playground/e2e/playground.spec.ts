import { expect, test } from "@playwright/test";
import { button, draw, line, open, openMap, title, whole } from "./visitor.ts";

const seconds = (text: string | null) => Number(/([\d,]+) ?sn/.exec(text ?? "")?.[1]?.replace(",", "."));

test("drives an example at once, next to its reference", async ({ page }) => {
  await open(page);
  await expect(title(page)).toHaveText("Bu yolu ilk kez görüyor");
  await expect(page.getByText(/^Mavi araba hesaplanmış referans/)).toBeVisible();
  const time = page.getByText(/^[\d,]+ sn$/);
  const before = seconds(await time.textContent());
  await expect.poll(async () => seconds(await time.textContent())).not.toBe(before);
});

test("drives a road from the small drawing area, and its link opens the same road", async ({
  page,
  context,
}) => {
  await open(page);
  const pad = await page.getByRole("img", { name: /^Küçük çizim alanı/ }).boundingBox();
  if (pad === null) throw new Error("The drawing area is missing");
  await draw(page, line(pad));
  await expect(title(page)).toHaveText("Senin yolun", { timeout: 15_000 });
  await expect(page.getByText("Bu yol için hesaplanmış referans yok")).toBeVisible();
  const address = page.url();
  expect(address).toContain("#");
  await button(page, "Neden yavaş?").first().click();
  const lap = await page.getByText(/^Araba, turu/).textContent();

  const other = await context.newPage();
  await open(other, address);
  await expect(title(other)).toHaveText("Bağlantıdaki yol");
  await button(other, "Neden yavaş?").first().click();
  await expect(other.getByText(/^Araba, turu/)).toHaveText(lap ?? "");
});

test("takes a stroke that starts before the map has opened", async ({ page }) => {
  await open(page);
  await button(page, /^(Büyük haritada çiz|Kendi yolunu çiz)/).click();
  await draw(page, line(whole(page)));
  await expect(title(page)).toHaveText("Senin yolun", { timeout: 15_000 });
});

test("keeps a refused line, says why, and repairs it with points", async ({ page }) => {
  await open(page);
  await openMap(page);
  await draw(page, line(whole(page), { eight: true }));
  await expect(title(page)).toHaveText("Bu yol olmadı");
  await expect(page.getByText(/Yol burada kendine değiyor/)).toBeVisible();
  await draw(page, line(whole(page), { part: 0.6 }));
  await expect(page.getByText(/Tur kapanmadı/)).toBeVisible();
  expect(page.url()).not.toContain("#");
  await button(page, "Noktalarla düzelt").click();
  await expect(button(page, /^Nokta \d+/)).toHaveCount(14);
  await button(page, "Sür").click();
  await expect(title(page)).toHaveText("Senin yolun", { timeout: 15_000 });
  await button(page, "Örnek yol").click();
  await expect(title(page)).toHaveText("Bu yolu ilk kez görüyor");
  expect(page.url()).not.toContain("#");
});

test("draws, corrects and drives a road with the keyboard alone", async ({ page }) => {
  await open(page);
  const press = async (name: string) => {
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => document.activeElement?.textContent);
      if (focused === name) break;
    }
    await expect(button(page, name)).toBeFocused();
    await page.keyboard.press("Enter");
  };
  await press("Büyük haritada çiz");
  await expect(button(page, "Noktalarla çiz")).toBeFocused();
  await page.keyboard.press("Enter");
  const first = button(page, /^Nokta 1,/);
  await expect(first).toBeFocused();
  const before = await first.boundingBox();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("ArrowDown");
  const after = await first.boundingBox();
  expect((after?.x ?? 0) - (before?.x ?? 0)).toBeGreaterThan(10);
  expect((after?.y ?? 0) - (before?.y ?? 0)).toBeGreaterThan(3);
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("Senin yolun", { timeout: 15_000 });
  await expect(button(page, "Büyük haritada çiz")).toBeFocused();
});

test("keeps the focus on the chosen view", async ({ page }) => {
  await open(page);
  for (const name of ["Nasıl öğrendi?", "Neden yavaş?", "Sürüş"]) {
    const tab = page.getByRole("navigation").getByRole("button", { name, exact: true });
    await tab.focus();
    await page.keyboard.press("Enter");
    await expect(tab).toHaveAttribute("aria-current", "page");
    await expect(tab).toBeFocused();
  }
});

test("opens every example, and one more lap replaces the old one", async ({ page }) => {
  await open(page);
  const choice = page.getByRole("combobox", { name: "Örnek yollar" });
  const count = await choice.getByRole("option").count();
  const references = new Set<string | null>();
  for (let i = 0; i < count; i++) {
    await choice.selectOption(String(i));
    await expect(choice).toHaveValue(String(i));
    await expect(button(page, "Sen sür")).toBeEnabled();
    references.add(await page.getByText(/^Mavi araba hesaplanmış referans/).textContent());
  }
  expect(references.size).toBe(count);
});

test("opens an example and says so if the link cannot be read", async ({ page }) => {
  await open(page, "./#this-is-no-road");
  await expect(page.getByText(/Bağlantıdaki yol okunamadı/)).toBeVisible();
  await expect(title(page)).toHaveText("Bu yolu ilk kez görüyor");
});

test("shows every stage of the training on the same road", async ({ page }) => {
  await open(page);
  await button(page, "Nasıl öğrendi?").click();
  const slider = page.getByRole("slider", { name: "Eğitimin neresinden baksın?" });
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(title(page)).toHaveText("Eğitimsiz hali");
  await page.keyboard.press("ArrowRight");
  await expect(title(page)).toHaveText(/sürdükten sonra$/);
  await page.keyboard.press("End");
  const last = await slider.getAttribute("max");
  await expect(slider).toHaveValue(last ?? "");
  await expect(page.getByText("Bu deneme hazırlanıyor.")).toHaveCount(0, { timeout: 30_000 });
});

test("explains where the lap is slow", async ({ page }) => {
  await open(page);
  await button(page, "Neden yavaş?").last().click();
  const slider = page.getByRole("slider", { name: "Turun kaçıncı metresi" });
  const signs = page.locator("button.sign");
  await expect(signs.first()).toHaveAttribute("aria-pressed", "true");
  const before = await slider.inputValue();
  await signs.last().click();
  await expect(signs.last()).toHaveAttribute("aria-pressed", "true");
  expect(await slider.inputValue()).not.toBe(before);
  await slider.focus();
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("0");
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue("1");
  await expect(slider).toHaveAttribute("aria-valuetext", /^1\.\smetre, 1\.\sviraj/);
  await button(page, "Turu oynat").click();
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(3);
});

test("shows what the car measures", async ({ page }) => {
  await open(page);
  const toggle = button(page, "Ne ölçüyor?");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Önündeki boşluk")).toBeVisible();
  await expect(page.getByText(/^(gaz|fren) %\d+$|^boşta$/)).toBeVisible();
});

for (const width of [1280, 1440]) {
  test(`keeps the buttons of a drawn road in one line at ${String(width)} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    await openMap(page);
    await draw(page, line(whole(page)));
    await expect(title(page)).toHaveText("Senin yolun", { timeout: 15_000 });
    const row = page.locator(".wide-row").getByRole("button");
    const expectOneLine = async () => {
      const boxes = await row.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top));
      expect(boxes.length).toBeGreaterThanOrEqual(6);
      expect(new Set(boxes).size).toBe(1);
    };
    await expect(button(page, "Sen sür")).toBeEnabled();
    await expectOneLine();
    await button(page, "Ne ölçüyor?").click();
    await expectOneLine();
    await button(page, "Durdur").click();
    await expect(button(page, /^\+1 sn/)).toBeVisible();
    await expectOneLine();
    await button(page, "English").click();
    await expect(button(page, "What it measures")).toBeVisible();
    await expectOneLine();
    await button(page, "Resume").click();
    await expect(button(page, "Example")).toBeVisible();
    await expectOneLine();
  });
}

test("lets the visitor drive against the car", async ({ page }) => {
  await open(page);
  await button(page, "Sen sür").click();
  await expect(title(page)).toHaveText("Sıra sende");
  await page.keyboard.down("ArrowUp");
  await expect(title(page)).toHaveText("Sen sürüyorsun");
  // Without steering, the first bend is the end.
  await expect(title(page)).toHaveText("Yoldan çıktın", { timeout: 25_000 });
  await page.keyboard.up("ArrowUp");
  await button(page, "Baştan").click();
  await expect(title(page)).toHaveText("Sıra sende");
  await page.keyboard.press("Escape");
  await expect(title(page)).toHaveText("Bu yolu ilk kez görüyor");
});

test("offers to try again if the policy cannot be loaded", async ({ page }) => {
  await page.route("**/*.onnx", (route) => route.abort());
  await page.goto("./");
  await expect(page.getByRole("alert")).toContainText("Araba yüklenemedi", { timeout: 30_000 });
  await page.unroute("**/*.onnx");
  await button(page, "Yeniden dene").click();
  await expect(button(page, "Sen sür")).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test.describe("without motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("stands still and moves in steps", async ({ page }) => {
    await open(page);
    const time = page.getByText(/^[\d,]+ sn$/);
    const before = await time.textContent();
    await page.waitForTimeout(600);
    await expect(time).toHaveText(before ?? "");
    await button(page, /^\+1 sn/).click();
    expect(seconds(await time.textContent())).toBeCloseTo(seconds(before) + 1, 1);
    await button(page, /^−1 sn/).click();
    await expect(time).toHaveText(before ?? "");
    await openMap(page);
    await draw(page, line(whole(page)));
    await expect(page.getByText(/^Turu .* saniyede bitirdi/)).toBeVisible();
  });
});

test.describe("on a phone of 360 px", () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  test("keeps the figures below the text at every one of 14 stages", async ({ page }) => {
    const last = 13;
    let tracks = "";
    await page.route("**/site.json", async (route) => {
      const response = await route.fetch();
      const site = (await response.json()) as {
        tracks: number;
        stages: { decisions: number }[];
      };
      const { stages } = site;
      tracks = String(site.tracks);
      // The last stage has driven for 240 hours.
      site.stages = Array.from({ length: last + 1 }, (_, i) => {
        const from = Math.round((i / last) * (stages.length - 1));
        return { ...(stages[from] as object), decisions: Math.round((i / last) ** 3 * 17_280_000) };
      });
      await route.fulfill({ response, json: site });
    });
    await open(page);
    await button(page, "Nasıl öğrendi?").click();
    await expect(page.getByText("240 saat", { exact: true })).toBeVisible();
    const text = page.locator("h1 + p");
    const figures = page.locator(".figure");
    for (let stage = 0; stage <= last; stage++) {
      await page.getByRole("slider").fill(String(stage));
      await expect(text).toContainText(tracks, { timeout: 30_000 });
      const above = await text.boundingBox();
      const below = await figures.boundingBox();
      expect((below?.y ?? 0) - (above?.y ?? 0) - (above?.height ?? 0)).toBeGreaterThan(8);
    }
    await expect(title(page)).toHaveText("240 saat sürdükten sonra");
  });

  test("fits, and works with a finger", async ({ page }) => {
    await open(page);
    const fits = async () => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide).toBeLessThanOrEqual(360);
      for (const control of await page.locator("button:visible, input:visible").all()) {
        const box = await control.boundingBox();
        expect(box?.x ?? 0).toBeGreaterThanOrEqual(0);
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(361);
      }
    };
    await fits();
    await button(page, /^Kendi yolunu çiz/).tap();
    await expect(button(page, "Noktalarla çiz")).toBeVisible();
    await fits();
    await draw(page, line(whole(page)));
    await expect(title(page)).toHaveText("Senin yolun", { timeout: 15_000 });
    await fits();
    await button(page, "Neden yavaş?").first().tap();
    await expect(page.getByRole("slider")).toBeVisible();
    await fits();
    await button(page, "Nasıl öğrendi?").tap();
    await expect(page.getByRole("slider")).toBeVisible();
    await fits();
  });
});
