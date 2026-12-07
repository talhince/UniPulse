import { useCallback, useEffect, useMemo, useState } from 'react';
import { wordleApi } from '../api/services.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Notice } from '../components/Notice.jsx';
import { Spinner } from '../components/StateViews.jsx';
import { IconBackspace } from '../components/Icons.jsx';
import { errorMessage } from '../lib/errors.js';
import { readJSON, writeJSON } from '../lib/storage.js';
import { campusNow, formatLongDate } from '../lib/time.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const WORD_LENGTH = 5;
const MAX_ATTEMPTS = 6;

// Matches backend ALPHABET in game_controller.py (Turkish alphabet).
const VALID_LETTER = /^[abcçdefgğhıijklmnoöprsştuüvyzqwx]$/;

// Turkish keyboard layout (lowercase keys; displayed with Turkish uppercase).
const KEYBOARD_ROWS = [
  ['e', 'r', 't', 'y', 'u', 'ı', 'o', 'p', 'ğ', 'ü'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ş', 'i'],
  ['ENTER', 'z', 'c', 'v', 'b', 'n', 'm', 'ö', 'ç', 'BACK'],
];

const STATE_RANK = { ABSENT: 1, PRESENT: 2, CORRECT: 3 };

/** Turkish-aware lowercase (mirrors backend normalize_guess). */
function trLower(raw) {
  return raw.normalize('NFC').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
}

/** Turkish-aware uppercase for displaying letters on tiles and keys. */
function trUpper(letter) {
  if (!letter) return '';
  if (letter === 'i') return 'İ';
  if (letter === 'ı') return 'I';
  return letter.toLocaleUpperCase('tr-TR');
}

const boardStorageKey = (userId, day) => `wordle:${userId}:${day}`;

function loadSavedBoard(userId, day) {
  const saved = readJSON(boardStorageKey(userId, day));
  if (saved && Array.isArray(saved.rows)) return saved;
  return { rows: [], status: 'IN_PROGRESS', attempts: 0 };
}

/**
 * Daily 5-letter Turkish Wordle + personal stats + Top 3 leaderboard
 * (CLAUDE.md, D3 SDD, /api-contract.json).
 */
export default function WordleGame() {
  useDocumentTitle('Wordle');
  const { user } = useAuth();
  const today = useMemo(() => campusNow().date, []);

  const [board, setBoard] = useState(() => loadSavedBoard(user.user_id, today));
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [feedback, setFeedback] = useState(null); // { tone, text }

  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState(null);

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
    loadStats(controller.signal);
    return () => controller.abort();
  }, [loadStats]);

  // Persist today's board per user & campus date so a page reload keeps the grid.
  useEffect(() => {
    writeJSON(boardStorageKey(user.user_id, today), board);
  }, [board, today, user.user_id]);

  // Best known colour per letter for the on-screen keyboard.
  const keyStates = useMemo(() => {
    const map = {};
    for (const row of board.rows) {
      if (row.elsewhere) continue;
      for (let i = 0; i < row.word.length; i++) {
        const ch = row.word[i];
        const st = row.result[i];
        if (!map[ch] || STATE_RANK[st] > STATE_RANK[map[ch]]) map[ch] = st;
      }
    }
    return map;
  }, [board.rows]);

  const triggerShake = useCallback(() => {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
  }, []);

  const submitGuess = useCallback(async () => {
    if (busy || board.status !== 'IN_PROGRESS') return;
    if (current.length !== WORD_LENGTH) {
      setFeedback({ tone: 'error', text: 'Enter a 5-letter word.' });
      triggerShake();
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const res = await wordleApi.guess(current);
      setBoard((prev) => {
        // If prior guesses were played in another browser today, fill the gap with placeholder rows.
        const missing = Math.max(0, res.attempts - 1 - prev.rows.length);
        const placeholders = Array.from({ length: missing }, () => ({ elsewhere: true }));
        return {
          rows: [...prev.rows, ...placeholders, { word: current, result: res.result }],
          status: res.status,
          attempts: res.attempts,
        };
      });
      setCurrent('');

      if (res.status === 'WON') {
        setFeedback({
          tone: 'success',
          text: `Solved in ${res.attempts} ${res.attempts === 1 ? 'try' : 'tries'}. A new word arrives tomorrow.`,
        });
        loadStats();
      } else if (res.status === 'LOST') {
        setFeedback({
          tone: 'info',
          text: 'Out of tries for today. A new word arrives tomorrow.',
        });
        loadStats();
      }
    } catch (err) {
      if (err.code === 'GAME_OVER') {
        setBoard((prev) => ({ ...prev, status: 'FINISHED' }));
        setCurrent('');
        setFeedback({ tone: 'info', text: errorMessage(err) });
        loadStats();
      } else {
        setFeedback({ tone: 'error', text: errorMessage(err) });
        triggerShake();
      }
    } finally {
      setBusy(false);
    }
  }, [board.status, busy, current, loadStats, triggerShake]);

  const pressKey = useCallback(
    (key) => {
      if (busy || board.status !== 'IN_PROGRESS') return;
      if (key === 'ENTER') {
        submitGuess();
        return;
      }
      if (key === 'BACK') {
        setCurrent((c) => c.slice(0, -1));
        setFeedback(null);
        return;
      }
      const letter = trLower(key);
      if (VALID_LETTER.test(letter) && current.length < WORD_LENGTH) {
        setCurrent((c) => c + letter);
        setFeedback(null);
      }
    },
    [board.status, busy, current.length, submitGuess],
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
      const key = event.key === 'Backspace' ? 'BACK' : trLower(event.key);
      if (key !== 'BACK' && !VALID_LETTER.test(key)) return;
      event.preventDefault();
      // Typing means "playing": drop focus left on e.g. a nav link so Enter submits.
      if (board.status === 'IN_PROGRESS') document.activeElement?.blur();
      pressKey(key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [board.status, pressKey]);

  const activeRowIndex = board.status === 'IN_PROGRESS' ? board.rows.length : -1;

  return (
    <div className="shell pt-10 sm:pt-14">
      <header className="animate-rise">
        <p className="text-ink-2">{formatLongDate(today, today)}</p>
        <h1 className="mt-1 text-[2.75rem] leading-none sm:text-6xl">Daily Wordle</h1>
        <p className="mt-4 max-w-xl text-lg text-ink-2">
          Guess today’s 5-letter Turkish word in six tries. One word for everyone on campus each day.
        </p>
      </header>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-16">
        {/* Board + Keyboard */}
        <section aria-label="Wordle board" className="w-full max-w-[26rem] justify-self-center lg:justify-self-start">
          {/* 6x5 Grid */}
          <div className="mx-auto grid max-w-[20.5rem] gap-1.5" role="grid" aria-label="Guesses">
            {Array.from({ length: MAX_ATTEMPTS }, (_, r) => {
              const submitted = board.rows[r];
              const isCurrent = r === activeRowIndex;
              return (
                <div
                  key={r}
                  role="row"
                  className={`grid grid-cols-5 gap-1.5 ${isCurrent && shaking ? 'animate-shake' : ''}`}
                  onAnimationEnd={() => isCurrent && setShaking(false)}
                >
                  {Array.from({ length: WORD_LENGTH }, (_, c) => {
                    if (submitted?.elsewhere) {
                      return (
                        <div
                          key={c}
                          role="gridcell"
                          className="tile"
                          data-elsewhere="true"
                          aria-label="Played on another device"
                        >
                          ·
                        </div>
                      );
                    }
                    if (submitted) {
                      const ch = submitted.word[c];
                      const st = submitted.result[c];
                      return (
                        <div
                          key={c}
                          role="gridcell"
                          className="tile"
                          data-state={st}
                          style={{ animationDelay: `${c * 70}ms` }}
                          aria-label={`${trUpper(ch)}, ${st.toLowerCase()}`}
                        >
                          {trUpper(ch)}
                        </div>
                      );
                    }
                    const ch = isCurrent ? current[c] || '' : '';
                    return (
                      <div key={c} role="gridcell" className="tile" data-filled={Boolean(ch) || undefined}>
                        {trUpper(ch)}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {feedback && (
            <div className="mt-5">
              <Notice tone={feedback.tone}>{feedback.text}</Notice>
            </div>
          )}

          {board.status !== 'IN_PROGRESS' && !feedback && (
            <div className="mt-5">
              <Notice tone={board.status === 'WON' ? 'success' : 'info'}>
                {board.status === 'WON'
                  ? `You solved today’s word in ${board.attempts} ${board.attempts === 1 ? 'try' : 'tries'}.`
                  : 'Today’s game is finished. A new word arrives tomorrow.'}
              </Notice>
            </div>
          )}

          {/* On-screen Turkish keyboard */}
          <div className="mt-7 space-y-1.5" role="group" aria-label="Turkish keyboard">
            {KEYBOARD_ROWS.map((row, rowIndex) => (
              <div key={rowIndex} className="flex gap-1">
                {row.map((key) => {
                  const isAction = key === 'ENTER' || key === 'BACK';
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={busy || board.status !== 'IN_PROGRESS'}
                      // A mouse click must not take focus, or Enter would repeat this key.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => pressKey(key)}
                      data-state={!isAction ? keyStates[key] : undefined}
                      className={`key ${isAction ? 'key-wide' : ''}`}
                      aria-label={key === 'BACK' ? 'Backspace' : key === 'ENTER' ? 'Submit guess' : trUpper(key)}
                    >
                      {key === 'BACK' ? <IconBackspace width={18} height={18} /> : key === 'ENTER' ? 'ENTER' : trUpper(key)}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Colour legend */}
          <dl className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-ink-2">
            <div className="flex items-center gap-1.5">
              <dt className="h-3 w-3 rounded-[2px] bg-[var(--tile-correct)]" aria-hidden="true" />
              <dd>Right spot</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="h-3 w-3 rounded-[2px] bg-[var(--tile-present)]" aria-hidden="true" />
              <dd>Wrong spot</dd>
            </div>
            <div className="flex items-center gap-1.5">
              <dt className="h-3 w-3 rounded-[2px] bg-[var(--tile-absent)]" aria-hidden="true" />
              <dd>Not in word</dd>
            </div>
          </dl>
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
                        <span className="truncate font-medium text-ink">
                          {entry.full_name}
                          {isYou && <span className="ml-2 text-xs font-normal text-accent">(you)</span>}
                        </span>
                      </div>
                      <span className="nums shrink-0 text-sm text-ink-2">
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
