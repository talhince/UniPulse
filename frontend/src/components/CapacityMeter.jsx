/**
 * Participant count against capacity (SRS US-07/US-13). Shows "Full" when the
 * event has reached capacity, mirroring `is_full` from the API.
 */
export function CapacityMeter({ count, capacity, isFull, size = 'md', className = '' }) {
  const ratio = capacity > 0 ? Math.min(count / capacity, 1) : 0;
  const left = Math.max(capacity - count, 0);
  const full = isFull ?? count >= capacity;

  return (
    <div className={className}>
      <div className={`flex items-baseline justify-between gap-3 ${size === 'sm' ? 'text-sm' : ''}`}>
        <span className="nums text-ink">
          <span className="font-semibold">{count}</span>
          <span className="text-ink-2"> / {capacity} going</span>
        </span>
        {full ? (
          <span className="text-sm font-semibold text-danger">Full</span>
        ) : (
          <span className="nums text-sm text-ink-2">
            {left} {left === 1 ? 'spot' : 'spots'} left
          </span>
        )}
      </div>
      <div
        className={`mt-2 overflow-hidden rounded-full bg-paper-3 ${size === 'sm' ? 'h-1' : 'h-1.5'}`}
        role="meter"
        aria-label="Participants"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={count}
        aria-valuetext={`${count} of ${capacity} spots taken${full ? ', full' : ''}`}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-out ${full ? 'bg-danger' : 'bg-accent'}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}
