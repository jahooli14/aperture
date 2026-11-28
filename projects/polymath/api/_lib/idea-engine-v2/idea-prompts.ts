/**
 * Prompt text for the Idea Engine's two generators (fresh pair, spawn from a
 * proven block). Kept apart from the API calls so the exact prompt can be
 * built and read without a key (see the report in the Nov 2026 commit).
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import type { FrontierBlock, FrontierMode } from './types.js';
import type { MutationType } from './block-sampler.js';
import { ideaVoiceBlock, ideaOutputBlock } from './idea-voice.js';

const here = dirname(fileURLToPath(import.meta.url));

interface ModeSpec {
  id: string;
  prompt_template: string;
  temperature: number;
  title_shape: string;
  description_beats: string;
}

interface DomainSpec {
  id: string;
  name: string;
  concepts?: string[];
}

const modes: ModeSpec[] = JSON.parse(readFileSync(join(here, 'frontier-modes.json'), 'utf-8')).modes;
const domains: DomainSpec[] = JSON.parse(readFileSync(join(here, 'domains.json'), 'utf-8')).domains;

export function modeSpec(id: FrontierMode): ModeSpec {
  const mode = modes.find(m => m.id === id);
  if (!mode) throw new Error(`Unknown frontier mode: ${id}`);
  return mode;
}

/** "algebraic_topology" -> "Algebraic Topology". Unknown ids are de-underscored. */
export function domainName(id: string): string {
  return domains.find(d => d.id === id)?.name ?? id.replace(/_/g, ' ');
}

/** Name plus a few real concepts, so the model starts from the frontier, not a cliché. */
function domainLine(id: string): string {
  const d = domains.find(x => x.id === id);
  if (!d?.concepts?.length) return domainName(id);
  return `${d.name} (e.g. ${d.concepts.slice(0, 5).join(', ')})`;
}

function contextBlocks(feedbackContext?: string, frontierGravity?: string): string {
  let out = '';
  if (feedbackContext) {
    out += `\n\n**Learned from past reviews:**\n${feedbackContext}\n\nAvoid patterns that were rejected before.`;
  }
  if (frontierGravity) {
    out += `\n\n**Already-proven patterns:**\n${frontierGravity}\n\nEither extend one of these into new ground or break new territory. Do NOT restate them in different words.`;
  }
  return out;
}

export function buildIdeaPrompt(
  domainA: string,
  domainB: string,
  frontierMode: FrontierMode,
  feedbackContext?: string,
  frontierGravity?: string,
): string {
  const mode = modeSpec(frontierMode);
  const a = domainName(domainA);
  const b = domainName(domainB);
  const fill = (s: string) => s.replace(/{domain_a}/g, a).replace(/{domain_b}/g, b);
  return `${fill(mode.prompt_template)}

**Starting points:** ${domainLine(domainA)} × ${domainLine(domainB)}. Use one of these concepts or another real one from the current research edge.${contextBlocks(feedbackContext, frontierGravity)}

${ideaVoiceBlock()}

${ideaOutputBlock(mode.title_shape, fill(mode.description_beats))}`;
}

export function buildSpawnPrompt(
  parent: FrontierBlock,
  mutation: MutationType,
  childDomainA: string,
  childDomainB: string,
  feedbackContext?: string,
): string {
  const parentPattern = parent.abstracted_pattern || parent.concept_description;
  const parentPair = parent.domain_pair.map(domainName).join(' × ');
  const a = domainName(childDomainA);
  const b = domainName(childDomainB);

  const mutationInstruction =
    mutation === 'domain_shift'
      ? `**Mutation: domain shift.** The parent pattern was proven on ${parentPair}. Port it to ${a} × ${b}. Show how the same move works there. Don't restate the parent.`
      : mutation === 'expansion'
        ? `**Mutation: expansion.** The parent pattern is proven on ${parentPair}. Go one level deeper: the sharper follow-up it points to but doesn't spell out.`
        : `**Mutation: inversion.** Flip the parent: what if the opposite held in ${parentPair}? Find the real counter-case it missed.`;

  return `You are writing a follow-up idea from a proven parent idea. Build on it, don't restart.

**Parent idea:** ${parent.concept_name}
**Parent pattern:** ${parentPattern}
**Parent domains:** ${parentPair}

${mutationInstruction}

The child must be genuinely different from the parent, not a rephrase.${contextBlocks(feedbackContext)}

${ideaVoiceBlock()}

${ideaOutputBlock(
  'Plain-English title, under 12 words, no colons or brackets.',
  'Sentence 1: the new idea. Sentence 2: how it works or what it shows. Sentence 3 (optional): why it matters if true.',
)}`;
}

/** Appended on the one retry, so the model fixes exactly what was wrong. */
export function retryNote(problems: readonly string[]): string {
  return `\n\n**Your last draft had these problems. Fix every one and return the whole JSON again:**\n${problems.map(p => `- ${p}`).join('\n')}`;
}
