/**
 * Print the Idea Engine's real generation prompt for one domain pair, so it
 * can be read or piped to a model by hand. No key, no database.
 *
 *   npx tsx scripts/idea-engine-prompt.ts immunology thermodynamics tool_transfer
 *   npx tsx scripts/idea-engine-prompt.ts --check '<model JSON>' immunology thermodynamics
 *   npx tsx scripts/idea-engine-prompt.ts --review '<model JSON>' immunology thermodynamics
 */
import { buildIdeaPrompt } from '../api/_lib/idea-engine-v2/idea-prompts.js';
import { readIdeaDraft, ideaVoiceProblems } from '../api/_lib/idea-engine-v2/idea-voice.js';
import { reviewPrompt } from '../api/_lib/idea-engine-v2/reviewer.js';
import type { FrontierMode, Idea } from '../api/_lib/idea-engine-v2/types.js';

const args = process.argv.slice(2);
if (args[0] === '--check') {
  const draft = readIdeaDraft(args[1]);
  const problems = ideaVoiceProblems(draft, args.slice(2));
  console.log(problems.length ? problems.join('\n') : 'clean');
} else if (args[0] === '--review') {
  const d = readIdeaDraft(args[1]);
  const idea: Idea = {
    id: 'manual', user_id: 'manual', title: d.title, description: d.description, reasoning: d.reasoning,
    domain_pair: [args[2], args[3]], frontier_mode: 'translate', status: 'pending', generation_number: 1,
    created_at: new Date().toISOString(), metadata: d.try_it ? { try_it: d.try_it } : undefined,
  };
  process.stdout.write(reviewPrompt(idea));
} else {
  const [a, b, mode] = args;
  process.stdout.write(buildIdeaPrompt(a, b, (mode || 'translate') as FrontierMode));
}
