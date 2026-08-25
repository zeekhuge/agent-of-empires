// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  SIDEBAR_PROFILE_FILTER_KEY,
  distinctProfiles,
  loadProfileFilter,
  saveProfileFilter,
} from "../sidebarProfileFilter";

describe("loadProfileFilter / saveProfileFilter", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    window.localStorage.clear();
  });

  it("returns an empty set when nothing is stored", () => {
    expect(loadProfileFilter()).toEqual(new Set());
  });

  it("round-trips a single profile", () => {
    saveProfileFilter(new Set(["work"]));
    expect(loadProfileFilter()).toEqual(new Set(["work"]));
  });

  it("round-trips multiple profiles preserving membership", () => {
    saveProfileFilter(new Set(["personal", "work", "scratch"]));
    const out = loadProfileFilter();
    expect(out).toEqual(new Set(["personal", "work", "scratch"]));
  });

  it("overwrites on a subsequent save", () => {
    saveProfileFilter(new Set(["work"]));
    saveProfileFilter(new Set(["personal"]));
    expect(loadProfileFilter()).toEqual(new Set(["personal"]));
  });

  it("returns an empty set when the stored payload is malformed JSON", () => {
    window.localStorage.setItem(SIDEBAR_PROFILE_FILTER_KEY, "{not json");
    expect(loadProfileFilter()).toEqual(new Set());
  });

  it("returns an empty set when the stored payload is not an array", () => {
    window.localStorage.setItem(SIDEBAR_PROFILE_FILTER_KEY, JSON.stringify({ foo: "bar" }));
    expect(loadProfileFilter()).toEqual(new Set());
  });

  it("drops non-string and empty-string entries from a stored array", () => {
    window.localStorage.setItem(SIDEBAR_PROFILE_FILTER_KEY, JSON.stringify(["work", 42, "", null, "personal"]));
    expect(loadProfileFilter()).toEqual(new Set(["work", "personal"]));
  });

  it("stores empty selections as [] rather than removing the key", () => {
    saveProfileFilter(new Set(["work"]));
    saveProfileFilter(new Set());
    expect(window.localStorage.getItem(SIDEBAR_PROFILE_FILTER_KEY)).toBe("[]");
    expect(loadProfileFilter()).toEqual(new Set());
  });
});

describe("distinctProfiles", () => {
  it("returns sorted unique profile names across workspaces", () => {
    const out = distinctProfiles([
      { sessions: [{ profile: "work" }, { profile: "default" }] },
      { sessions: [{ profile: "personal" }, { profile: "work" }] },
      { sessions: [{ profile: "scratch" }] },
    ]);
    expect(out).toEqual(["default", "personal", "scratch", "work"]);
  });

  it("returns an empty array when no sessions carry a profile", () => {
    expect(distinctProfiles([])).toEqual([]);
    expect(distinctProfiles([{ sessions: [] }])).toEqual([]);
  });

  it("skips sessions with an empty profile string", () => {
    expect(distinctProfiles([{ sessions: [{ profile: "" }, { profile: "work" }] }])).toEqual(["work"]);
  });
});
