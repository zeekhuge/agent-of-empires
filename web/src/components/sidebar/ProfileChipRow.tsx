import type { ProfileFilterSelection } from "../../lib/sidebarProfileFilter";

export function ProfileChipRow({
  profiles,
  selection,
  onToggle,
  onClear,
}: {
  profiles: readonly string[];
  selection: ProfileFilterSelection;
  onToggle: (profile: string) => void;
  onClear: () => void;
}) {
  if (profiles.length === 0) return null;
  return (
    <div className="px-3 pb-2" data-testid="sidebar-profile-filter">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-text-dim">Profile</span>
        {selection.size > 0 && (
          <button
            type="button"
            onClick={onClear}
            data-testid="sidebar-profile-filter-clear"
            className="text-[11px] text-text-dim hover:text-text-secondary cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {profiles.map((profile) => {
          const on = selection.has(profile);
          return (
            <button
              key={profile}
              type="button"
              aria-pressed={on}
              data-testid={`sidebar-profile-filter-option-${profile}`}
              onClick={() => onToggle(profile)}
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-mono cursor-pointer transition-colors ${
                on
                  ? "bg-brand-500/15 text-brand-500 ring-1 ring-brand-500/40"
                  : "bg-surface-700/40 text-text-secondary hover:bg-surface-700/70"
              }`}
            >
              {profile}
            </button>
          );
        })}
      </div>
    </div>
  );
}
