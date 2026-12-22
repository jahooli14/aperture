import { GoogleGenerativeAI } from '@google/generative-ai';
import type { Idea, OpusVerdict, RejectionCategory } from './types.js';
import { MODELS } from './models.js';
import { thinkingFragment } from '../gemini-thinking.js';
import { isLabOnly, tryItOf } from './idea-voice.js';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

function getGenAI() {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not configured');
  }
  return new GoogleGenerativeAI(GEMINI_API_KEY);
}

function getReviewerModel() {
  return getGenAI().getGenerativeModel({ model: MODELS.REVIEW });
}

function getFlashGateModel() {
  return getGenAI().getGenerativeModel({ model: MODELS.FILTER });
}

export interface FlashGateVerdict {
  pass: boolean;
  reasoning: string;
  rejection_category?: RejectionCategory;
}

/**
 * Stage-1 review: cheap mid-tier Gemini Flash pass that filters obvious junk
 * so the slower, more expensive Pro reviewer only sees candidates worth its
 * time. Bias is towards PASS — Pro has the final say on borderline calls.
 */
export async function flashGateIdea(idea: Idea): Promise<FlashGateVerdict> {
  const tryIt = tryItOf(idea);
  // Checked, not just asked for: a lab protocol can't be done by the reader.
  if (tryIt && isLabOnly(tryIt)) {
    return { pass: false, reasoning: `The try-it line needs a lab: ${tryIt}`, rejection_category: 'not_tractable' };
  }
  const prompt = `You are the first-pass gate in a two-stage idea review pipeline. A stronger reviewer comes after you. Your only job is to filter out obviously bad ideas. Lean towards PASS: if it's borderline or you're uncertain, PASS it through. The next reviewer makes the final call.

**Idea:**
Title: ${idea.title}
Description: ${idea.description}
Try it: ${tryIt || 'N/A'}
Reasoning: ${idea.reasoning || 'N/A'}
Domain Pair: ${idea.domain_pair.join(' × ')}
Frontier Mode: ${idea.frontier_mode}

**REJECT only if clearly bad:**
- Jargon-heavy with no substance (e.g. "modular", "paradigm", "leverage", "systemic", "polymorphic", "cascading", "entropy", "robust control" used without concrete specifics)
- Too vague to act on — no clear thing you could actually *do*
- Completely not novel, well-trodden ground
- Requires years of unsolved fundamental research to even attempt
- Fundamentally flawed approach
- Lab-only: the only way to try or see it needs a lab, a clinic, special equipment or a research team (not_tractable)

**Otherwise PASS.**

**Respond with ONLY the JSON object below, no additional text:**
{
  "verdict": "PASS" | "REJECT",
  "reasoning": "1-2 sentences in plain language",
  "rejection_category": "poor_fit" | "not_novel" | "wrong_approach" | "too_vague" | "not_tractable" (only if REJECT)
}`;

  const result = await getFlashGateModel().generateContent({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 500,
      responseMimeType: 'application/json',
      ...thinkingFragment('minimal'),
    },
  });

  const text = result.response.text();
  const startIdx = text.indexOf('{');
  const endIdx = text.lastIndexOf('}');

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error(`Flash gate: no valid JSON braces (len: ${text.length})`);
  }

  const parsed = JSON.parse(text.substring(startIdx, endIdx + 1));

  if (!['PASS', 'REJECT'].includes(parsed.verdict)) {
    throw new Error(`Invalid flash gate verdict: ${parsed.verdict}`);
  }

  return {
    pass: parsed.verdict === 'PASS',
    reasoning: parsed.reasoning,
    rejection_category: parsed.rejection_category as RejectionCategory | undefined,
  };
}

/** The full review prompt, exported so it can be run by hand against a model. */
export function reviewPrompt(idea: Idea): string {
  const tryIt = tryItOf(idea);
  return `You are reviewing an idea for a daily email. The reader is a curious non-specialist who reads it on a phone. The idea is a crossover on the frontier of human knowledge. Be rigorous but not pedantic.

**Idea:**
Title: ${idea.title}
Description: ${idea.description}
Try it: ${tryIt || 'N/A (older idea, judge the description alone)'}
Reasoning: ${idea.reasoning || 'N/A'}
Domain Pair: ${idea.domain_pair.join(' × ')}
Frontier Mode: ${idea.frontier_mode}
Novelty Score: ${idea.novelty_score?.toFixed(2) || 'N/A'}
Cross-Domain Distance: ${idea.cross_domain_distance?.toFixed(2) || 'N/A'}
Tractability Score: ${idea.tractability_score?.toFixed(2) || 'N/A'}

**Review Criteria:**
1. **One read (hard gate)** - Would a curious non-specialist understand it the first time through? REJECT if it leans on academic dress-up ("endogenous", "isomorphism", "stochastic", "paradigm", "leverage", "systemic", "robust control"), stacks clauses, or is written as "we" from a lab.
2. **Doable without a lab (hard gate when a try-it line is given)** - Could a curious person do or picture the try-it line this week with a kitchen, a phone, a walk, a library card or a free website? REJECT if it needs cultured cells, microscopes, lasers, scanners, sequencing, animals, volunteers, a grant or a team.
BAD (REJECT): "We grow human white blood cells inside microscopic glass channels and blast them with a tiny laser."
GOOD: "Heat a shallow pan of oil with ground pepper on top. Watch the ripples settle into honeycomb cells."
3. **The try-it shows the idea** - After doing it, would the reader get the crossing better? A try-it in the same general area but not about this idea is a SPARK at best.
4. **Real frontier** - A specialist in both fields would find it new and real: a specific mechanism, result or open question. A loose likeness ("X is like Y because both change") is not_novel.
5. **Interesting** - Would this be fun to think about on a walk, or tell someone about?

**Verdicts:**
- **BUILD**: Passes 1-5. Worth putting in the email.
- **SPARK**: A real crossing, but the try-it is weak or doesn't show the idea, or it needs sharpening. Save for later.
- **REJECT**: Fails gate 1 or 2, is a loose likeness, or is well-trodden ground.

**Rejection Categories** (if REJECT):
- poor_fit: Not something a curious person would want to think about
- not_novel: Obvious or well-trodden ground
- wrong_approach: Approach is fundamentally flawed
- too_vague: Not specific enough to act on - what would you actually *do*?
- not_tractable: Only a lab or research team could try it

**IMPORTANT: Respond with ONLY the JSON object below, no additional text:**
{
  "verdict": "BUILD" | "SPARK" | "REJECT",
  "reasoning": "2-3 sentences explaining your decision in plain language",
  "rejection_category": "poor_fit" | "not_novel" | "wrong_approach" | "too_vague" | "not_tractable" (only if REJECT),
  "frontier_advancement_score": 0.0-1.0 (how much new ground does this break?)
}`;
}

/**
 * Review a pending idea. Returns BUILD, SPARK, or REJECT.
 * Runs on MODELS.REVIEW (Hydrogen at low thinking; see models.ts).
 */
export async function reviewIdea(idea: Idea): Promise<OpusVerdict> {
  const prompt = reviewPrompt(idea);

  const result = await getReviewerModel().generateContent({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 2000, // Increased significantly to ensure full response
      responseMimeType: 'application/json',
      ...thinkingFragment('low', MODELS.REVIEW),
    },
  });

  // Debug: Check finish reason
  const candidate = result.response.candidates?.[0];
  console.log('[Reviewer] Finish reason:', candidate?.finishReason);
  console.log('[Reviewer] Safety ratings:', JSON.stringify(candidate?.safetyRatings));

  const text = result.response.text();
  console.log('[Reviewer] Full response text:', text);

  // Strip any text before first { and after last }
  const startIdx = text.indexOf('{');
  const endIdx = text.lastIndexOf('}');

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    console.error('[Reviewer] No valid braces. startIdx:', startIdx, 'endIdx:', endIdx, 'text length:', text.length);
    console.error('[Reviewer] First 500 chars:', text.substring(0, 500));
    throw new Error(`Reviewer: No valid JSON braces (start: ${startIdx}, end: ${endIdx}, len: ${text.length})`);
  }

  const jsonText = text.substring(startIdx, endIdx + 1);
  console.log('[Reviewer] Extracted JSON length:', jsonText.length);

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (parseError) {
    console.error('[Reviewer] Parse failed. JSON:', jsonText);
    throw new Error(`Reviewer JSON parse failed: ${parseError instanceof Error ? parseError.message : 'unknown'}`);
  }

  // Validate verdict
  if (!['BUILD', 'SPARK', 'REJECT'].includes(parsed.verdict)) {
    throw new Error(`Invalid verdict: ${parsed.verdict}`);
  }

  return {
    idea_id: idea.id,
    verdict: parsed.verdict,
    reasoning: parsed.reasoning,
    rejection_category: parsed.rejection_category as RejectionCategory | undefined,
    frontier_advancement_score: parsed.frontier_advancement_score,
  };
}
