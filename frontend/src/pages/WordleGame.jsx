import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { Alert, Loading, LoadError, PageTitle } from '../components/ui'
import { useAsync } from '../hooks'
import { campusToday } from '../utils'

const WORD_LENGTH = 5
const MAX_ATTEMPTS = 6
const KEY_ROWS = ['qwertyuıopğü', 'asdfghjklşi', 'zxcvbnmöç']
const LETTERS = new Set(KEY_ROWS.join(''))
const upper = (letter) => letter.toLocaleUpperCase('tr-TR')

const TILE = {
  CORRECT: 'border-emerald-600 bg-emerald-600 text-white',
  PRESENT: 'border-amber-500 bg-amber-500 text-white',
  ABSENT: 'border-slate-500 bg-slate-500 text-white',
}
const RESULT_LABEL = { CORRECT: 'doğru yerde', PRESENT: 'yanlış yerde', ABSENT: 'yok' }
const RANK = { ABSENT: 1, PRESENT: 2, CORRECT: 3 }

// The API has no "today's board" endpoint, so the board is remembered in this browser.
// A row is null when that guess was made elsewhere and its letters are unknown here.
const emptyGame = () => ({ day: campusToday(), rows: [], status: 'IN_PROGRESS' })

function loadGame(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    return saved?.day === campusToday() ? saved : emptyGame()
  } catch {
    return emptyGame()
  }
}

export default function WordleGame() {
  const { user } = useAuth()
  const storageKey = `unipulse.wordle.${user.user_id}`
  const [game, setGame] = useState(() => loadGame(storageKey))
  const [current, setCurrent] = useState('')
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const stats = useAsync((signal) => api.wordleStats(signal), 'wordle-stats')

  const finished = game.status !== 'IN_PROGRESS'

  const save = (next) => {
    localStorage.setItem(storageKey, JSON.stringify(next))
    setGame(next)
  }

  const submit = async () => {
    if (current.length !== WORD_LENGTH) {
      setMessage({ type: 'info', text: `${WORD_LENGTH} harfli bir kelime girin.` })
      return
    }
    busyRef.current = true
    setBusy(true)
    const base = game.day === campusToday() ? game : emptyGame()
    try {
      const { result, status, attempts } = await api.wordleGuess(current)
      // `attempts` is authoritative: pad rows that were played on another device.
      const earlier = Array.from({ length: attempts - 1 }, (_, i) => base.rows[i] ?? null)
      save({ day: campusToday(), rows: [...earlier, { word: current, result }], status })
      setCurrent('')
      if (status !== 'IN_PROGRESS') stats.reload()
    } catch (error) {
      if (error.code === 'GAME_OVER') {
        save({ ...base, status: 'DONE' })
        setCurrent('')
        stats.reload()
      } else {
        setMessage({ type: 'error', text: error.message })
      }
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const press = (key) => {
    if (finished || busyRef.current) return
    setMessage(null)
    if (key === 'ENTER') submit()
    else if (key === 'BACKSPACE') setCurrent((word) => word.slice(0, -1))
    else if (LETTERS.has(key)) setCurrent((word) => (word.length < WORD_LENGTH ? word + key : word))
  }

  const pressRef = useRef(press)
  pressRef.current = press

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Enter') {
        if (event.target.closest?.('a, button')) return // let the focused control act
        pressRef.current('ENTER')
        return
      }
      const key = event.key === 'Backspace' ? 'BACKSPACE' : event.key.toLocaleLowerCase('tr-TR')
      if (key !== 'BACKSPACE' && !LETTERS.has(key)) return
      // Typing means "playing": drop focus left on e.g. the nav link so Enter submits.
      document.activeElement?.blur()
      pressRef.current(key)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const keyState = {}
  for (const row of game.rows) {
    row?.result.forEach((mark, i) => {
      const letter = row.word[i]
      if (!keyState[letter] || RANK[mark] > RANK[keyState[letter]]) keyState[letter] = mark
    })
  }

  const board = Array.from({ length: MAX_ATTEMPTS }, (_, index) => {
    if (index < game.rows.length) {
      const row = game.rows[index]
      return row
        ? { letters: [...row.word], marks: row.result }
        : { letters: Array(WORD_LENGTH).fill('?'), marks: Array(WORD_LENGTH).fill('ABSENT') }
    }
    const typing = index === game.rows.length && !finished
    return { letters: typing ? [...current] : [], marks: null }
  })

  const keyButton = (key, label, wide = false) => (
    <button
      key={key}
      type="button"
      onMouseDown={(event) => event.preventDefault()} // keep Enter free for submitting
      onClick={() => press(key)}
      disabled={finished || busy}
      aria-label={key === 'BACKSPACE' ? 'Sil' : keyState[key] ? `${label}, ${RESULT_LABEL[keyState[key]]}` : label}
      className={`h-12 min-w-0 rounded-md border text-sm font-bold select-none disabled:cursor-default ${wide ? 'flex-[1.8] text-xs' : 'flex-1'} ${
        TILE[keyState[key]] ?? 'border-transparent bg-slate-200 dark:bg-slate-700'
      }`}
    >
      {label}
    </button>
  )

  return (
    <>
      <PageTitle title="Günlük Wordle" subtitle="Günün 5 harfli Türkçe kelimesini 6 denemede bul." />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="card !px-2 sm:!px-5" aria-label="Oyun">
          <div className="mx-auto grid w-fit gap-1.5">
            {board.map((row, rowIndex) => (
              <div key={rowIndex} className="flex gap-1.5">
                {Array.from({ length: WORD_LENGTH }, (_, i) => {
                  const letter = row.letters[i]
                  const mark = row.marks?.[i]
                  return (
                    <div
                      key={i}
                      role="img"
                      aria-label={letter ? `${upper(letter)}${mark ? `, ${RESULT_LABEL[mark]}` : ''}` : 'boş'}
                      data-result={mark}
                      className={`flex size-12 items-center justify-center rounded-md border-2 text-xl font-bold sm:size-14 sm:text-2xl ${
                        TILE[mark] ?? (letter ? 'border-slate-500' : 'border-slate-300 dark:border-slate-700')
                      }`}
                    >
                      {letter ? upper(letter) : ''}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>

          <div className="my-4 min-h-12 text-center" aria-live="polite">
            {message && <Alert type={message.type}>{message.text}</Alert>}
            {game.status === 'WON' && <Alert type="success">Tebrikler! {game.rows.length}. denemede buldunuz. 🎉</Alert>}
            {game.status === 'LOST' && <Alert type="info">Haklarınız bitti. Yarın yeni bir kelime sizi bekliyor.</Alert>}
            {game.status === 'DONE' && <Alert type="info">Bugünkü oyununuzu tamamladınız. Yarın tekrar gelin.</Alert>}
            {game.rows.includes(null) && <p className="muted mt-2">“?” satırları başka bir cihazda yapılan tahminlerdir.</p>}
          </div>

          <div className="mx-auto max-w-xl space-y-1.5">
            {KEY_ROWS.map((row, index) => (
              <div key={row} className="flex gap-0.5 sm:gap-1">
                {index === 2 && keyButton('ENTER', 'GİR', true)}
                {[...row].map((letter) => keyButton(letter, upper(letter)))}
                {index === 2 && keyButton('BACKSPACE', '⌫', true)}
              </div>
            ))}
          </div>
        </section>

        <aside className="space-y-6">
          {stats.error ? (
            <LoadError error={stats.error} onRetry={stats.reload} />
          ) : !stats.data ? (
            <Loading />
          ) : (
            <>
              <section className="card">
                <h2 className="mb-3 font-semibold">İstatistiklerim</h2>
                <dl className="grid grid-cols-3 text-center">
                  {[
                    ['Oyun', stats.data.played],
                    ['Kazanma', `%${stats.data.win_rate}`],
                    ['Seri', stats.data.streak],
                  ].map(([label, value]) => (
                    <div key={label} className="flex flex-col-reverse">
                      <dt className="muted">{label}</dt>
                      <dd className="text-2xl font-bold">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <section className="card">
                <h2 className="mb-3 font-semibold">🏆 Top 3</h2>
                {stats.data.top3.length === 0 ? (
                  <p className="muted">Henüz kazanan yok. İlk siz olun!</p>
                ) : (
                  <ol className="space-y-2">
                    {stats.data.top3.map((entry) => (
                      <li
                        key={entry.user_id}
                        className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${entry.user_id === user.user_id ? 'bg-indigo-50 dark:bg-indigo-950' : ''}`}
                      >
                        <span className="text-xl">{['🥇', '🥈', '🥉'][entry.rank - 1]}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{entry.full_name}</span>
                          <span className="muted">ort. {entry.avg_attempts} deneme</span>
                        </span>
                        <span className="text-sm font-semibold">{entry.wins} galibiyet</span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          )}
        </aside>
      </div>
    </>
  )
}
