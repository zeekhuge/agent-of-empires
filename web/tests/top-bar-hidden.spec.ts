import { test, expect } from "./helpers/mockedTest";

test.describe("web.hide_top_bar", () => {
  test("replaces the top bar with a 3px boundary strip in the header color", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/api/about", (r) =>
      r.fulfill({
        json: {
          read_only: false,
          auth_mode: "none",
          behind_tunnel: false,
          profile: "main",
          web_hide_top_bar: true,
        },
      }),
    );
    await page.goto("/");

    const strip = page.getByTestId("top-boundary-strip");
    await expect(strip).toBeVisible();
    await expect(strip).toHaveCSS("height", "3px");
    await expect(strip).toHaveClass(/bg-surface-850/);

    // The bar itself (and its controls) is gone from the chrome; the default
    // (flag off) rendering is covered by the sidebar-toggle specs in
    // dashboard.spec.ts.
    await expect(page.locator('[data-tour="topbar"]')).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Toggle sidebar" })).toHaveCount(0);
  });

  test("keyboard navigation still works without the bar", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/api/about", (r) =>
      r.fulfill({
        json: {
          read_only: false,
          auth_mode: "none",
          behind_tunnel: false,
          profile: "main",
          web_hide_top_bar: true,
        },
      }),
    );
    await page.goto("/");

    // The palette was only reachable from the bar's pill on touch, but the
    // shortcut keeps every bar control available on a keyboard.
    await page.locator("body").click();
    await page.keyboard.press("ControlOrMeta+k");
    const search = page.getByPlaceholder("Search actions, sessions, settings…");
    await expect(search).toBeVisible();
    await expect(search).toBeFocused();

    // Sidebar toggle from the palette: the one control whose loss is most
    // visible with the bar hidden.
    await search.fill("toggle sidebar");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "New project session" })).not.toBeVisible();
  });
});
