// Dragging the sidebar and right-panel resize handles persists the new width to
// localStorage and survives a reload. Both are pure client state written by
// pointer-capture handlers, so stubbed /api reproduces mouse and touch drags.

import { test, expect } from "./helpers/mockedTest";
import type { CDPSession, Page } from "@playwright/test";
import { clickSidebarSession } from "./helpers/sidebar";
import { mockTerminalApis } from "./helpers/terminal-mocks";

const SIDEBAR_WIDTH_KEY = "aoe-sidebar-width";
const SPLIT_STORAGE_KEY = "aoe-split-ratio";

/** Drag `testId`'s handle by `dx` and return the new stored value once the pointerup write lands. */
async function dragHandle(page: Page, testId: string, key: string, dx: number) {
  const handle = page.locator(`[data-testid="${testId}"]`);
  await expect(handle).toBeVisible({ timeout: 10_000 });
  const box = (await handle.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const before = await page.evaluate((k) => localStorage.getItem(k), key);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), key), { timeout: 5_000 }).not.toBe(before);
  return (await page.evaluate((k) => localStorage.getItem(k), key))!;
}

test("sidebar and right panel widths persist across reload after dragging their handles", async ({ page }) => {
  await mockTerminalApis(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/");
  await clickSidebarSession(page, "pinch-test");
  await page.locator("[data-live-terminal]").first().waitFor({ state: "visible", timeout: 10_000 });

  const sidebar = await dragHandle(page, "sidebar-resize-handle", SIDEBAR_WIDTH_KEY, 60);
  expect(parseFloat(sidebar)).toBeGreaterThan(0);
  const split = await dragHandle(page, "content-split-resize-handle", SPLIT_STORAGE_KEY, -80);
  // MIN_DIFF_WIDTH in ContentSplit.tsx; the drag widens from the 380px
  // default, so anything below the floor means the clamp regressed.
  expect(parseInt(split, 10)).toBeGreaterThanOrEqual(280);

  await page.reload();
  expect(await page.evaluate((k) => localStorage.getItem(k), SIDEBAR_WIDTH_KEY)).toBe(sidebar);
  expect(await page.evaluate((k) => localStorage.getItem(k), SPLIT_STORAGE_KEY)).toBe(split);
});

// Playwright's touchscreen only taps, so a finger drag comes through CDP touch events.
async function touchDragHandle(cdp: CDPSession, page: Page, testId: string, dx: number) {
  const handle = page.locator(`[data-testid="${testId}"]`);
  const box = (await handle.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const send = (type: "touchStart" | "touchMove" | "touchEnd", px: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: px, y, id: 1 }],
    });
  await send("touchStart", x);
  for (const step of [12, 24, 36, 48, 60]) await send("touchMove", x + (dx * step) / 60);
  await send("touchEnd", 0);
}

test.describe("touch drags", () => {
  // The shell a tablet hits in landscape: wide layout, touch input, no mouse.
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test("a finger drag resizes both sidebars and persists like the mouse", async ({ page }) => {
    // A fresh context has not seen the tour, so the joyride overlay
    // auto-launches and owns the touch pipeline over the whole viewport.
    // Real tablets have dismissed it; suppress it the same way the app does.
    await page.addInitScript(() => localStorage.setItem("aoe-tour-seen", "1"));
    await mockTerminalApis(page);
    await page.goto("/");
    await clickSidebarSession(page, "pinch-test");
    await page.locator("[data-live-terminal]").first().waitFor({ state: "visible", timeout: 10_000 });
    const cdp = await page.context().newCDPSession(page);
    const stored = (key: string) => page.evaluate((k) => parseInt(localStorage.getItem(k) ?? "0", 10), key);
    const sidebarWidth = () => page.locator('[role="navigation"]').evaluate((el) => el.style.width);

    await touchDragHandle(cdp, page, "sidebar-resize-handle", 60);
    await expect.poll(() => stored(SIDEBAR_WIDTH_KEY)).toBeGreaterThan(280);
    expect(parseFloat(await sidebarWidth())).toBeGreaterThan(280);

    await touchDragHandle(cdp, page, "content-split-resize-handle", -80);
    // MIN_DIFF_WIDTH in ContentSplit.tsx; the drag widens from the 380px
    // default, so anything below the floor means the clamp regressed.
    await expect.poll(() => stored(SPLIT_STORAGE_KEY)).toBeGreaterThan(380);

    await page.reload();
    expect(await page.evaluate((k) => localStorage.getItem(k), SIDEBAR_WIDTH_KEY)).not.toBeNull();
    expect(await page.evaluate((k) => localStorage.getItem(k), SPLIT_STORAGE_KEY)).not.toBeNull();
  });
});
