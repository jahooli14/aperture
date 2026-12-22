import { GoogleGenerativeAI, GenerativeModel } from '@google/generative-ai';
import type {
  FrontierBlock,
  FrontierMode,
  GeminiResponse,
  PreFilterScore,
} from './types.js';
import type { MutationType } from './block-sampler.js';
import { MODELS } from './models.js';
import { thinkingFragment } from '../gemini-thinking.js';
import { readIdeaDraft, ideaVoiceProblems, type IdeaDraft } from './idea-voice.js';
import { buildIdeaPrompt, buildSpawnPrompt, retryNote, modeSpec } from './idea-prompts.js';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

function getGenAI() {
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY environment variable is required');
  }
  return new GoogleGenerativeAI(GEMINI_API_KEY);
}

function getAgentModel(): GenerativeModel {
  return getGenAI().getGenerativeModel({
    model: MODELS.GENERATE,
  });
}

function getFilterModel(): GenerativeModel {
  return getGenAI().getGenerativeModel({
    model: MODELS.FILTER,
  });
}

/**
 * Retry utility with exponential backoff
 */
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  initialDelay: number = 1000
): Promise<T> {
  let lastError: Error | undefined;

  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      console.error(`Attempt ${i + 1} failed:`, error);
      const msg = error instanceof Error ? error.message : String(error);
      if (/\b(402|429)\b|prepayment|depleted|quota|billing/i.test(msg)) {
        throw lastError;
      }

      if (i < maxRetries - 1) {
        const delay = initialDelay * Math.pow(2, i);
        console.log(`Retrying in ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError || new Error('Max retries exceeded');
}

async function draftOnce(prompt: string, temperature: number): Promise<IdeaDraft> {
  return retryWithBackoff(async () => {
    const result = await getAgentModel().generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: 1200,
        responseMimeType: 'application/json',
        // Flash with no level is slower than `low` and no better (CLAUDE.md).
        ...thinkingFragment('low', MODELS.GENERATE),
      },
      systemInstruction: 'You are a JSON API. Return only valid JSON with no additional text, explanations, or formatting.',
    });
    return readIdeaDraft(result.response.text());
  });
}

/**
 * Draft, check the voice, and if anything is wrong ("we", a long sentence,
 * a lab-only try-it line) redraft once with the problems named. Keeps
 * whichever draft has fewer problems; the reviewer has the final say.
 */
async function draftChecked(prompt: string, temperature: number, domains: string[]): Promise<GeminiResponse> {
  const first = await draftOnce(prompt, temperature);
  const firstProblems = ideaVoiceProblems(first, domains);
  let best = first;
  if (firstProblems.length > 0) {
    console.log('[IdeaEngine] Redrafting for:', firstProblems.join(' | '));
    try {
      const second = await draftOnce(prompt + retryNote(firstProblems), temperature);
      if (ideaVoiceProblems(second, domains).length < firstProblems.length) best = second;
    } catch (err) {
      console.warn('[IdeaEngine] Redraft failed, keeping first draft:', err);
    }
  }
  return {
    title: best.title,
    description: best.description,
    try_it: best.try_it || undefined,
    reasoning: best.reasoning,
    tractability_estimate: best.tractability_estimate || '3',
  };
}

/**
 * Generate a fresh idea for a domain pair in one frontier mode.
 */
export async function generateIdea(
  domainA: string,
  domainB: string,
  frontierMode: FrontierMode,
  feedbackContext?: string,
  frontierGravity?: string
): Promise<GeminiResponse> {
  const mode = modeSpec(frontierMode);
  const prompt = buildIdeaPrompt(domainA, domainB, frontierMode, feedbackContext, frontierGravity);
  return draftChecked(prompt, mode.temperature, [domainA, domainB]);
}

/**
 * Spawn a child idea from a proven frontier block, applying a mutation
 * operator. This is how the frontier compounds: yesterday's breakthrough is
 * today's starting point, not a random seed.
 */
export async function generateIdeaFromBlock(
  parent: FrontierBlock,
  mutation: MutationType,
  childDomainA: string,
  childDomainB: string,
  feedbackContext?: string
): Promise<GeminiResponse> {
  const prompt = buildSpawnPrompt(parent, mutation, childDomainA, childDomainB, feedbackContext);
  // Slightly hotter than fresh generation: spawns should feel surprising,
  // not safe extrapolations of the parent.
  return draftChecked(prompt, 1.1, [childDomainA, childDomainB]);
}

/**
 * Pre-filter scoring: assess novelty, cross-domain distance, tractability
 */
export async function scoreIdea(
  idea: {
    title: string;
    description: string;
    reasoning: string;
    try_it?: string;
    domain_pair: [string, string];
    frontier_mode: FrontierMode;
  },
  existingIdeas: Array<{ title: string; description: string }>
): Promise<PreFilterScore> {
  const prompt = `You are a pre-filter scorer for an idea generation system. Assess this idea on three dimensions:

**Idea:**
Title: ${idea.title}
Description: ${idea.description}
Try it: ${idea.try_it || 'N/A'}
Reasoning: ${idea.reasoning}
Domain Pair: ${idea.domain_pair.join(' × ')}
Frontier Mode: ${idea.frontier_mode}

**Existing ideas (for novelty comparison):**
${existingIdeas.slice(0, 10).map((e) => `- ${e.title}`).join('\n')}

**Score on:**
1. **Novelty** (0-1): How different is this from existing ideas? Look for conceptual distance, not just wording.
2. **Cross-Domain Distance** (0-1): How far apart are the domains being connected? Higher = more unexpected connection.
3. **Tractability** (0-1): Can a curious person try a small version, or clearly picture it, this week without a lab? Lab-only ideas score below 0.3.

**IMPORTANT: Respond with ONLY the JSON object below, no additional text:**
{
  "novelty": 0.85,
  "cross_domain_distance": 0.90,
  "tractability": 0.70,
  "reasoning": "Brief 1-sentence justification for scores"
}`;

  const response = await retryWithBackoff(async () => {
    const result = await getFilterModel().generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 2000,
        responseMimeType: 'application/json',
        ...thinkingFragment('minimal'),
      },
    });

    const text = result.response.text();

    // Strip any text before first { and after last }
    const startIdx = text.indexOf('{');
    const endIdx = text.lastIndexOf('}');

    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
      console.error('[Scorer] No valid braces. startIdx:', startIdx, 'endIdx:', endIdx, 'text length:', text.length);
      console.error('[Scorer] First 500 chars:', text.substring(0, 500));
      throw new Error(`Scorer: No valid JSON braces (start: ${startIdx}, end: ${endIdx}, len: ${text.length})`);
    }

    const jsonText = text.substring(startIdx, endIdx + 1);
    console.log('[Scorer] Extracted JSON length:', jsonText.length, 'first 200:', jsonText.substring(0, 200));

    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (parseError) {
      console.error('[Scorer] Parse failed. JSON:', jsonText);
      throw new Error(`Scorer JSON parse failed: ${parseError instanceof Error ? parseError.message : 'unknown'}`);
    }

    // Validate scores
    if (
      typeof parsed.novelty !== 'number' ||
      typeof parsed.cross_domain_distance !== 'number' ||
      typeof parsed.tractability !== 'number'
    ) {
      throw new Error('Invalid score format');
    }

    return {
      novelty: parsed.novelty,
      cross_domain_distance: parsed.cross_domain_distance,
      tractability: parsed.tractability,
      overall:
        parsed.novelty * 0.4 +
        parsed.cross_domain_distance * 0.3 +
        parsed.tractability * 0.3,
      reasoning: parsed.reasoning || 'No reasoning provided',
    };
  });

  return response;
}

/**
 * Extract abstract pattern from an idea (for frontier blocks)
 */
export async function extractAbstractPattern(idea: {
  title: string;
  description: string;
  reasoning: string;
}): Promise<string> {
  const prompt = `Extract the abstract, generalizable pattern from this idea. Focus on the *method* or *principle*, not the specific domains.

**Idea:**
Title: ${idea.title}
Description: ${idea.description}
Reasoning: ${idea.reasoning}

**Output:** 1-2 sentences describing the abstract pattern that could be applied to other domain pairs.

Example:
Input: "Dendritic Computation as Multi-Head Attention"
Output: "Map biological multi-pathway computation to neural network architecture components, looking for structural isomorphisms in how information is integrated."

Your turn (no JSON, just the pattern text):`;

  const response = await retryWithBackoff(async () => {
    const result = await getFilterModel().generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.5,
        maxOutputTokens: 150,
        ...thinkingFragment('minimal'),
      },
    });

    return result.response.text().trim();
  });

  return response;
}
