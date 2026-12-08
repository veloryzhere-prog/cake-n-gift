import { useEffect, useMemo, useState } from 'react';
import { BookmarkPlus, Check, Trash2, X } from 'lucide-react';

type SavedView<T> = { id: string; name: string; value: T; createdAt: string };

type SavedViewsBarProps<T extends Record<string, string>> = {
  scope: string;
  userId: string | null;
  currentValue: T;
  onApply: (value: T) => void;
};

const MAX_SAVED_VIEWS = 12;
const MAX_VIEW_NAME = 32;

function readViews<T extends Record<string, string>>(storageKey: string): SavedView<T>[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SavedView<T> => Boolean(
      item && typeof item === 'object'
      && typeof item.id === 'string'
      && typeof item.name === 'string'
      && item.name.trim().length > 0
      && item.value && typeof item.value === 'object' && !Array.isArray(item.value)
      && Object.values(item.value as Record<string, unknown>).every((value) => typeof value === 'string')
      && typeof item.createdAt === 'string'
    )).slice(0, MAX_SAVED_VIEWS);
  } catch {
    return [];
  }
}

export default function SavedViewsBar<T extends Record<string, string>>({
  scope,
  userId,
  currentValue,
  onApply,
}: SavedViewsBarProps<T>) {
  const storageKey = `tds_admin_saved_views:${scope}:${userId || 'signed-out'}`;
  const [views, setViews] = useState<SavedView<T>[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const serializedCurrent = useMemo(() => JSON.stringify(currentValue), [currentValue]);

  useEffect(() => {
    setViews(readViews<T>(storageKey));
    setCreating(false);
    setName('');
  }, [storageKey]);

  const persist = (next: SavedView<T>[]) => {
    setViews(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Keep the current screen usable when browser storage is blocked or full.
    }
  };

  const save = () => {
    const cleanName = name.trim().replace(/\s+/g, ' ').slice(0, MAX_VIEW_NAME);
    if (!cleanName) return;
    if (views.length >= MAX_SAVED_VIEWS) {
      setCreating(false);
      setName('');
      return;
    }
    const next = [
      { id: `view-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: cleanName, value: { ...currentValue }, createdAt: new Date().toISOString() },
      ...views,
    ].slice(0, MAX_SAVED_VIEWS);
    persist(next);
    setCreating(false);
    setName('');
  };

  const remove = (id: string) => persist(views.filter((view) => view.id !== id));

  return (
    <div className="admin-saved-views" aria-label="Saved table views">
      <span className="admin-saved-views-label">Saved views</span>
      <div className="admin-saved-views-list">
        {views.map((view) => {
          const isCurrent = JSON.stringify(view.value) === serializedCurrent;
          return (
            <span key={view.id} className={`admin-saved-view-chip ${isCurrent ? 'is-current' : ''}`}>
              <button type="button" onClick={() => onApply(view.value)} aria-pressed={isCurrent}>
                {isCurrent && <Check size={12} aria-hidden="true" />}
                {view.name}
              </button>
              <button type="button" className="admin-saved-view-remove" onClick={() => remove(view.id)} aria-label={`Delete saved view ${view.name}`} title={`Delete ${view.name}`}>
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          );
        })}
        {creating ? (
          <form className="admin-saved-view-create" onSubmit={(event) => { event.preventDefault(); save(); }}>
            <label className="sr-only" htmlFor={`saved-view-name-${scope}`}>Saved view name</label>
            <input
              id={`saved-view-name-${scope}`}
              autoFocus
              maxLength={MAX_VIEW_NAME}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Name this view"
            />
            <button type="submit" disabled={!name.trim() || views.length >= MAX_SAVED_VIEWS} aria-label="Save view"><Check size={14} /></button>
            <button type="button" onClick={() => { setCreating(false); setName(''); }} aria-label="Cancel saving view"><X size={14} /></button>
          </form>
        ) : (
          <button
            type="button"
            className="admin-saved-view-add"
            onClick={() => setCreating(true)}
            disabled={views.length >= MAX_SAVED_VIEWS}
            title={views.length >= MAX_SAVED_VIEWS ? `Up to ${MAX_SAVED_VIEWS} saved views` : 'Save current filters'}
          >
            <BookmarkPlus size={13} /> Save current view
          </button>
        )}
      </div>
      <span className="admin-saved-views-footnote">Saved on this device</span>
    </div>
  );
}
