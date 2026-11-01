// Mocked-Playwright coverage for the sidebar profile filter. The chip row
// lives inside the existing filter funnel panel and lets the user narrow
// the sidebar to sessions whose `profile` field matches one of the
// selected values. The story covered here:
//
//   1. With no profile filter active, all sessions are visible.
//   2. Opening the filter panel reveals one chip per distinct profile in
//      use across the live session list, sorted ascending.
//   3. Clicking a chip narrows the rendered rows to those sessions; the
//      chip toggles its pressed state.
//   4. Picking two profiles unions the matching rows (within-dim OR),
//      and combining a profile chip with the text query ANDs the two
//      filters so a profile-only chip plus a non-matching text hides the
//      row.
//   5. The "Clear" affordance drops every selected chip and restores the
//      full list.
//   6. Selection survives a reload (localStorage persistence) and is
//      hidden while the sidebar is in compact mode (without silently
//      narrowing the list).
//   7. Group headers keep folding while a filter is active, including the
//      stuck state of a persisted chip with the panel closed.
//
// Filter wiring (chip rendering, predicate, AND-with-text composition,
// compact-mode bypass) lives in WorkspaceSidebar.tsx; persistence lives
// in lib/sidebarProfileFilter.ts and is unit-tested in
// src/lib/__tests__/sidebarProfileFilter.test.ts.

import { test, expect } from "./helpers/mockedTest";
import type { Page } from "@playwright/test";
import { installSidebarMocks, type MockSessionInput } from "./helpers/sidebarMocks";

const HEADER = "[data-testid='sidebar-group-header']";
const ROW = "[data-testid='sidebar-session-row']";
const FILTER_INPUT = "[data-testid='sidebar-filter-input']";
const PROFILE_FILTER = "[data-testid='sidebar-profile-filter']";
const PROFILE_CHIP = (profile: string) => `[data-testid='sidebar-profile-filter-option-${profile}']`;
const PROFILE_CLEAR = "[data-testid='sidebar-profile-filter-clear']";

function profileSessions(): MockSessionInput[] {
  // Four sessions across two repos with three distinct profiles. Layout
  // chosen so each profile owns at least one row in its own repo, which
  // keeps the assertions independent of how the sidebar buckets sessions.
  return [
    { id: "s-a", title: "alpha-default", project_path: "/tmp/repo-alpha", branch: "feat/a", profile: "default" },
    { id: "s-b", title: "beta-work", project_path: "/tmp/repo-alpha", branch: "feat/b", profile: "work" },
    { id: "s-c", title: "gamma-work", project_path: "/tmp/repo-beta", branch: "feat/c", profile: "work" },
    { id: "s-d", title: "delta-personal", project_path: "/tmp/repo-beta", branch: "feat/d", profile: "personal" },
  ];
}

async function gotoDesktop(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
}

async function openFilter(page: Page) {
  await page.getByLabel("Filter sessions").click();
  await expect(page.locator(FILTER_INPUT)).toBeVisible();
}

test.describe("sidebar profile filter", () => {
  test("chip row lists distinct profiles and no profile filter narrows the list", async ({ page }) => {
    await installSidebarMocks(page, { sessions: profileSessions() });
    await gotoDesktop(page);

    // All four rows visible initially.
    await expect(page.locator(ROW)).toHaveCount(4);

    await openFilter(page);
    const filter = page.locator(PROFILE_FILTER);
    await expect(filter).toBeVisible();

    // One chip per distinct profile, sorted ascending: default, personal, work.
    await expect(page.locator(`${PROFILE_FILTER} button`)).toHaveCount(3);
    await expect(page.locator(PROFILE_CHIP("default"))).toBeVisible();
    await expect(page.locator(PROFILE_CHIP("personal"))).toBeVisible();
    await expect(page.locator(PROFILE_CHIP("work"))).toBeVisible();

    // No chip is pressed yet; nothing is filtered out.
    for (const p of ["default", "personal", "work"]) {
      await expect(page.locator(PROFILE_CHIP(p))).toHaveAttribute("aria-pressed", "false");
    }
    await expect(page.locator(ROW)).toHaveCount(4);
  });

  test("clicking one chip narrows rows to that profile (within-dim)", async ({ page }) => {
    await installSidebarMocks(page, { sessions: profileSessions() });
    await gotoDesktop(page);

    await openFilter(page);
    await page.locator(PROFILE_CHIP("work")).click();

    await expect(page.locator(PROFILE_CHIP("work"))).toHaveAttribute("aria-pressed", "true");
    // Two "work" sessions remain; the "default" and "personal" rows are hidden.
    await expect(page.locator(ROW)).toHaveCount(2);
    await expect(page.getByText("beta-work")).toBeVisible();
    await expect(page.getByText("gamma-work")).toBeVisible();
    await expect(page.getByText("alpha-default")).toBeHidden();
    await expect(page.getByText("delta-personal")).toBeHidden();

    // Toggling the chip back off restores the full list.
    await page.locator(PROFILE_CHIP("work")).click();
    await expect(page.locator(PROFILE_CHIP("work"))).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(ROW)).toHaveCount(4);
  });

  test("two chips union the matching rows (within-dim OR)", async ({ page }) => {
    await installSidebarMocks(page, { sessions: profileSessions() });
    await gotoDesktop(page);

    await openFilter(page);
    await page.locator(PROFILE_CHIP("work")).click();
    await page.locator(PROFILE_CHIP("personal")).click();

    // work (beta + gamma) plus personal (delta) = three rows.
    await expect(page.locator(ROW)).toHaveCount(3);
    await expect(page.getByText("beta-work")).toBeVisible();
    await expect(page.getByText("gamma-work")).toBeVisible();
    await expect(page.getByText("delta-personal")).toBeVisible();
    await expect(page.getByText("alpha-default")).toBeHidden();
  });

  test("profile chip and text query AND together", async ({ page }) => {
    await installSidebarMocks(page, { sessions: profileSessions() });
    await gotoDesktop(page);

    await openFilter(page);
    await page.locator(PROFILE_CHIP("work")).click();
    // The text query targets a title fragment, not a profile, so the
    // composed filter is: profile=work AND title contains "gamma".
    await page.locator(FILTER_INPUT).fill("gamma");

    await expect(page.locator(ROW)).toHaveCount(1);
    await expect(page.getByText("gamma-work")).toBeVisible();
    await expect(page.getByText("beta-work")).toBeHidden();

    // A text query that no row in the profile set satisfies leaves the
    // list empty and renders the "No matches" placeholder.
    await page.locator(FILTER_INPUT).fill("nonexistent-title-xyz");
    await expect(page.getByText(/No matches for/)).toBeVisible();
    await expect(page.locator(ROW)).toHaveCount(0);
  });

  test("Clear button drops every chip and restores the list", async ({ page }) => {
    await installSidebarMocks(page, { sessions: profileSessions() });
    await gotoDesktop(page);

    await openFilter(page);
    await page.locator(PROFILE_CHIP("work")).click();
    await page.locator(PROFILE_CHIP("personal")).click();
    await expect(page.locator(ROW)).toHaveCount(3);

    await expect(page.locator(PROFILE_CLEAR)).toBeVisible();
    await page.locator(PROFILE_CLEAR).click();

    for (const p of ["default", "personal", "work"]) {
      await expect(page.locator(PROFILE_CHIP(p))).toHaveAttribute("aria-pressed", "false");
    }
    await expect(page.locator(ROW)).toHaveCount(4);
    // Clear affordance hides once the selection is empty.
    await expect(page.locator(PROFILE_CLEAR)).toHaveCount(0);
  });

  test("selection survives a reload via localStorage", async ({ page }) => {
    await installSidebarMocks(page, { sessions: profileSessions() });
    await gotoDesktop(page);

    await openFilter(page);
    await page.locator(PROFILE_CHIP("work")).click();
    await expect(page.locator(ROW)).toHaveCount(2);

    // Reload with the same mock wiring; the chip should still be pressed
    // because the selection is persisted in localStorage under
    // aoe-sidebar-profile-filter.
    await page.reload();
    await openFilter(page);
    await expect(page.locator(PROFILE_CHIP("work"))).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(ROW)).toHaveCount(2);
    await expect(page.getByText("beta-work")).toBeVisible();
    await expect(page.getByText("alpha-default")).toBeHidden();
  });

  test("compact mode hides chips and stops the persisted selection narrowing the list", async ({ page }) => {
    await installSidebarMocks(page, { sessions: profileSessions() });
    await gotoDesktop(page);

    // Set a profile selection on the full rail.
    await openFilter(page);
    await page.locator(PROFILE_CHIP("work")).click();
    await expect(page.locator(ROW)).toHaveCount(2);

    // Enter compact mode; the filter panel is sized for the wide column
    // and would overflow, so the chip row is hidden and the rail-wide
    // list is restored.
    await page.getByLabel("Compact sidebar").click();
    await expect(page.locator(PROFILE_FILTER)).toHaveCount(0);
    await expect(page.locator(ROW)).toHaveCount(4);

    // Expand again: the persisted selection reappears and re-narrows
    // the list. `filterOpen` survived the compact toggle, so the panel
    // is open and the chip row is visible without an extra click.
    await page.getByLabel("Expand sidebar").click();
    await expect(page.locator(FILTER_INPUT)).toBeVisible();
    await expect(page.locator(PROFILE_CHIP("work"))).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(ROW)).toHaveCount(2);
  });

  test("groups containing no matching rows are dropped from the rendered list", async ({ page }) => {
    // Two repos, each pinned to a single profile. Filtering by the other
    // repo's profile removes that repo header entirely; the other one
    // stays. This locks in the per-group prune that keeps the sidebar
    // from rendering a hollow header above an empty row list.
    const sessions: MockSessionInput[] = [
      { id: "s-x", title: "x-default", project_path: "/tmp/repo-x", branch: "main", profile: "default" },
      { id: "s-y", title: "y-work", project_path: "/tmp/repo-y", branch: "main", profile: "work" },
    ];
    await installSidebarMocks(page, { sessions });
    await gotoDesktop(page);

    await openFilter(page);
    await page.locator(PROFILE_CHIP("default")).click();

    await expect(page.locator(ROW)).toHaveCount(1);
    await expect(page.locator(HEADER)).toHaveCount(1);
    await expect(page.getByText("repo-x")).toBeVisible();
    await expect(page.getByText("repo-y")).toBeHidden();
  });

  test("group headers keep folding while a profile filter is active", async ({ page }) => {
    // The stuck-filter story: a chip picked earlier keeps the list narrowed
    // with the panel closed (only the funnel dot shows it). Folding must
    // keep working in that state instead of the chevron going inert.
    await installSidebarMocks(page, { sessions: profileSessions() });
    await gotoDesktop(page);

    await openFilter(page);
    await page.locator(PROFILE_CHIP("work")).click();
    // Escape closes the panel, clearing only the text query; the chip
    // selection persists.
    await page.locator(FILTER_INPUT).press("Escape");
    await expect(page.locator(FILTER_INPUT)).toHaveCount(0);
    await expect(page.locator(ROW)).toHaveCount(2);

    const fold = page.locator(HEADER).first().locator("button[aria-expanded]");
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    // One "work" row remains: the other group's header is still expanded.
    await expect(page.locator(ROW)).toHaveCount(1);

    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(ROW)).toHaveCount(2);
  });
});
