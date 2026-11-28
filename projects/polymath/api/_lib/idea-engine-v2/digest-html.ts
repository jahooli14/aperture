/**
 * The daily digest's HTML and subject line. Pure, so it can be tested and
 * looked at without sending anything.
 *
 * Plain, short, phone-first: one column, 16px text, no gradients, no stats.
 * Each idea is its title, 2-3 plain sentences, the try-it line and the two
 * fields it crosses. The old scoreboard (generated / reviewed / approved /
 * approval rate) and the per-idea novelty and distance numbers are gone:
 * they told the reader how busy the engine was, not anything about the idea.
 */

import type { Idea } from './types.js';
import { domainName } from './idea-prompts.js';
import { tryItOf } from './idea-voice.js';

export type DigestKind = 'new' | 'best' | 'archive' | 'empty';

export interface DigestInput {
  kind: DigestKind;
  ideas: Idea[];
  /** Only set when the engine looks stopped: an operator note, not a stat. */
  warning?: string;
  date?: Date;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function ideaCardHTML(idea: Idea): string {
  const tryIt = tryItOf(idea);
  const domains = idea.domain_pair.map(domainName).join(' × ');
  return `
    <div style="margin:0 0 28px 0;padding:0 0 24px 0;border-bottom:1px solid #e5e7eb;">
      <h2 style="margin:0 0 10px 0;font-size:19px;line-height:1.3;font-weight:650;color:#111827;">${escapeHtml(idea.title)}</h2>
      <p style="margin:0 0 14px 0;font-size:16px;line-height:1.55;color:#374151;">${escapeHtml(idea.description)}</p>
      ${tryIt
        ? `<p style="margin:0 0 14px 0;padding:12px 14px;background:#f3f6f9;border-radius:8px;font-size:16px;line-height:1.5;color:#111827;"><strong>Try it:</strong> ${escapeHtml(tryIt)}</p>`
        : ''}
      <p style="margin:0;font-size:13px;color:#6b7280;">${escapeHtml(domains)}</p>
    </div>`;
}

const INTRO: Record<DigestKind, string> = {
  new: '',
  best: 'Nothing new today. This one is good but close to ground covered before.',
  archive: 'Nothing new today. One from before:',
  empty: 'Nothing new today.',
};

export function digestSubject(input: DigestInput): string {
  const [first] = input.ideas;
  if (input.kind === 'new' && first) {
    const more = input.ideas.length - 1;
    return `Idea Engine: ${first.title}${more > 0 ? ` (+${more} more)` : ''}`;
  }
  if (input.kind === 'best' && first) return `Idea Engine: ${first.title}`;
  if (input.kind === 'archive') return 'Idea Engine: one from before';
  return 'Idea Engine: nothing new today';
}

export function digestHTML(input: DigestInput): string {
  const date = (input.date ?? new Date()).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const intro = INTRO[input.kind];
  const warning = input.warning
    ? `<p style="margin:0 0 24px 0;padding:12px 14px;background:#fef3c7;border-radius:8px;font-size:14px;line-height:1.5;color:#92400e;">${escapeHtml(input.warning)}</p>`
    : '';
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px;">
    <p style="margin:0 0 20px 0;font-size:13px;color:#6b7280;">Idea Engine · ${escapeHtml(date)}</p>
    ${warning}
    ${intro ? `<p style="margin:0 0 20px 0;font-size:16px;line-height:1.5;color:#374151;">${escapeHtml(intro)}</p>` : ''}
    ${input.ideas.map(ideaCardHTML).join('')}
  </div>
</body>
</html>`;
}
