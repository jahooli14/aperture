/**
 * UnauthHome — The front door to Theseus.
 *
 * Instead of telling visitors "we connect thoughts", lets them pull a real
 * numbered thread right on the screen across three real crafts — showing
 * how two fragments captured weeks apart collide with checked world facts
 * and turn into a 20-minute studio act or a 5-minute walk episode.
 */

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { ArrowRight, Headphones, Mic, RotateCcw, Sparkles } from 'lucide-react'

interface ThreadSpecimen {
  id: string
  craft: string
  project: string
  pastel: string
  inputs: [
    { kind: string; when: string; text: string },
    { kind: string; when: string; text: string },
  ]
  steps: {
    fact: string
    source: string
    turn?: string
  }[]
  tryIt: string
  episodeTitle: string
  evolution: { started: string; now: string }
}

const SPECIMENS: ThreadSpecimen[] = [
  {
    id: 'mixes',
    craft: 'DJ mixes',
    project: 'Monthly tape mixes',
    pastel: 'var(--lilac)',
    inputs: [
      {
        kind: 'Walk note · 14s',
        when: 'Tuesday',
        text: 'Zebra stripes are like dazzle ships. Maybe they confuse where the animal is heading, not where it is.',
      },
      {
        kind: 'On your shelf',
        when: 'Saved film',
        text: 'Breathless (1960) — Jean-Luc Godard',
      },
    ],
    steps: [
      {
        fact: 'Norman Wilkinson designed naval dazzle paint in 1917 not to hide ships, but to make U-boats misjudge their speed and heading.',
        source: 'checked · Imperial War Museums',
      },
      {
        fact: 'Horseflies fail to land on striped coats because the stripes break up the polarised light they steer by at the last second.',
        source: 'checked · Caro et al., PLOS ONE (2019)',
        turn: 'Your transitions are all long blends right now — stripes that make a beat hard to anticipate could wake up the middle.',
      },
      {
        fact: 'In Breathless, Godard cut frames out of continuous shots instead of dissolving, leaving the seams loud on purpose.',
        source: 'checked · Cahiers du Cinéma',
        turn: 'Cutting straight in on beat one instead of blending 16 bars turns the seam into the hook.',
      },
    ],
    tryIt: 'Cut track 4 in cold on beat one of Mix 5 — no EQ blend.',
    episodeTitle: 'Why every smooth mix needs one abrupt cut · 4m walk',
    evolution: {
      started: 'Record a 1-hour electronic mix once a month.',
      now: 'Short 30-minute mixes built around hard jump-cuts and spoken fragments.',
    },
  },
  {
    id: 'novel',
    craft: 'A novel',
    project: 'Going Analogue',
    pastel: 'var(--mint)',
    inputs: [
      {
        kind: 'Voice note · 22s',
        when: '12 Oct',
        text: 'What if the narrator in the quiet town never gets a name until the last page?',
      },
      {
        kind: 'On your shelf',
        when: '5★ book',
        text: 'Flowers for Algernon — Daniel Keyes',
      },
    ],
    steps: [
      {
        fact: 'In Green Bank, West Virginia, Wi-Fi and cell towers are banned so the radio telescope can listen to deep space.',
        source: 'checked · National Radio Astronomy Observatory',
      },
      {
        fact: 'Daniel Keyes wrote Flowers for Algernon as dated progress reports so the reader notices Charlie changing before Charlie does.',
        source: 'checked · Keyes memoir (1999)',
        turn: 'Keeping your narrator unnamed lets the town’s small routines show who he is before he admits it.',
      },
      {
        fact: 'Alvin Lucier recorded one paragraph in a room, then re-recorded the playback 32 times until only the room’s resonant pitch remained.',
        source: 'checked · I Am Sitting in a Room (1969)',
        turn: 'Each chapter in your rewrite is 12 pages shorter — stripping explanations leaves the town’s hum carrying the plot.',
      },
    ],
    tryIt: 'Write the opening paragraph of Chapter 2 naming three objects in the kitchen and zero feelings.',
    episodeTitle: 'What disappears when a character drops off the map · 5m walk',
    evolution: {
      started: 'An insomniac drops off the internet to finally sleep.',
      now: 'A postman in a radio-quiet town realises the dead letters are addressed to him.',
    },
  },
  {
    id: 'wood',
    craft: 'Woodwork',
    project: 'Carved animals',
    pastel: 'var(--peach)',
    inputs: [
      {
        kind: 'Walk note · 9s',
        when: 'Sunday',
        text: 'Saw a cedar table with raw chisel facets left under the apron. Felt warmer than sanded oak.',
      },
      {
        kind: 'Studio update',
        when: 'Last week',
        text: 'Cut the limewood blank for the duck. Tempted to sand it glass-smooth.',
      },
    ],
    steps: [
      {
        fact: 'Traditional Swedish slöjd spoons are finished straight off the knife — slicing severs wood fibres cleanly so water beads off, while sandpaper tears them fuzzy.',
        source: 'checked · Wille Sundqvist, Swedish Carving Techniques',
      },
      {
        fact: 'Isamu Noguchi left drill and chisel scars on the underside of his basalt sculptures so the hand saw how the stone resisted.',
        source: 'checked · Noguchi Museum archive',
        turn: 'Leaving knife facets on the duck’s flanks keeps the wood alive in a child’s hand instead of feeling like moulded plastic.',
      },
    ],
    tryIt: 'Put the sandpaper away and finish the duck’s back with twelve clean paring-knife strokes.',
    episodeTitle: 'Knife finish vs glass-smooth oak · 4m walk',
    evolution: {
      started: 'Make one painted wooden toy from a template.',
      now: 'Small knife-finished limewood animals with visible facets and milk paint.',
    },
  },
]

export function UnauthHome() {
  const navigate = useNavigate()
  const reduced = Boolean(useReducedMotion())
  const [craftIdx, setCraftIdx] = useState(0)
  const [depth, setDepth] = useState(1)

  const spec = SPECIMENS[craftIdx]
  const visibleSteps = spec.steps.slice(0, depth)
  const canPullMore = depth < spec.steps.length

  const selectCraft = (idx: number) => {
    setCraftIdx(idx)
    setDepth(1)
  }

  return (
    <div
      data-no-dock
      className="min-h-[100dvh] flex flex-col px-5 pt-6 pb-12 max-w-xl mx-auto w-full"
      style={{ backgroundColor: 'var(--brand-bg)', color: 'var(--txt)' }}
    >
      {/* Top masthead */}
      <header className="flex items-center justify-between gap-3 mb-7">
        <div className="flex items-center gap-2.5">
          <img
            src="/favicon.svg"
            alt=""
            className="w-10 h-10 rounded-xl"
            style={{ border: '1.5px solid var(--ink)', boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.22)' }}
          />
          <span
            className="font-display text-[22px] font-bold tracking-tight"
            style={{ color: 'var(--txt)', letterSpacing: '-0.02em' }}
          >
            Theseus
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="quiet-pill min-h-[38px] px-3.5 text-[13px]"
        >
          Sign in
        </button>
      </header>

      {/* Hero hook — plain English, zero buzzwords */}
      <section className="mb-6">
        <h1
          className="font-display text-[34px] sm:text-[40px] leading-[1.06] font-bold tracking-tight"
          style={{ letterSpacing: '-0.025em', color: 'var(--txt)' }}
        >
          No idea wasted.
        </h1>
        <p
          className="mt-3 text-[16px] sm:text-[17px] leading-[1.48]"
          style={{ color: 'var(--brand-text-secondary)' }}
        >
          Drop stray voice notes, books and records you love, and projects in progress.
          They come back joined to true stories from the world — ready to pull further or turn into real work.
        </p>
      </section>

      {/* Primary CTA up front for eager visitors, interactive specimen right below */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 mb-7">
        <button
          type="button"
          onClick={() => navigate('/login?next=/onboarding')}
          className="solid-button flex-1 min-h-[52px] rounded-2xl text-[16px]"
          style={{
            background: 'var(--peach)',
            color: '#11152a',
            border: '1.5px solid #11152a',
          }}
        >
          Start with a thought <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Interactive "Pull the thread" studio specimen */}
      <section aria-label="Interactive thread preview" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="eyebrow">Try pulling a thread</span>
          <div className="inline-flex items-center gap-1.5" role="tablist" aria-label="Sample crafts">
            {SPECIMENS.map((item, idx) => {
              const active = idx === craftIdx
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectCraft(idx)}
                  className="min-h-[34px] px-3 rounded-full text-[12px] font-bold transition-transform active:translate-y-[1px]"
                  style={
                    active
                      ? { background: item.pastel, color: '#11152a', border: '1.5px solid #11152a', boxShadow: '2px 2px 0 rgba(17,21,42,0.22)' }
                      : { background: 'var(--raised)', color: 'var(--brand-text-secondary)', border: '1px solid var(--edge-bold)' }
                  }
                >
                  {item.craft}
                </button>
              )
            })}
          </div>
        </div>

        {/* Two raw inputs captured apart */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {spec.inputs.map((inp, idx) => (
            <div
              key={`${spec.id}-in-${idx}`}
              className="rounded-2xl p-3.5"
              style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] inline-flex items-center gap-1" style={{ color: 'var(--mut)' }}>
                  {idx === 0 ? <Mic className="w-3 h-3" aria-hidden /> : <Sparkles className="w-3 h-3" aria-hidden />}
                  {inp.kind}
                </span>
                <span className="font-mono text-[11px]" style={{ color: 'var(--mut)' }}>{inp.when}</span>
              </div>
              <p
                className="text-[13.5px] leading-snug"
                style={{
                  color: 'var(--txt)',
                  fontFamily: idx === 0 ? 'var(--brand-font-reading)' : 'var(--brand-font-body)',
                  fontStyle: idx === 0 ? 'italic' : 'normal',
                  fontWeight: idx === 0 ? 500 : 600,
                }}
              >
                {idx === 0 ? `“${inp.text}”` : inp.text}
              </p>
            </div>
          ))}
        </div>

        {/* Live Perforated Butter Risograph Ticket */}
        <AnimatePresence mode="wait">
          <motion.div
            key={spec.id}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.2 }}
            className="riso-ticket on-pastel p-4 sm:p-5"
            style={{ background: 'var(--butter)', color: '#11152a' }}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#343a63]">
                {depth > 1 ? `Thread · step ${depth} of ${spec.steps.length}` : 'What comes back'}
              </span>
              <span
                className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full"
                style={{ background: spec.pastel, border: '1px solid #11152a', color: '#11152a' }}
              >
                {spec.project}
              </span>
            </div>

            <ol className="space-y-3">
              {visibleSteps.map((st, i) => {
                const isLatest = i === visibleSteps.length - 1
                return (
                  <motion.li
                    key={`${spec.id}-step-${i}`}
                    initial={reduced || i === 0 ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22 }}
                    className="relative flex gap-2.5"
                  >
                    {visibleSteps.length > 1 && i < visibleSteps.length - 1 && (
                      <span aria-hidden="true" className="absolute left-[10px] top-[22px] bottom-[-12px] w-[1.5px] bg-[#11152a]/30" />
                    )}
                    <span
                      aria-hidden="true"
                      className={`shrink-0 w-[22px] h-[22px] rounded-full border-[1.5px] border-[#11152a] flex items-center justify-center text-[11px] font-bold mt-0.5 ${
                        isLatest ? 'bg-[#11152a] text-[#f7dc79]' : 'bg-white/60 text-[#11152a]'
                      }`}
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p
                        className={isLatest ? 'text-[16px] leading-[1.48] text-[#11152a]' : 'text-[13.5px] leading-snug text-[#343a63]'}
                        style={{ fontFamily: 'var(--brand-font-reading)', fontWeight: 500 }}
                      >
                        {st.fact}
                      </p>
                      {st.turn && isLatest && (
                        <p className="text-[14px] font-semibold leading-snug text-[#11152a] pt-0.5">
                          → {st.turn}
                        </p>
                      )}
                      <p className="font-mono text-[11px] text-[#343a63]">{st.source}</p>
                    </div>
                  </motion.li>
                )
              })}
            </ol>

            <div className="riso-ticket-tear" aria-hidden="true" />

            {depth === spec.steps.length && (
              <div className="mb-3 rounded-xl p-3 bg-white/65 border border-[#11152a]/30 space-y-1">
                <p className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#343a63]">
                  Try it in 20 minutes
                </p>
                <p className="text-[14px] font-semibold leading-snug text-[#11152a]">
                  {spec.tryIt}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {canPullMore ? (
                <button
                  type="button"
                  onClick={() => setDepth(d => d + 1)}
                  className="min-h-[42px] px-4 py-2 rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f7dc79] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.28)] transition-transform active:translate-x-[1px] active:translate-y-[1px] inline-flex items-center gap-1.5"
                >
                  Dig into this <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/login?next=/onboarding')}
                  className="min-h-[42px] px-4 py-2 rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f7dc79] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.28)] inline-flex items-center gap-1.5"
                >
                  Try it with your own notes <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              {depth > 1 ? (
                <button
                  type="button"
                  onClick={() => setDepth(1)}
                  className="min-h-[38px] px-2 text-[12.5px] font-semibold text-[#343a63] hover:text-[#11152a] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Start thread over
                </button>
              ) : (
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#343a63]">
                  Step 1 of {spec.steps.length}
                </span>
              )}
            </div>
          </motion.div>
        </AnimatePresence>

        {/* The other two pillars that make Theseus unlike a notebook: Walk Episodes + Ship of Theseus */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div
            className="rounded-2xl p-3.5 space-y-1"
            style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
          >
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] inline-flex items-center gap-1.5" style={{ color: 'var(--mut)' }}>
              <Headphones className="w-3.5 h-3.5" aria-hidden /> Walk episodes
            </p>
            <p className="text-[13.5px] font-semibold leading-snug" style={{ color: 'var(--txt)' }}>
              {spec.episodeTitle}
            </p>
            <p className="text-[12.5px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              Two hosts debate a real choice in your work through two makers who answered it differently.
            </p>
          </div>

          <div
            className="rounded-2xl p-3.5 space-y-1"
            style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
          >
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: 'var(--mut)' }}>
              Ship of Theseus arc
            </p>
            <p className="text-[12.5px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              <span className="font-semibold" style={{ color: 'var(--txt)' }}>Started:</span> {spec.evolution.started}
            </p>
            <p className="text-[12.5px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              <span className="font-semibold" style={{ color: 'var(--txt)' }}>Now:</span> {spec.evolution.now}
            </p>
          </div>
        </div>
      </section>

      <footer className="mt-8 pt-4 text-center border-t" style={{ borderColor: 'var(--edge)' }}>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="min-h-[44px] inline-flex items-center justify-center px-3 text-[14px]"
          style={{ color: 'var(--mut)' }}
        >
          Already have an account?
          <span
            className="font-semibold underline underline-offset-2 ml-1.5"
            style={{ color: 'var(--txt)' }}
          >
            Sign in
          </span>
        </button>
      </footer>
    </div>
  )
}
