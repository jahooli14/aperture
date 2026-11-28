import { useState } from 'react'

/**
 * One-off corpus catch-up.
 *
 * Embeddings and fragments heal on a small daily allowance — correct as a
 * steady state, useless for a backlog of thoughts that never got a vector
 * (embedding writes were being rejected for a long time, and fragments can
 * only attach to a thought that has one). This runs the same two passes with
 * no daily cap, calling the endpoint repeatedly because each call works in a
 * slice that fits the function's time budget.
 *
 * It's here rather than on a schedule on purpose: it's a repair, not a
 * routine, and the daily caps stay where they are.
 */
export function CatchUpRow() {
  const [running, setRunning] = useState(false)
  const [embeddings, setEmbeddings] = useState(0)
  const [fragments, setFragments] = useState(0)
  const [finished, setFinished] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  const run = async () => {
    setRunning(true)
    setFailed(null)
    setFinished(false)
    let totalEmbeddings = 0
    let totalFragments = 0

    try {
      // Each call is a short slice, so there are many more of them than the
      // one-big-request version this replaced — that one exceeded the
      // platform's function ceiling and died as an undiagnosable "Failed to
      // fetch". Bounded so a bug on either side can't spin here forever.
      for (let pass = 0; pass < 250; pass++) {
        // A slice that hasn't answered in 45s isn't coming back; say so
        // rather than hanging on a dead connection.
        const controller = new AbortController()
        const timer = window.setTimeout(() => controller.abort(), 45_000)
        let res: Response
        try {
          res = await fetch('/api/utilities?resource=catch-up', {
            method: 'POST',
            signal: controller.signal,
          })
        } finally {
          window.clearTimeout(timer)
        }
        if (!res.ok) {
          // The body says what actually went wrong; a bare status code sent
          // us guessing at a 404 that could have been any of three things.
          const body = await res.text().catch(() => '')
          throw new Error(body ? `${res.status}: ${body.slice(0, 200)}` : `Server said no (${res.status})`)
        }
        const data = await res.json() as {
          embeddings_created: number
          fragments_attached: number
          errors?: number
          last_error?: string | null
          done: boolean
        }
        totalEmbeddings += data.embeddings_created
        totalFragments += data.fragments_attached
        setEmbeddings(totalEmbeddings)
        setFragments(totalFragments)

        // Nothing done AND errors means the work is failing, not finished.
        // Saying "done · 0" there would hide the only useful information.
        if (data.errors && data.embeddings_created === 0 && data.fragments_attached === 0) {
          setFailed(data.last_error ? `Stopped: ${data.last_error}` : 'Stopped: every attempt failed.')
          break
        }

        if (data.done) { setFinished(true); break }
      }
    } catch (err) {
      // "Failed to fetch" and an abort both mean the request never completed,
      // which reads as a mystery unless it's named.
      const raw = err instanceof Error ? err.message : 'Something went wrong.'
      setFailed(
        raw === 'Failed to fetch' || raw.includes('abort')
          ? 'The request never completed — the server may have timed out. Progress so far is saved; press again to carry on.'
          : raw
      )
    } finally {
      setRunning(false)
    }
  }

  return (
    <div
      className="w-full p-4 rounded-xl border"
      style={{ background: 'var(--glass-surface)', borderColor: 'var(--glass-surface)' }}
    >
      <p className="text-sm font-semibold text-[var(--brand-text-primary)] mb-1">Catch the corpus up</p>
      <p className="text-[12px] mb-3" style={{ color: 'var(--brand-text-secondary)', opacity: 0.87 }}>
        Gives every older thought its embedding and attaches the fragments the
        daily job would take months to reach. Search and the questions on the
        home card both read these. Safe to run more than once; it only ever
        adds what's missing.
      </p>

      <button
        onClick={run}
        disabled={running}
        className="px-3.5 py-2 rounded-lg text-[12px] font-medium disabled:opacity-50"
        style={{
          background: 'rgba(var(--brand-primary-rgb), 0.12)',
          border: '1px solid rgba(var(--brand-primary-rgb), 0.32)',
          color: 'rgb(var(--brand-primary-rgb))',
        }}
      >
        {running ? 'Working…' : finished ? 'Run it again' : 'Catch up'}
      </button>

      {(running || finished || embeddings > 0 || fragments > 0) && (
        <p className="text-[12px] mt-2" style={{ color: 'var(--brand-text-secondary)', opacity: 0.9 }}>
          {embeddings} embedded · {fragments} fragments attached
          {finished ? ' · done' : running ? ' · still going' : ''}
        </p>
      )}

      {failed && (
        <p className="text-[12px] mt-2" style={{ color: 'var(--brand-text-secondary)', opacity: 0.9 }}>
          {failed}
        </p>
      )}
    </div>
  )
}

