import { useCallback, useEffect, useMemo, useState } from 'react';
import { wordleApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Notice } from '../components/Notice.jsx';
import { ErrorState, Spinner } from '../components/StateViews.jsx';
import { IconBackspace } from '../components/Icons.jsx';
import { errorMessage } from '../lib/errors.js';
import { campusNow, formatLongDate } from '../lib/time.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const WORD_LENGTH = 5;
const MAX_ATTEMPTS = 6;
const VALID_LETTER = /^[a-z]$/;

const KEYBOARD_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['ENTER', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'BACK'],
];

const STATE_RANK = { ABSENT: 1, PRESENT: 2, CORRECT: 3 };
const STATE_LABEL = { CORRECT: 'right spot', PRESENT: 'wrong spot', ABSENT: 'not in the word' };

/** A Turkish keyboard types dotless "ı" / dotted "İ" on the I key; both mean "i" (as in the backend). */
const toKey = (raw) => raw.replace(/İ/g, 'i').replace(/ı/g, 'i').toLowerCase();

/**
 * Daily 5-letter English Wordle + personal stats + Top 3 leaderboard. The board comes from
 * the server (GET /wordle/today), so it is the same on every device.
 */
export default function WordleGame() {
  useDocumentTitle('Wordle');
  const { user } = useAuth();
  const today = useMemo(() => campusNow().date, []);

  const [board, setBoard] = useState(null); // { rows: [{ guess, result }], status }
  const [boardError, setBoardError] = useState(null);
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [feedback, setFeedback] = useState(null); // { tone, text }
  const [announcement, setAnnouncement] = useState('');

  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState(null);

  const loadBoard = useCallback(async (signal) => {
    try {
      const data = await wordleApi.today(signal);
      setBoard({ rows: data.guesses, status: data.status });
      setBoardError(null);
    } catch (err) {
      if (err.name !== 'AbortError') setBoardError(err);
    }
  }, []);

  const loadStats = useCallback(async (signal) => {
    try {
      const data = await wordleApi.stats(signal);
      setStats(data);
      setStatsError(null);
    } catch (err) {
      if (err.name !== 'AbortError') setStatsError(err);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadBoard(controller.signal);
    loadStats(controller.signal);
    return () => controller.abort();
  }, [loadBoard, loadStats]);

  const rows = useMemo(() => board?.rows ?? [], [board]);
  const status = board?.status ?? null;
  const playing = status === 'IN_PROGRESS';

  // Best known colour per letter for the on-screen keyboard.
  const keyStates = useMemo(() => {
    const map = {};
    for (const row of rows) {
      for (let i = 0; i < row.guess.length; i++) {
        const ch = row.guess[i];
        const st = row.result[i];
        if (!map[ch] || STATE_RANK[st] > STATE_RANK[map[ch]]) map[ch] = st;
      }
    }
    return map;
  }, [rows]);

  const triggerShake = useCallback(() => {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
  }, []);

  const submitGuess = useCallback(async () => {
    if (busy || !playing) return;
    if (current.length !== WORD_LENGTH) {
      setFeedback({ tone: 'error', text: 'Enter a 5-letter word.' });
      triggerShake();
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const res = await wordleApi.guess(current);
      setAnnouncement(
        `Guess ${res.attempts}: ` +
          [...current].map((ch, i) => `${ch.toUpperCase()} ${STATE_LABEL[res.result[i]]}`).join(', '),
      );
      if (res.attempts === rows.length + 1) {
        setBoard({ rows: [...rows, { guess: current, result: res.result }], status: res.status });
      } else {
        await loadBoard(); // played on another device meanwhile, or a new day started
      }
      setCurrent('');
      if (res.status !== 'IN_PROGRESS') {
        loadStats();
        setFeedback({
          tone: res.status === 'WON' ? 'success' : 'info',
          text:
            res.status === 'WON'
              ? `Solved in ${res.attempts} ${res.attempts === 1 ? 'try' : 'tries'}. A new word arrives tomorrow.`
              : 'Out of tries for today. A new word arrives tomorrow.',
        });
      }
    } catch (err) {
      if (err.code === 'GAME_OVER') {
        setCurrent('');
        loadBoard();
        loadStats();
      } else {
        setFeedback({ tone: 'error', text: errorMessage(err) });
        triggerShake();
      }
    } finally {
      setBusy(false);
    }
  }, [busy, current, loadBoard, loadStats, playing, rows, triggerShake]);

  const pressKey = useCallback(
    (key) => {
      if (busy || !playing) return;
      if (key === 'ENTER') {
        submitGuess();
        return;
      }
      if (key === 'BACK') {
        setCurrent((c) => c.slice(0, -1));
        setFeedback(null);
        return;
      }
      if (VALID_LETTER.test(key) && current.length < WORD_LENGTH) {
        setCurrent((c) => c + key);
        setFeedback(null);
      }
    },
    [busy, current.length, playing, submitGuess],
  );

  // Physical keyboard support.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
      if (event.key === 'Enter') {
        // A focused link or button keeps its normal Enter behaviour.
        if (event.target.closest?.('a, button')) return;
        event.preventDefault();
        pressKey('ENTER');
        return;
      }
      let key = null;
      if (event.key === 'Backspace') key = 'BACK';
      else if (event.key.length === 1 && VALID_LETTER.test(toKey(event.key))) key = toKey(event.key);
      if (!key) return;
      event.preventDefault();
      // Typing means "playing": drop focus left on e.g. a nav link so Enter submits.
      if (playing) document.activeElement?.blur();
      pressKey(key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playing, pressKey]);

  const activeRowIndex = playing ? rows.length : -1;
  const closing =
    !feedback && board && !playing
      ? status === 'WON'
        ? { tone: 'success', text: `You solved today’s word in ${rows.length} ${rows.length === 1 ? 'try' : 'tries'}.` }
        : { tone: 'info', text: 'Today’s game is finished. A new word arrives tomorrow.' }
      : null;
  const notice = feedback ?? closing;

  return (
    <div className="shell pt-5 sm:pt-14">
      <header className="animate-rise">
        <h1 className="text-3xl leading-none sm:text-6xl">Daily Wordle</h1>
        <p className="mt-4 hidden max-w-xl text-lg text-ink-2 sm:block">
          Guess today’s 5-letter English word in six tries. One word for everyone on campus each day.
        </p>
        <p className="mt-2 hidden text-sm text-ink-2 sm:block">{formatLongDate(today, today)}</p>
      </header>

      <div className="mt-3 grid gap-12 sm:mt-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-16">
        {/* Board + Keyboard */}
        <section aria-label="Wordle board" className="-mx-2 w-auto max-w-[26rem] justify-self-stretch sm:mx-0 sm:w-full sm:justify-self-center lg:justify-self-start">
          {/* How to read a result: colour plus shape */}
          <ul className="mb-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="Colour guide">
            {Object.entries(STATE_LABEL).map(([state, label]) => (
              <li key={state} className="flex items-center gap-1.5">
                <span className="tile !h-5 !w-5 !animate-none !text-[0px]" data-state={state} aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>

          {boardError && !board ? (
            <ErrorState error={boardError} onRetry={() => loadBoard()} title="Today’s game didn’t load" />
          ) : (
            <div
              className="mx-auto grid gap-1.5"
              style={{ maxWidth: 'clamp(13rem, calc((100dvh - 27rem) * 5 / 6), 20.5rem)' }}
              role="grid"
              aria-label="Guesses"
              aria-busy={!board}
            >
              {Array.from({ length: MAX_ATTEMPTS }, (_, r) => {
                const submitted = rows[r];
                const isCurrent = r === activeRowIndex;
                return (
                  <div
                    key={r}
                    role="row"
                    className={`grid grid-cols-5 gap-1.5 ${isCurrent && shaking ? 'animate-shake' : ''}`}
                    onAnimationEnd={() => isCurrent && setShaking(false)}
                  >
                    {Array.from({ length: WORD_LENGTH }, (_, c) => {
                      if (submitted) {
                        const ch = submitted.guess[c];
                        const st = submitted.result[c];
                        return (
                          <div
                            key={c}
                            role="gridcell"
                            className="tile"
                            data-state={st}
                            style={{ animationDelay: `${c * 70}ms` }}
                            aria-label={`${ch.toUpperCase()}, ${STATE_LABEL[st]}`}
                          >
                            {ch.toUpperCase()}
                          </div>
                        );
                      }
                      const ch = isCurrent ? current[c] || '' : '';
                      return (
                        <div key={c} role="gridcell" className="tile" data-filled={Boolean(ch) || undefined}>
                          {ch.toUpperCase()}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          <p className="sr-only" aria-live="polite">{announcement}</p>

          {/* Reserved space, so messages never push the keyboard around. */}
          <div className="my-2 flex min-h-12 items-center justify-center">
            {notice && <Notice tone={notice.tone} className="!py-2 !text-sm">{notice.text}</Notice>}
          </div>

          <div className="space-y-1.5" role="group" aria-label="Keyboard">
            {KEYBOARD_ROWS.map((row, rowIndex) => (
              <div key={rowIndex} className={`flex gap-[3px] sm:gap-1 ${rowIndex === 1 ? 'px-[4%]' : ''}`}>
                {row.map((key) => {
                  const isAction = key === 'ENTER' || key === 'BACK';
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={busy || !playing}
                      // A mouse click must not take focus, or Enter would repeat this key.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => pressKey(key)}
                      data-state={!isAction ? keyStates[key] : undefined}
                      className={`key ${isAction ? 'key-wide' : ''}`}
                      aria-label={
                        key === 'BACK'
                          ? 'Backspace'
                          : key === 'ENTER'
                            ? 'Submit guess'
                            : `${key.toUpperCase()}${keyStates[key] ? `, ${STATE_LABEL[keyStates[key]]}` : ''}`
                      }
                    >
                      {key === 'BACK' ? <IconBackspace width={18} height={18} /> : key === 'ENTER' ? 'ENTER' : key.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          {!board && !boardError && (
            <div className="mt-3 text-center">
              <Spinner label="Loading today’s game" />
            </div>
          )}
        </section>

        {/* Stats + Top 3 */}
        <aside aria-label="Statistics and leaderboard" className="space-y-10 lg:border-l lg:border-rule lg:pl-12">
          <section aria-labelledby="stats-heading">
            <h2 id="stats-heading" className="text-2xl">
              Your stats
            </h2>
            {statsError && !stats ? (
              <div className="mt-4">
                <Notice tone="error">{errorMessage(statsError)}</Notice>
              </div>
            ) : !stats ? (
              <div className="mt-4">
                <Spinner label="Loading stats" />
              </div>
            ) : (
              <dl className="mt-5 grid grid-cols-3 gap-6 border-y border-rule py-5">
                <div>
                  <dt className="text-sm text-ink-2">Played</dt>
                  <dd className="nums mt-1 font-serif text-3xl text-ink">{stats.played}</dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-2">Win rate</dt>
                  <dd className="nums mt-1 font-serif text-3xl text-ink">{Math.round(stats.win_rate)}%</dd>
                </div>
                <div>
                  <dt className="text-sm text-ink-2">Streak</dt>
                  <dd className="nums mt-1 font-serif text-3xl text-ink">{stats.streak}</dd>
                </div>
              </dl>
            )}
          </section>

          <section aria-labelledby="top3-heading">
            <h2 id="top3-heading" className="text-2xl">
              Top 3 on campus
            </h2>
            <p className="mt-1 text-sm text-ink-2">Ranked by wins, then fewest average tries.</p>

            {stats && stats.top3.length === 0 ? (
              <p className="mt-5 border-y border-rule py-6 text-ink-2">
                No completed wins yet. Solve today’s word to claim the first spot.
              </p>
            ) : stats ? (
              <ol className="mt-5 divide-y divide-rule border-y border-rule">
                {stats.top3.map((entry) => {
                  const isYou = entry.user_id === user.user_id;
                  return (
                    <li key={entry.user_id} className="flex items-baseline justify-between gap-4 py-4">
                      <div className="flex min-w-0 items-baseline gap-4">
                        <span className="nums font-serif text-2xl italic text-ink-3">{entry.rank}</span>
                        <span className="truncate font-medium text-ink" lang="tr">
                          {entry.full_name}
                          {isYou && <span className="ml-2 text-xs font-normal text-accent">(you)</span>}
                        </span>
                      </div>
                      <span className="shrink-0 text-sm text-ink-2">
                        <strong className="font-semibold text-ink">{entry.wins}</strong>{' '}
                        {entry.wins === 1 ? 'win' : 'wins'} · avg {entry.avg_attempts.toFixed(1)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
