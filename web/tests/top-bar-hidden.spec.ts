import { test, expect } from "./helpers/mockedTest";
import { installSidebarMocks, threeSessionsInOneRepo } from "./helpers/sidebarMocks";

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

    // The bar itself (and its controls) is off the screen and out of the tab
    // order; the default (flag off) rendering is covered by the sidebar-toggle
    // specs in dashboard.spec.ts.
    await expect(page.locator('[data-tour="topbar"]')).toBeHidden();
    await expect(page.getByRole("button", { name: "Toggle sidebar" })).toBeHidden();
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

  test("mobile drawers start below the boundary strip, not the bar's 48px", async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 800 });
    await installSidebarMocks(page, { sessions: threeSessionsInOneRepo() });
    // Registered after the mocks so it wins route precedence for /api/about.
    await page.route("**/api/about", (r) =>
      r.fulfill({
        json: {
          read_only: false,
          auth_mode: "none",
          behind_tunnel: false,
          profile: "default",
          web_hide_top_bar: true,
        },
      }),
    );

    await page.goto("/");
    const strip = page.getByTestId("top-boundary-strip");
    await expect(strip).toHaveCSS("height", "3px");
    const stripBottom = await strip.evaluate((el) => el.getBoundingClientRect().bottom);

    // The left drawer (and its scrim, same offset) is mounted closed on the
    // dashboard; its top must track the strip instead of the 48px the bar
    // used to reserve. The default-offset story lives in mobile-panes.spec.ts.
    const sidebar = page.locator('[data-tour="sidebar"]');
    await expect(sidebar).toHaveCSS("top", `${stripBottom}px`);

    // The right drawer mounts once a session is active (it stays mounted so
    // it can slide out). The env(safe-area-inset-top) term is 0 here, so the
    // strip's bottom is the whole offset.
    await page.goto("/session/s-a");
    await expect(page.getByTestId("mobile-right-panel-picker")).toHaveCount(1);
    await expect(page.getByTestId("mobile-right-panel-picker")).toHaveCSS("top", `${stripBottom}px`);
    await expect(page.getByTestId("mobile-right-panel-picker-backdrop")).toHaveCSS("top", `${stripBottom}px`);
  });
});
