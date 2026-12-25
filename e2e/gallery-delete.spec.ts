import { expect, test } from "@playwright/test";
import sharp from "sharp";

test("owner can delete from the gallery; others see no button", async ({ page, browser }) => {
  const title = `gallery-delete-${Date.now()}`;
  const buffer = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#884422" } })
    .png()
    .toBuffer();
  const res = await page.request.post("/api/posts", {
    multipart: { title, visibility: "PUBLIC", files: { name: "a.png", mimeType: "image/png", buffer } },
  });
  expect(res.ok()).toBeTruthy();

  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto("/");
  await expect(stranger.locator("a", { hasText: title }).first()).toBeVisible();
  await expect(stranger.locator("a", { hasText: title }).getByTestId("card-delete")).toHaveCount(0);
  await page.goto("/");
  const card = page.locator("a", { hasText: title }).first();
  await card.getByTestId("card-delete").click();
  await card.getByRole("button", { name: "Delete forever" }).click();
  await expect(page.locator("a", { hasText: title })).toHaveCount(0);

  await page.reload();
  await expect(page.locator("a", { hasText: title })).toHaveCount(0);
});
