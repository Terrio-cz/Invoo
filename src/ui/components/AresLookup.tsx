import { ARES_NOTE, type AresLookupState } from '../aresLookup';
import { onEnter } from '../onEnter';
import './aresLookup.css';

interface AresLookupProps {
  /** Prefix of the element ids, unique on the page. */
  id: string;
  state: AresLookupState;
  onStart: () => void;
}

/** The grid cell next to an IČO field: the lookup button, what it sends, and how it went. */
export function AresLookup({ id, state, onStart }: AresLookupProps) {
  const loading = state.status === 'loading';
  const noteId = `${id}-note`;
  return (
    <div className="field ares-lookup">
      <span className="field__label">Nemusíš to opisovat</span>
      {/* aria-disabled, not disabled: a disabled button would lose the keyboard focus. */}
      <button
        type="button"
        className="btn btn--outline"
        aria-describedby={noteId}
        aria-disabled={loading || undefined}
        onClick={onStart}
        onKeyDown={(event) => onEnter(event, onStart)}
      >
        {loading ? 'Hledám…' : 'Doplnit údaje'}
      </button>
      <p className="field__hint" id={noteId}>
        {ARES_NOTE}
      </p>
      <p
        className={`ares-lookup__status${state.status === 'failed' ? ' ares-lookup__status--failed' : ''}`}
        role="status"
      >
        {state.message}
      </p>
    </div>
  );
}
