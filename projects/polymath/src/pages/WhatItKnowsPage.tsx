/**
 * What it knows about you (api/_lib/portrait.ts): the lines you keep
 * coming back to, each with the notes, projects, lists and answers that
 * show it. Rebuilt every night, so it fills up as you feed it.
 */

import { useEffect, useState } from 'react'
import { api } from '../lib/apiClient'
import { SubtleBackground } from '../components/SubtleBackground'
import { YearLedger } from '../components/you/YearLedger'

interface LineRow { kind: string; id: string; title: string; at?: string }
interface Line { name: string; rows: LineRow[]; first?: string; last?: string }

const KIND: Record<string, string> = { project: 'project', memory: 'note', fragment: 'note', list_item: 'list', answer: 'your answer', article: 'article' }

function month(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

export function WhatItKnowsPage() {
  const [lines, setLines] = useState<Line[] | null>(null)
  const [shifts, setShifts] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    api.get('utilities?resource=portrait', { timeout: 60_000 })
      .then((d: unknown) => {
        const p = (d as { portrait?: { lines?: Line[]; shifts?: string[] } | null }).portrait
        setLines(p?.lines ?? [])
        setShifts(Array.isArray(p?.shifts) ? p!.shifts! : [])
      })
      .catch(() => setFailed(true))
  }, [])

  return (
    <div className="min-h-screen page-bottom">
      <SubtleBackground />
      <div className="max-w-2xl mx-auto px-4 sm:px-6">
        <header className="page-masthead">
          <div className="page-masthead-text">
            <h1 className="page-hero">What it knows.</h1>
          </div>
        </header>

        <YearLedger />

        {shifts.length > 0 && (
          <section className="mb-8">
            <p className="eyebrow mb-2">How you’ve changed</p>
            <div
              className="p-5 rounded-[14px] space-y-2.5"
              style={{
                background: 'var(--butter)',
                color: '#11152a',
                border: '1.5px solid #11152a',
                boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.25)',
              }}
            >
              {shifts.map((shift, idx) => (
                <p
                  key={idx}
                  className="text-[15px] leading-relaxed"
                  style={{ fontFamily: 'var(--brand-font-reading)' }}
                >
                  {shift}
                </p>
              ))}
            </div>
          </section>
        )}

        <div className="mb-6">
          <p className="eyebrow mb-2">What you keep coming back to</p>
          <p
            className="text-[16px] leading-relaxed"
            style={{
              fontFamily: 'var(--brand-font-reading)',
              color: 'var(--brand-text-secondary)',
            }}
          >
            An editorial dossier of the threads you return to. It reads everything you add, every night, so this fills in gently over time.
          </p>
        </div>

        {failed && (
          <div
            className="p-5 rounded-[14px]"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p
              className="text-[15px]"
              style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--brand-text-secondary)' }}
            >
              Couldn&apos;t load your dossier right now. Try again in a moment.
            </p>
          </div>
        )}

        {!failed && lines === null && (
          <div
            className="p-5 rounded-[14px]"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p
              className="text-[15px]"
              style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--mut)' }}
            >
              Reading your notes…
            </p>
          </div>
        )}

        {lines?.length === 0 && (
          <div
            className="p-5 rounded-[14px]"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p
              className="text-[15px]"
              style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--brand-text-secondary)' }}
            >
              Nothing yet. Leave a few more notes and check back tomorrow.
            </p>
          </div>
        )}

        <div className="space-y-3.5">
          {lines?.map((l, i) => {
            const isOpen = open === i
            return (
              <div
                key={l.name}
                className="rounded-[14px] overflow-hidden transition-colors"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                  boxShadow: 'var(--shadow-offset)',
                }}
              >
                <button
                  type="button"
                  className="w-full text-left p-5 flex items-start justify-between gap-4 transition-colors"
                  onClick={() => setOpen(isOpen ? null : i)}
                  aria-expanded={isOpen}
                >
                  <div className="min-w-0">
                    <p className="type-lead" style={{ color: 'var(--txt)' }}>{l.name}</p>
                    <p className="text-[13px] mt-1" style={{ color: 'var(--mut)' }}>
                      {l.rows.length} {l.rows.length === 1 ? 'thread' : 'threads'}
                      {l.first ? ` · since ${month(l.first)}` : ''}
                    </p>
                  </div>
                  <span
                    className="text-[16px] font-bold flex-shrink-0 mt-0.5"
                    style={{ color: 'var(--txt)' }}
                    aria-hidden
                  >
                    {isOpen ? '↑' : '→'}
                  </span>
                </button>

                {isOpen && (
                  <ul
                    className="px-5 pb-5 pt-3 space-y-2.5"
                    style={{ borderTop: '1px solid var(--edge)' }}
                  >
                    {l.rows.map(r => (
                      <li
                        key={r.id}
                        className="text-[15px] leading-relaxed flex items-baseline gap-2.5"
                        style={{
                          fontFamily: 'var(--brand-font-reading)',
                          color: 'var(--brand-text-secondary)',
                        }}
                      >
                        <span
                          className="eyebrow px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{
                            background: 'var(--raised-2)',
                            border: '1px solid var(--edge)',
                            color: 'var(--txt)',
                          }}
                        >
                          {KIND[r.kind] ?? r.kind}
                        </span>
                        <span className="min-w-0">{r.title}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
