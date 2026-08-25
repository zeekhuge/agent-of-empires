// Per-sidebar profile filter (#PROFILE-FILTER). Lets the user pick one or more
// session profiles ("default", "work", ...) from a chip row inside the filter
// panel; selections persist across reloads via localStorage so the user's last
// intent survives a refresh. Multiple profiles within the dim are ORed
// (claude-style faceted search: pick `work` and `personal` and the row matches
// either); the selection ANDs with the text query and the plugin facets so the
// existing `hasFilter` empty-state behavior covers the profile-only case too.
//
// Storing a Set as JSON keeps the on-disk shape human-readable and matches the
// other sidebar persistence helpers (e.g. `loadSidebarSortMode`). Stored
// profile names are not validated against the live `/api/profiles` response;
// a saved name that no longer exists is silently ignored by the filter
// predicate (no row will match it, so the chip becomes a no-op rather than an
// error). The chip itself stays rendered because removing it on the fly would
// lose the user's selection across a profile delete.

import { safeGetItem, safeSetItem } from "./safeStorage";

export const SIDEBAR_PROFILE_FILTER_KEY = "aoe-sidebar-profile-filter";

/** Set of profile names currently selected in the sidebar profile filter.
 *  Empty set means "no profile filter active" (show every profile). */
export type ProfileFilterSelection = ReadonlySet<string>;

/** Load the persisted profile filter selection from localStorage. Returns
 *  an empty set when no selection is stored, when storage is unavailable
 *  (private mode, etc.), or when the stored payload is unparseable. The
 *  empty-set return is the "show everything" state, so callers do not need
 *  a separate null branch. */
export function loadProfileFilter(): ProfileFilterSelection {
  const raw = safeGetItem(SIDEBAR_PROFILE_FILTER_KEY);
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    const out = new Set<string>();
    for (const v of parsed) {
      if (typeof v === "string" && v.length > 0) out.add(v);
    }
    return out;
  } catch {
    return new Set();
  }
}

/** Persist the current profile filter selection. Empty sets are stored as
 *  `[]` rather than removed so re-mounts that race the first save still
 *  read the same key; storage failure is swallowed by `safeSetItem`. */
export function saveProfileFilter(selection: ProfileFilterSelection): void {
  safeSetItem(SIDEBAR_PROFILE_FILTER_KEY, JSON.stringify(Array.from(selection)));
}

/** Distinct, sorted profile names that appear across `workspaces`, in stable
 *  ascending order so the chip row renders deterministically regardless of
 *  the server's session ordering. Profiles with no live sessions never
 *  appear in the chip row (there is nothing for them to filter); a user who
 *  wants to narrow to a deleted profile can keep the chip from a prior
 *  session via persistence. */
export function distinctProfiles(workspaces: readonly { sessions: readonly { profile: string }[] }[]): string[] {
  const seen = new Set<string>();
  for (const ws of workspaces) {
    for (const s of ws.sessions) {
      if (s.profile) seen.add(s.profile);
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}
