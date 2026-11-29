/**
 * The standing question — the app's diffuse-thinking half.
 *
 * A session is focused time: you sit down, you work, you stop. This is the
 * other mode. One question about one project, put in front of you when you
 * open the app and left there for days, so it can be carried around and
 * answered on a walk rather than at a desk. Nothing here is a task and
 * nothing is due.
 *
 * It sits at the TOP of the answer card, above the session, and stays small:
 * a label, a line, and a quiet row of two. It's the thing you read on the way
 * past, not the thing you act on — the session below it is the action, and
 * this must never grow big enough to compete with it. Reading it and doing
 * nothing is the normal outcome.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { VoiceInput } from '../VoiceInput'
import { freshNoteLabel } from '../../lib/freshNote'
import { haptic } from '../../utils/haptics'
import { api } from '../../lib/apiClient'
import { splitSentences } from '../../lib/takeText'
import { useProjectStore } from '../../stores/useProjectStore'
import { MAX_THEMES, readThemes } from '../../lib/projectThemes'
import { WalkEpisode } from './WalkEpisode'
import { CarryFullScreen } from './CarryFullScreen'
import { CarryExtras, readCarrying, setCarrying } from './CarryExtras'

const FORM_LABELS: Record<string, string> = {
  thought_experiment: 'A thought experiment',
  constraint: 'Try this',
  fact: 'A fact',
  idea: "An idea only you'd make",
}

export interface StandingQuestionSpark {
  id: string
  type: string
  text: string
  project_id: string | null
  projects?: { title: string } | null
  /** What the question was built from -- what was put next to what. */
  sources?: { kind: string; title: string; at?: string; url?: string }[] | null
  /** What they'd do differently if it's right (sparks.stake). */
  stake?: string | null
  /** How strongly the judge backed it, 0-100. Shown quietly. */
  score?: number | null
  /** Which form the daily item takes (take-form.ts); null on older ones. */
  form?: 'thought_experiment' | 'constraint' | 'fact' | 'idea' | null
  /** The lines of the thread before this one, oldest first (mull-thread.ts). */
  earlier?: string[] | null
}

/** Every spark is a question now. The one kind that wasn't -- the
 *  forgotten-project offer, "you set down X N months ago" -- is gone:
 *  elapsed time is a fact about the calendar, not a reason to care, and it
 *  only ever appeared when the channel had found no insight at all. */
export function isStandingQuestion(spark: { type: string } | null | undefined): boolean {
  return !!spark
}

export type Stance = 'yes' | 'no' | 'sort_of'

// A take gets yes / no / sort of; an older question gets "answer it".
// The hint is what's worth saying after each tap -- "Say why" is already
// the line above the box, so the placeholder asks the next thing.
const STANCES: { id: Stance; label: string; hint: string }[] = [
  { id: 'yes', label: 'yes', hint: 'What would you do differently?' },
  { id: 'no', label: 'no', hint: "What's actually true?" },
  { id: 'sort_of', label: 'sort of', hint: 'Where does it break?' },
]

const quietActionStyle = { color: 'rgb(var(--brand-primary-rgb))' }

export function StandingQuestion() {
  const [spark, setSpark] = useState<StandingQuestionSpark | null>(null)
  const [answering, setAnswering] = useState(false)
  // Tap the item to read it full screen: the one calm view (CarryFullScreen).
  const [fullScreen, setFullScreen] = useState(false)
  const [, setCarryTick] = useState(0)
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [rerolling, setRerolling] = useState(false)
  // "Go further": the next step of this thread, written and fact-checked
  // on the spot (mull-thread.ts). What they said back, if anything, steers it.
  const [furthering, setFurthering] = useState(false)
  const [more, setMore] = useState(false)
  const [lastAnswer, setLastAnswer] = useState('')
  // A take is a claim, so the first reaction is a stance, tapped. Saying why
  // is optional and comes second.
  const [stance, setStance] = useState<Stance | null>(null)
  const [receipt, setReceipt] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  // The regular bar has a high floor and a high ceiling on purpose — see
  // CLAUDE.md. Once a reroll comes back with nothing under it, this offers
  // one deliberate way past it rather than leaving "nothing else worth
  // asking yet" as the end of the road. A second, explicit tap, so the
  // corpus never runs out of *something* to ask even when it's run out of
  // the good stuff — handy for a demo, or just a slow week.
  // The one question back. A computed fact can be true and still be out of
  // date — "you gave up on it in January" is arithmetic, whether that is
  // still how they think about it is only knowable from them. Two turns,
  // never more: this gets answered on a walk or not at all.
  const [followUp, setFollowUp] = useState<string | null>(null)
  const [followUpText, setFollowUpText] = useState('')
  const [asking, setAsking] = useState(false)
  // Which reason the model gave for asking the follow-up -- 'correction'
  // means their first answer already told us a question's premise was
  // wrong. Carried through to `save` so the note gets tagged and can feed
  // future questions (spark-followup.ts, mull-generator.ts's loadCorrections).
  const [followUpReason, setFollowUpReason] = useState<'correction' | 'next_step' | null>(null)
  const [loaded, setLoaded] = useState(false)
  // After a yes, the line it suggests doing can be kept on the project:
  // the take goes from something read on a walk to something it is steering
  // by (ProjectThemes). One tap, only when there is room.
  const [kept, setKept] = useState<'idle' | 'saving' | 'kept' | 'failed'>('idle')
  const keptProject = useProjectStore(st => st.allProjects.find(p => p.id === spark?.project_id))
  // The block loads after the card has already painted, so it used to snap in
  // and shove the project section down in one frame. It now mounts closed and
  // opens a beat later (.reveal in theme.css), so everything below slides down.
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!loaded) return
    const t = setTimeout(() => setShown(true), 30)
    return () => clearTimeout(t)
  }, [loaded])
  const reveal = (node: ReactNode) => (
    <div className="reveal" data-open={shown}>
      <div>{node}</div>
    </div>
  )

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        // AttentionSlot's own fallback chain hits this exact same endpoint
        // on the same home render -- api.get's cache+dedup (apiClient.ts)
        // means whichever of the two asks first is the only one that
        // actually goes over the network.
        const data = await api.get('utilities?resource=today') as { spark: StandingQuestionSpark | null }
        if (cancelled) return
        if (data.spark && isStandingQuestion(data.spark)) { setSpark(data.spark); setMore(readCarrying() === data.spark.id) }
        setLoaded(true)
      } catch {
        // Offline or slow: show the "give me something to think about"
        // button anyway, so there's a way to try again.
        if (!cancelled) setLoaded(true)
      }
    }
    void load()
    // Onboarding bakes the first question after home may already be open.
    window.addEventListener('sparkBaked', load)
    return () => { cancelled = true; window.removeEventListener('sparkBaked', load) }
  }, [])

  /** Save their turns and close the card. */
  const save = async (turns: string[]) => {
    if (!spark) return
    setSubmitting(true)
    try {
      // No inner .catch here. It used to swallow everything -- a 401, a 500
      // from either insert, a timeout -- and then show "Saved." anyway, which
      // also made the outer catch unreachable. Answering is the one thing
      // this card exists for; claiming it worked when it didn't is the worst
      // thing it can do, because the user has no other copy of what they said.
      const data = await api.post('utilities?resource=respond', {
        spark_id: spark.id, response_text: turns[0], turns,
        is_correction: followUpReason === 'correction' || (stance === 'no' && turns.length > 0),
        stance,
      }) as { project_title?: string; processed?: boolean }
      haptic.success()
      setLastAnswer(turns.join(' ').trim())
      setReceipt(
        turns.length === 0
          // A bare "no" is the most useful tap there is: the next take is
          // told this one was wrong (mull-generator.ts, tapLines).
          ? stance === 'no' ? 'Noted. Wrong is useful too.' : 'Noted.'
          : data.project_title
          ? `Saved. It'll be there next time you sit down to ${data.project_title}.`
          : 'Saved.'
      )
    } catch {
      haptic.error()
      // The text stays in the box, so it can be sent again.
      setNote("That didn't send. Your answer is still here — try again.")
      setSubmitting(false)
    }
  }

  const respond = async () => {
    if (!spark) return
    // A take can be answered with the tap alone. Nothing they said means
    // nothing is saved as a note, only the stance.
    if (!text.trim()) {
      if (stance) await save([])
      return
    }
    // "No" already is the correction -- nothing to hunt for with a follow-up.
    if (stance === 'no') {
      await save([text])
      return
    }
    // Ask one thing back before saving — but never let that stand between
    // them and a saved answer. If the follow-up call fails or has nothing
    // to ask, this just saves, which is exactly what it did before.
    setAsking(true)
    setFollowUpReason(null)
    try {
      const data = await api.post('utilities?resource=spark-followup', {
        spark_id: spark.id, answer: text,
      }) as { question?: string | null; reason?: 'correction' | 'next_step' | null }
      if (data.question) {
        haptic.light()
        setFollowUp(data.question)
        setFollowUpReason(data.reason ?? null)
        setAsking(false)
        return
      }
    } catch {
      // Nothing to ask, or could not ask. Save what they said.
    }
    setAsking(false)
    await save([text])
  }

  /** Clear everything about the take on the card before the next one. */
  const resetFor = (next: StandingQuestionSpark) => {
    setSpark(next)
    setFullScreen(false)
    setAnswering(false)
    setText('')
    setStance(null)
    setFollowUp(null)
    setFollowUpText('')
    setFollowUpReason(null)
    setKept('idle')
    setReceipt(null)
    setSubmitting(false)
  }

  const further = async (answer?: string) => {
    if (!spark) return
    setFurthering(true)
    setNote(null)
    try {
      // A draft plus a web check on its fact: seconds, not milliseconds.
      const data = await api.post('utilities?resource=spark-further', { spark_id: spark.id, answer }, { timeout: 90_000 }) as {
        spark?: StandingQuestionSpark | null
      }
      if (data.spark) {
        haptic.light()
        resetFor(data.spark)
        setLastAnswer('')
      } else {
        setNote("Couldn't find a next step that checked out. Try again.")
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status
      setNote(status === 408 ? 'That took too long. Try again.' : "Couldn't reach the server.")
    } finally {
      setFurthering(false)
    }
  }

  const reroll = async (retry = false) => {
    setRerolling(true)
    setNote(null)
    try {
      // A reroll is one model call over the whole corpus, which can run well
      // past the client's default 30s. The server allows 300s; stopping at 30
      // abandoned bakes that were still working and called it "unreachable".
      const data = await api.post('utilities?resource=reroll-spark', {}, { timeout: 120_000 }) as {
        rerolled?: boolean
        slow?: boolean
        spark?: StandingQuestionSpark
      }
      if (data.rerolled && data.spark) {
        haptic.light()
        // Restock behind it. Nobody waits on this, and it fails quietly: the
        // next tap just generates live instead.
        void api.post('utilities?resource=topup-bank', {}, { timeout: 120_000 }).catch(() => undefined)
        resetFor(data.spark)
      } else {
        // Nothing came back (a rare run of bad luck, not a verdict on the
        // notes). Never say so: quietly ask once more; if that is empty too,
        // the button just returns and the take you had stays.
        if (!retry) await reroll(true)
      }
    } catch (err) {
      // A rejected request and an unreachable one are different problems and
      // only one of them is worth retrying. Saying "couldn't reach the
      // server" for both sent four days of debugging at the network when the
      // server was answering every time -- with a 500, because `mull` was
      // missing from the sparks type constraint.
      const status = (err as { status?: number } | null)?.status
      setNote(
        status && status >= 500
          ? 'Something broke writing that one.'
          : status === 408
            ? 'That took too long. Try again.'
            : "Couldn't reach the server."
      )
    } finally {
      setRerolling(false)
    }
  }

  // Nothing standing. This used to render nothing at all, which hid the one
  // control that fixes it: questions are baked by a daily cron, so a silent
  // bake — or a question you just answered — left no question and no way to
  // ask for one until tomorrow. An empty block with a way in is the whole
  // difference between a feature that works on demand and one you wait for.
  if (!spark) {
    if (!loaded) return reveal(null)
    return reveal(
      <div>
        <p
          className="text-[11px] font-medium uppercase tracking-[0.14em] mb-1.5"
          style={{ color: 'var(--brand-text-muted)' }}
        >
          one thing to carry
        </p>
        <button
          className="text-[15px] font-medium py-1 transition-opacity hover:opacity-80 disabled:opacity-50"
          style={{ color: 'rgb(var(--brand-primary-rgb))' }}
          disabled={rerolling}
          onClick={() => reroll()}
        >
          {rerolling ? 'thinking…' : 'give me something to think about'}
        </button>
        {note && (
          <p className="text-[13px] mt-1.5" style={{ color: 'var(--brand-text-secondary)' }}>
            {note}
          </p>
        )}
      </div>
    )
  }

  // A yes (or "sort of") on a take about a project can be kept: the line
  // it suggests becomes one of that project's Keep in mind lines.
  const keepLine = (spark.stake ?? '').replace(/\s+/g, ' ').trim().replace(/\.$/, '')
  const keptThemes = readThemes(keptProject?.metadata)
  const canKeep = !!keptProject && !!keepLine && (stance === 'yes' || stance === 'sort_of')
    && keptThemes.length < MAX_THEMES && !keptThemes.some(t => t.text.toLowerCase() === keepLine.toLowerCase())

  const keepIt = async () => {
    if (!keptProject) return
    setKept('saving')
    try {
      await api.post('utilities?resource=themes', {
        project_id: keptProject.id, action: 'set', themes: [...keptThemes.map(t => t.text), keepLine],
      })
      await useProjectStore.getState().fetchProjects()
      haptic.success()
      setKept('kept')
    } catch {
      setKept('failed')
    }
  }

  if (receipt) {
    return reveal(
      <div>
        <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{receipt}</p>
        {kept === 'kept' ? (
          <p className="text-[13px] mt-1.5" style={{ color: 'var(--brand-text-secondary)' }}>
            Kept. It's on {keptProject?.title} now.
          </p>
        ) : canKeep ? (
          <button
            className="text-left text-[13px] mt-1.5 leading-snug transition-opacity hover:opacity-90 disabled:opacity-40"
            style={quietActionStyle}
            disabled={kept === 'saving'}
            onClick={() => { void keepIt() }}
          >
            {kept === 'saving' ? 'Keeping…' : kept === 'failed' ? "Couldn't keep that. Try again: " : 'Add as a thread: '}
            <span className="font-medium">{keepLine}</span>
          </button>
        ) : null}
        {/* What they said is the best place to go next from. */}
        <button
          className="block text-left text-[13px] font-medium min-h-[40px] mt-1 transition-opacity hover:opacity-90 disabled:opacity-40"
          style={quietActionStyle}
          disabled={furthering}
          onClick={() => { void further(lastAnswer || undefined) }}
        >
          {furthering ? 'following it…' : lastAnswer ? 'go further from what you said' : 'go further'}
        </button>
        {note && <p className="text-[13px] mt-1" style={{ color: 'var(--brand-text-secondary)' }}>{note}</p>}
      </div>
    )
  }

  const projectTitle = spark.projects?.title ?? null
  // Where it came from (their notes), and the page that backs its fact.
  const origin = (spark.sources ?? []).filter(x => x.kind !== 'link')
  const link = (spark.sources ?? []).find(x => x.kind === 'link' && x.url)
  const freshNote = freshNoteLabel(spark.sources)

  return reveal(
    <div>
      <div className="mb-2">
        <div className="flex items-center justify-between gap-2">
          <p
            className="text-[11px] font-medium uppercase tracking-[0.14em] leading-snug truncate"
            style={{ color: 'var(--brand-text-muted)' }}
          >
            one thing to carry · {FORM_LABELS[spark.form ?? ''] ?? 'to mull'}
          </p>
          {typeof spark.score === 'number' && (
            <span
              className="text-[11px] font-medium shrink-0 tabular-nums"
              style={{ color: 'var(--brand-text-muted)' }}
              title="How strongly the check backed this one"
            >
              {spark.score}%
            </span>
          )}
        </div>
        {projectTitle && (
          <p
            className="text-[12px] font-medium truncate mt-0.5"
            style={{ color: 'var(--brand-text-secondary)' }}
          >
            {projectTitle}
          </p>
        )}
      </div>

      {/* The one ethereal thing on the page: italic, pale, a faint halo,
          and each sentence surfaces out of a blur in turn (.mull-text /
          .mull-line in theme.css). It settles sharp and still, so it's
          dreamy on arrival and readable at rest. Keyed on the spark so a
          new question arrives the same way. */}
      {/* The thread so far: each earlier line, quiet, then the newest one. */}
      {(spark.earlier?.length ?? 0) > 0 && (
        <div className="mt-0.5 mb-1 space-y-0.5">
          {spark.earlier!.slice(-4).map((line, i) => (
            <p key={i} className="text-[13px] leading-snug" style={{ color: 'var(--brand-text-muted)' }}>{line}</p>
          ))}
        </div>
      )}

      <p
        key={spark.id}
        className="mull-text text-[16px] leading-[1.45] mt-0.5 cursor-pointer"
        role="button"
        tabIndex={0}
        aria-label="Read it full screen"
        onClick={() => setFullScreen(true)}
        onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFullScreen(true) } }}
      >
        {splitSentences(spark.text).map((line, i) => (
          <span key={i} className="mull-line" style={{ animationDelay: `${0.2 + i * 0.9}s` }}>
            {line}{' '}
          </span>
        ))}
      </p>

      {freshNote && (
        <p className="text-[13px] mt-1" style={{ color: 'var(--brand-text-secondary)' }}>{freshNote}</p>
      )}

      {link && (
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-[13px] mt-1 transition-opacity hover:opacity-90"
          style={quietActionStyle}
        >
          read: {link.title} ↗
        </a>
      )}

      {/* Two quiet words, not two buttons. Answering is opt-in — the voice
          box only appears once you've got something to say, so the resting
          state of this whole block is three lines. */}
      {!answering && (
        <div className="mt-1.5 space-y-1.5">
        {spark.stake ? (
          // An older take (a claim with a stake) still gets yes / no / sort of.
          <div className="flex flex-wrap items-center gap-2">
            {STANCES.map(st => (
              <button
                key={st.id}
                className="quiet-pill min-h-[40px] px-4 text-[14px] font-medium transition-opacity hover:opacity-90"
                style={quietActionStyle}
                onClick={() => { haptic.light(); setStance(st.id); setAnswering(true) }}
              >
                {st.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            className="text-[13px] min-h-[40px] px-2 transition-opacity hover:opacity-90"
            style={quietActionStyle}
            onClick={() => { setStance(null); setAnswering(true) }}
          >
            say something
          </button>
          <button
            className="text-[13px] min-h-[40px] px-2 transition-opacity hover:opacity-90 disabled:opacity-30"
            style={{ color: 'var(--brand-text-muted)' }}
            disabled={rerolling || furthering}
            onClick={() => reroll()}
          >
            {rerolling ? 'thinking…' : 'something else'}
          </button>
          {/* A line of a rabbit hole: the one thing to do is pull it. */}
          <button
            className="quiet-pill min-h-[40px] px-4 text-[14px] font-medium transition-opacity hover:opacity-90 disabled:opacity-40"
            style={quietActionStyle}
            disabled={furthering || rerolling}
            onClick={() => { haptic.light(); void further() }}
          >
            {furthering ? 'following it…' : 'go further'}
          </button>
        </div>
        {/* The rest is one quiet row, so the card stays calm before a walk. */}
        <button
          type="button"
          className="text-[13px] min-h-[40px] px-2"
          style={{ color: 'var(--brand-text-muted)' }}
          aria-expanded={more}
          onClick={() => setMore(m => !m)}
        >
          {more ? 'less' : 'more: walk episode, that landed'}
        </button>
        {more && (
          <>
            <WalkEpisode sparkId={spark.id} />
            <CarryExtras key={spark.id} sparkId={spark.id} carrying={readCarrying() === spark.id} />
          </>
        )}
        </div>
      )}

      {fullScreen && (
        <CarryFullScreen
          text={spark.text}
          form={spark.form}
          label={`one thing to carry · ${FORM_LABELS[spark.form ?? ''] ?? 'to mull'}`}
          from={origin.map(x => x.title).filter(Boolean).join(' + ')}
          onClose={() => setFullScreen(false)}
          onCarry={() => { setCarrying(spark.id); setFullScreen(false); setCarryTick(t => t + 1) }}
        />
      )}

      {note && (
        <p className="text-[11px] mt-1.5" style={{ color: 'var(--brand-text-muted)' }}>
          {note}
        </p>
      )}

      {/* The one question back. Skipping is a first-class option and sits
          next to Done, not hidden — a follow-up they cannot escape is worse
          than no follow-up, and their first answer is already safe either
          way (it saves whichever button they press). */}
      {followUp && (
        <div className="mt-3">
          <p
            className="text-[13px] leading-[1.45] mb-2"
            style={{ color: 'var(--brand-text-secondary)', textWrap: 'pretty' }}
          >
            {followUp}
          </p>
          <VoiceInput onTranscript={t => setFollowUpText(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
          {/* Talk or type — voice being the only way in left this
              unanswerable without a mic. */}
          <textarea
            value={followUpText}
            onChange={e => setFollowUpText(e.target.value)}
            placeholder="Or type it..."
            rows={2}
            className="field w-full mt-2 px-3 py-2 text-sm resize-none"
          />
          <div className="flex items-center gap-3 mt-2">
            <button
              className="px-3 py-1.5 rounded-lg text-[13px] font-medium disabled:opacity-50"
              style={{
                background: 'rgba(var(--brand-primary-rgb), 0.12)',
                border: '1px solid rgba(var(--brand-primary-rgb), 0.32)',
                color: 'rgb(var(--brand-primary-rgb))',
              }}
              disabled={submitting}
              onClick={() => save(followUpText.trim() ? [text, followUpText] : [text])}
            >
              {submitting ? 'Saving…' : 'Done'}
            </button>
            <button
              className="text-[13px] transition-opacity hover:opacity-90 disabled:opacity-30"
              style={quietActionStyle}
              disabled={submitting}
              onClick={() => save([text])}
            >
              skip
            </button>
          </div>
        </div>
      )}

      {answering && !followUp && (
        <div className="mt-2.5">
          {stance && (
            <p className="text-[13px] mb-1.5" style={{ color: 'var(--brand-text-secondary)' }}>
              You said <span className="font-medium" style={{ color: 'rgb(var(--brand-primary-rgb))' }}>
                {STANCES.find(st => st.id === stance)?.label}
              </span>. Say why, or just save it.
            </p>
          )}
          <VoiceInput onTranscript={t => setText(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
          {/* Talk or type — voice being the only way in left this
              unanswerable without a mic. */}
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={STANCES.find(st => st.id === stance)?.hint ?? 'Or type it...'}
            rows={2}
            className="field w-full mt-2 px-3 py-2 text-sm resize-none"
          />
          <div className="flex items-center gap-3 mt-2">
            {(text || stance) && (
              <button
                className="px-3 py-1.5 rounded-lg text-[13px] font-medium disabled:opacity-50"
                style={{
                  background: 'rgba(var(--brand-primary-rgb), 0.12)',
                  border: '1px solid rgba(var(--brand-primary-rgb), 0.32)',
                  color: 'rgb(var(--brand-primary-rgb))',
                }}
                disabled={submitting || asking}
                onClick={respond}
              >
                {asking ? 'One sec…' : submitting ? 'Saving…' : 'Done'}
              </button>
            )}
            <button
              className="text-[13px] transition-opacity hover:opacity-90"
              style={quietActionStyle}
              onClick={() => { setAnswering(false); setText(''); setStance(null) }}
            >
              leave it
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
