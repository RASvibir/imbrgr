import { test, expect, type Page } from "@playwright/test";
import { findInternalConsumerCopy } from "../src/lib/consumer-copy-denylist";

const PUBLIC_ROUTES = [
  "/",
  "/hot",
  "/studio",
  "/studio?tab=video",
  "/upload",
  "/library",
  "/tags",
  "/search",
  "/tools",
  "/tools/gif",
  "/tools/collage",
  "/tools/filters",
  "/settings/manual",
];

// User- and AI-generated content (post titles, from prompts or uploads) is free text we
// don't control and can legitimately contain words that overlap with our internal denylist
// (e.g. an AI prompt's "sharp focus" vs. the `sharp` image library). This checks our own
// authored UI copy for accidental internal leaks, so user content is excluded from the scan.
//
// This must read `.innerText` on the *live, attached* body (hiding post titles in place),
// not on a detached clone: innerText's visibility rules (which correctly exclude <script>
// payloads such as Next.js's embedded RSC/flight JSON) only apply to rendered, attached
// nodes -- a detached clone has no layout and can leak non-visible script content instead.
async function getConsumerCopyText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const titles = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="post-title"]'));
    const prevDisplay = titles.map((el) => el.style.display);
    titles.forEach((el) => {
      el.style.display = "none";
    });
    const text = document.body.innerText;
    titles.forEach((el, i) => {
      el.style.display = prevDisplay[i];
    });
    return text;
  });
}

async function expectCleanPage(page: Page, path: string) {
  const res = await page.goto(path);
  expect(res?.status(), `status for ${path}`).toBeLessThan(500);
  const text = await getConsumerCopyText(page);
  const hit = findInternalConsumerCopy(text);
  expect(hit, `internal term "${hit}" on ${path}`).toBeNull();
}

async function signInE2E(page: Page) {
  await page.goto("/auth/signin");
  await page.getByPlaceholder(/email/i).fill("e2euser@imbrgr.test");
  await page.getByPlaceholder(/password/i).fill("password12345");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.includes("/auth/signin"), { timeout: 15000 });
}

test.describe("consumer-facing copy", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const route of PUBLIC_ROUTES) {
    test(`public route ${route} has no internal wording`, async ({ page }) => {
      await expectCleanPage(page, route);
    });
  }

  test("404 page has no internal wording", async ({ page }) => {
    const missing = await page.goto("/this-route-is-not-on-the-menu");
    expect(missing?.status()).toBe(404);
    const text = await getConsumerCopyText(page);
    expect(findInternalConsumerCopy(text)).toBeNull();
  });

  test.describe("signed in", () => {
    test.beforeEach(async ({ page }) => {
      await signInE2E(page);
    });

    for (const route of ["/u/e2euser", "/settings"]) {
      test(`signed-in route ${route} has no internal wording`, async ({ page }) => {
        await expectCleanPage(page, route);
      });
    }
  });
});
