/**
 * Accessible tab list. `tabs` = [{ id, label, count? }]. The panel is rendered by the parent
 * and should carry id={`${idPrefix}-panel`} role="tabpanel".
 */
export function Tabs({ tabs, active, onChange, idPrefix = 'tabs', label }) {
  const onKeyDown = (event) => {
    const index = tabs.findIndex((t) => t.id === active);
    let next = null;
    if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
    if (event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
    if (next) {
      event.preventDefault();
      onChange(next.id);
      document.getElementById(`${idPrefix}-tab-${next.id}`)?.focus();
    }
  };

  return (
    <div role="tablist" aria-label={label} className="flex border-b border-rule" onKeyDown={onKeyDown}>
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            id={`${idPrefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={selected ? 0 : -1}
            className="tab"
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
            {typeof tab.count === 'number' && (
              <span className="nums ml-2 text-sm font-normal text-ink-2">{tab.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
