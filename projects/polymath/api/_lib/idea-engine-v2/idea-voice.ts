/**
 * How an Idea Engine idea reads. Pure: prompt text, parsing, and the checks.
 *
 * The engine is a frontier crossover machine, deliberately not about the
 * reader's own projects. What went wrong was the writing, not the pairs.
 * Six emailed ideas in a row were lab protocols written as "we" in long
 * multi-clause sentences ("We grow human white blood cells inside microscopic
 * glass channels and blast them with... a tiny laser"). Nobody reading that
 * on a phone can do it or even picture it. So every idea now carries a
 * `try_it` line a curious person could do or picture this week, and the
 * checks below catch "we", long sentences and lab-only steps before the
 * reviewer ever sees them.
 */

import { PLAIN_ENGLISH_RULES, findVoiceViolations } from '../plain-english.js';
import type { Idea } from './types.js';

export interface IdeaDraft {
  title: string;
  description: string;
  try_it: string;
  reasoning: string;
  tractability_estimate: string;
}

/** Longest sentence we let through, in words. */
export const MAX_SENTENCE_WORDS = 24;
/** Description length cap, in sentences. */
export const MAX_DESCRIPTION_SENTENCES = 3;

const WE_WORDS = /\b(we|we're|we've|we'll|our|ours|us|let's)\b/i;

/** Things only a lab, a clinic or a research group has. */
const LAB_ONLY = new RegExp(
  [
    'lab(oratory)?', 'microscop\\w*', 'petri', 'cultur(e|ed|ing) (cells?|bacteria|tissue)',
    'cell lines?', 'centrifuge', 'pcr', 'sequenc(e|ing) (the |their )?(dna|rna|genome)',
    'mass spectromet\\w*', 'spectromet\\w*', 'fmri', 'eeg', 'mri scanner', 'clean ?room',
    'laser', 'microfluidic\\w*', 'reagents?', 'pipett\\w*', 'mice', 'rats', 'zebrafish',
    'clinical trial', 'ethics approval', 'irb', 'grant', 'supercomputer', 'gpu cluster',
    'particle accelerator', 'recruit \\d+', '\\d+ (volunteers|participants|subjects)',
    'train (a|an|the) (neural network|model|transformer)', 'fine-?tune',
  ].map(w => `\\b(?:${w})\\b`).join('|'),
  'i',
);

const HYPE = /\b(revolutioni[sz]e\w*|groundbreaking|game-?chang\w*|mind-?blowing|breakthrough|cutting-edge|paradigm shift|unlock\w*|harness\w*|supercharg\w*)\b/i;

/** The voice rules, repeated inside every generation prompt. */
export function ideaVoiceBlock(): string {
  return `**HOW TO WRITE IT (the reader is a curious non-specialist reading on a phone):**
${PLAIN_ENGLISH_RULES}

Idea Engine rules on top:
- Plain words do NOT mean a shallow idea. A specialist in both fields should read it and find it new and real: a specific mechanism, result or open question, not a loose likeness.
BAD (shallow): "Your mental models are like metamaterials, because both bend what passes through them."
- Keep the idea on the real frontier. Name the real concept (persistent homology, Maxwell's demon, clonal selection) and explain it in the same sentence in everyday words.
- Talk to the reader as "you". NEVER "we", "our" or "us". You are not a research group.
- Every sentence under ${MAX_SENTENCE_WORDS} words. One idea per sentence. No semicolons, no stacked clauses.
- The description is ${MAX_DESCRIPTION_SENTENCES} sentences at most. Someone should get it in one read.
- No hype: no "revolutionise", "groundbreaking", "breakthrough", "unlock", "harness".
BAD: "We grow human white blood cells inside microscopic glass channels and blast them with a tiny laser to measure how heat changes their decision to attack."
GOOD: "Your immune cells decide to attack faster when they're warm. A fever might be a deadline, not a side effect."
BAD: "By leveraging persistent homology over syntactic dependency graphs we can characterise structural invariants of meaning."
GOOD: "Topology counts the holes in a shape. A sentence that confuses you might have a hole in it too: a word that points at nothing."

**THE TRY-IT LINE (\`try_it\`):** one or two short sentences. Something a curious person could do or picture THIS WEEK with a kitchen, a phone, a walk, a library card or a free website.
It must show THIS idea, not just something in the same area. After doing it the reader should get the crossing better.
Good kinds: a thought experiment; a kitchen-table version; a thing to look for on a walk; a public dataset or free site to open, and what to look at in it.
NEVER a lab protocol. No cultured cells, microscopes, lasers, sequencing, mice, scanners, recruiting volunteers, grants, or "train a model". If the real test needs a lab, give the everyday case where you can see the same thing, or the thought experiment.
BAD: "Culture T-cells at 37 and 40 degrees and count kills under a microscope."
GOOD: "Next time you have a fever, note the hour it peaks and the hour you feel better. Ask how long the fever bought."
BAD: "Build a dependency parser and compute Betti numbers over 10,000 sentences."
GOOD: "Write down a sentence that tripped you up today. Draw an arrow from each 'it' and 'they' to what it means. Is there one with nowhere to land?"

A whole idea done right (different fields, so don't copy it):
{"title": "Ant trails fix their own mistakes like a scratched CD",
 "description": "A CD stores spare bits so it can rebuild the music under a scratch. An ant trail does the same with spare ants: one ant's wrong turn gets outvoted by the scent of the rest. So a colony should have an error rate, and a limit on how much noise it survives.",
 "try_it": "Put a drop of honey a hand's width from an ant trail. Count how many ants follow the first stray before the trail snaps back."}`;
}

/** The JSON the model returns. `shape` carries the mode's own beats. */
export function ideaOutputBlock(titleShape: string, beats: string): string {
  return `**Output a JSON object with exactly these fields:**
{
  "title": "${titleShape.replace(/"/g, "'")}",
  "description": "2-3 short sentences, to 'you'. ${beats.replace(/"/g, "'")}",
  "try_it": "1-2 short sentences: the thing to do or picture this week, no lab",
  "reasoning": "1 sentence: why this crossing is new",
  "tractability_estimate": "1-5 (5 = a curious person can try a small version this week)"
}`;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** Read the model's JSON. Throws if the parts the idea needs are missing. */
export function readIdeaDraft(text: string): IdeaDraft {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error(`Response does not contain JSON object: ${text.substring(0, 200)}`);
  }
  const parsed = JSON.parse(text.substring(start, end + 1)) as Record<string, unknown>;
  const draft: IdeaDraft = {
    title: str(parsed.title),
    description: str(parsed.description),
    try_it: str(parsed.try_it),
    reasoning: str(parsed.reasoning),
    tractability_estimate: str(parsed.tractability_estimate) || String(parsed.tractability_estimate ?? '3'),
  };
  if (!draft.title || !draft.description || !draft.reasoning) {
    throw new Error('Response missing required fields');
  }
  return draft;
}

export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?]["'\u2019\u201d)]*)\s+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

export function isLabOnly(tryIt: string): boolean {
  return LAB_ONLY.test(tryIt);
}

/**
 * Everything wrong with a draft, in plain words, so a retry can be told
 * exactly what to fix. Domain names are allowed to use their own words
 * (an algebraic topology idea may say "topology").
 */
export function ideaVoiceProblems(draft: IdeaDraft, domains: readonly string[] = []): string[] {
  const problems: string[] = [];
  const reader = [draft.title, draft.description, draft.try_it].join(' ');
  if (WE_WORDS.test(reader)) problems.push('Says "we", "our" or "us". Write to "you".');
  if (!draft.try_it) problems.push('No try_it line.');
  else if (isLabOnly(draft.try_it)) problems.push(`The try_it line needs a lab: "${draft.try_it}". Give something doable at home or on a walk.`);
  const descSentences = sentences(draft.description);
  if (descSentences.length > MAX_DESCRIPTION_SENTENCES) {
    problems.push(`Description is ${descSentences.length} sentences. Use ${MAX_DESCRIPTION_SENTENCES} at most.`);
  }
  for (const s of [...descSentences, ...sentences(draft.try_it)]) {
    if (wordCount(s) > MAX_SENTENCE_WORDS) problems.push(`Sentence too long (${wordCount(s)} words): "${s}"`);
    if (s.includes(';')) problems.push(`Semicolon: "${s}". Split it.`);
  }
  if (HYPE.test(reader)) problems.push(`Hype word: "${reader.match(HYPE)?.[0]}".`);
  const domainText = domains.join(' ').toLowerCase().replace(/_/g, ' ');
  for (const v of findVoiceViolations(reader)) {
    const word = v.replace(/^.*?"([^"]+)".*$/, '$1').toLowerCase();
    if (!domainText.includes(word)) problems.push(`Banned phrase: ${v}`);
  }
  return problems;
}

/** The stored try-it line. Older ideas have none and are shown without it. */
export function tryItOf(idea: Pick<Idea, 'metadata'>): string {
  const t = idea.metadata?.try_it;
  return typeof t === 'string' ? t.trim() : '';
}
