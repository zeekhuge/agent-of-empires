import { useCallback, useMemo, useState } from "react";
import type { SidebarGroup } from "../../lib/sidebarGroups";
import {
  distinctProfiles,
  loadProfileFilter,
  saveProfileFilter,
  type ProfileFilterSelection,
} from "../../lib/sidebarProfileFilter";
import { uniqueWorkspaces } from "./filterGroups";

/** Per-sidebar profile chip selection. Hydrated from localStorage so the user's
 *  last narrow survives a reload; compact mode drops the active selection
 *  without erasing it (mirrors the text-query handling) so toggling the slim
 *  rail off restores exactly what the user had. Stored profile names that no
 *  longer exist are silently ignored by the predicate; the chip stays rendered
 *  so a saved selection is never lost when a profile is deleted. */
export function useProfileFilter(groups: SidebarGroup[], compact: boolean) {
  const [selection, setSelection] = useState<ProfileFilterSelection>(() => loadProfileFilter());

  // Compact-mode bypass: hide the chips, treat any selection as empty so a
  // hidden filter never silently narrows the list. The on-disk selection is
  // left untouched so leaving compact restores the chip state exactly.
  const activeSelection = useMemo(() => (compact ? new Set<string>() : selection), [compact, selection]);

  const availableProfiles = useMemo(() => distinctProfiles(uniqueWorkspaces(groups)), [groups]);

  const toggle = useCallback((profile: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(profile)) next.delete(profile);
      else next.add(profile);
      saveProfileFilter(next);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    const next = new Set<string>();
    setSelection(next);
    saveProfileFilter(next);
  }, []);

  const matchesProfile = useCallback(
    (ws: { sessions: readonly { profile: string }[] }) =>
      activeSelection.size === 0 || ws.sessions.some((s) => activeSelection.has(s.profile)),
    [activeSelection],
  );

  return {
    activeSelection,
    active: activeSelection.size > 0,
    availableProfiles,
    toggle,
    clear,
    matchesProfile,
  };
}
