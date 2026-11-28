import { describe, it, expect } from 'vitest';
import { ideaVoiceProblems, isLabOnly, readIdeaDraft, sentences, type IdeaDraft } from './idea-voice.js';
import { buildIdeaPrompt, buildSpawnPrompt, domainName } from './idea-prompts.js';
import { digestHTML, digestSubject } from './digest-html.js';
import type { FrontierBlock, Idea } from './types.js';

// Measured live, Nov 2026: what the new prompt returned on Flash.
const GOOD: IdeaDraft = {
  title: 'Use clonal selection to find stable non-equilibrium patterns',
  description:
    'Your immune system makes billions of random antibodies, and only the ones that bind a virus multiply. Swirling fluids also make wild patterns that physicists struggle to predict. You can treat each swirl as an antibody: only the shapes that shed heat fastest survive.',
  try_it:
    'Heat a shallow pan of cooking oil on low heat and sprinkle in fine black pepper. Watch random ripples settle into steady honeycomb cells.',
  reasoning: 'Selective amplification maps onto which dissipative structures survive.',
  tractability_estimate: '4',
};

// The shape of the six emailed ideas that prompted the rewrite.
const LAB: IdeaDraft = {
  title: 'Turn up the heat on immune cells',
  description:
    'We grow human white blood cells inside microscopic glass channels and blast them with heat pulses from a tiny laser, measuring how temperature changes the energy cost of each decision to attack.',
  try_it: 'Culture T-cells at 37 and 40 degrees and count kills under a microscope.',
  reasoning: 'x',
  tractability_estimate: '3',
};

describe('ideaVoiceProblems', () => {
  it('passes a plain, doable idea', () => {
    expect(ideaVoiceProblems(GOOD, ['immunology', 'thermodynamics'])).toEqual([]);
  });

  it('catches we, long sentences and a lab-only try-it', () => {
    const problems = ideaVoiceProblems(LAB, ['immunology', 'thermodynamics']).join('\n');
    expect(problems).toMatch(/"we"/);
    expect(problems).toMatch(/Sentence too long/);
    expect(problems).toMatch(/needs a lab/);
  });

  it('asks for a try-it line when there is none', () => {
    expect(ideaVoiceProblems({ ...GOOD, try_it: '' })).toContain('No try_it line.');
  });

  it('lets a domain use its own name', () => {
    const d = { ...GOOD, description: 'Topology counts holes. A sentence can have one too.' };
    expect(ideaVoiceProblems(d, ['algebraic_topology', 'linguistics'])).toEqual([]);
    expect(ideaVoiceProblems(d, ['immunology', 'economics']).join()).toMatch(/topology/);
  });

  it('flags hype', () => {
    expect(ideaVoiceProblems({ ...GOOD, title: 'A groundbreaking way to see heat' }).join()).toMatch(/Hype/);
  });
});

describe('isLabOnly', () => {
  it('matches lab gear as whole words only', () => {
    expect(isLabOnly('Look at it under a microscope.')).toBe(true);
    expect(isLabOnly('Recruit 50 volunteers.')).toBe(true);
    expect(isLabOnly('Rewrite it in words of one syllable.')).toBe(false);
    expect(isLabOnly('Open the free Gutenberg dataset and count the commas.')).toBe(false);
  });
});

describe('sentences', () => {
  it('splits after a closing quote', () => {
    expect(sentences("Try 'Visiting relatives can be annoying.' Draw both meanings.")).toHaveLength(2);
  });
});

describe('readIdeaDraft', () => {
  it('reads try_it and tolerates a numeric tractability', () => {
    const d = readIdeaDraft('noise {"title":"t","description":"d","try_it":" go ","reasoning":"r","tractability_estimate":4}');
    expect(d.try_it).toBe('go');
    expect(d.tractability_estimate).toBe('4');
  });

  it('throws without a description', () => {
    expect(() => readIdeaDraft('{"title":"t","reasoning":"r"}')).toThrow();
  });
});

describe('prompts', () => {
  it('fresh prompt names real domains, says you, and carries the plain-English rules', () => {
    const p = buildIdeaPrompt('algebraic_topology', 'linguistics', 'analogy_mine');
    expect(p).toContain('Algebraic Topology');
    expect(p).toContain('Plain English. Talk like a friend');
    expect(p).toContain('NEVER "we"');
    expect(p).toContain('"try_it"');
    expect(p).not.toContain('{domain_a}');
  });

  it('spawn prompt uses the same voice', () => {
    const parent = {
      concept_name: 'Ant trails as error correction',
      concept_description: 'x',
      domain_pair: ['evolution', 'information_theory'],
    } as unknown as FrontierBlock;
    const p = buildSpawnPrompt(parent, 'expansion', 'evolution', 'information_theory');
    expect(p).toContain('Evolution & Ecology × Information Theory');
    expect(p).toContain('THE TRY-IT LINE');
  });

  it('domainName falls back for unknown ids', () => {
    expect(domainName('deep_sea_mining')).toBe('deep sea mining');
  });
});

describe('digest', () => {
  const idea = {
    id: '1', user_id: 'u', title: 'Ants <fix> mistakes', description: GOOD.description,
    domain_pair: ['immunology', 'thermodynamics'], frontier_mode: 'translate', status: 'approved',
    generation_number: 1, created_at: '', novelty_score: 0.81, metadata: { try_it: GOOD.try_it },
  } as Idea;

  it('shows title, description, try-it and domains, and no scores', () => {
    const html = digestHTML({ kind: 'new', ideas: [idea] });
    expect(html).toContain('Ants &lt;fix&gt; mistakes');
    expect(html).toContain('Try it:');
    expect(html).toContain('Immunology × Thermodynamics');
    expect(html).not.toMatch(/Novelty|Generated|approval rate|0\.81/i);
  });

  it('leaves the try-it out for older ideas', () => {
    expect(digestHTML({ kind: 'best', ideas: [{ ...idea, metadata: undefined }] })).not.toContain('Try it:');
  });

  it('subject leads with the idea, not a count', () => {
    expect(digestSubject({ kind: 'new', ideas: [idea, idea] })).toBe('Idea Engine: Ants <fix> mistakes (+1 more)');
    expect(digestSubject({ kind: 'empty', ideas: [] })).toBe('Idea Engine: nothing new today');
  });
});
