import { Resend } from 'resend';
import type { Idea } from './types.js';
import { supabase } from './supabase.js';
import { digestHTML, digestSubject, type DigestInput } from './digest-html.js';

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const DIGEST_EMAIL = process.env.DIGEST_EMAIL || 'dmahorgan@gmail.com';

function getResend() {
  if (!RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY not configured');
  }
  return new Resend(RESEND_API_KEY);
}

/** Use day-of-year as a stable daily seed for the archive pick */
function dayOfYear(): number {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  return Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Today's counts, used only to tell whether the engine has stopped (nothing
 * made, or nothing reviewed). Never shown as a scoreboard.
 */
async function getTodayCounts(userId: string): Promise<{ generated: number; reviewed: number }> {
  const today = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase
    .from('ie_ideas')
    .select('status')
    .eq('user_id', userId)
    .gte('created_at', today);
  if (error) console.error('[Digest] Could not read today\'s ideas:', error.message);
  return {
    generated: data?.length || 0,
    reviewed: data?.filter(i => i.status !== 'pending').length || 0,
  };
}

/** A past approved idea to feature on quiet days */
async function getVaultIdea(userId: string): Promise<Idea | null> {
  const { data } = await supabase
    .from('ie_ideas')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'approved')
    .order('prefilter_score', { ascending: false })
    .limit(20);

  if (!data || data.length === 0) return null;
  return data[dayOfYear() % data.length] as Idea;
}

function engineWarning(counts: { generated: number; reviewed: number }): string | undefined {
  if (counts.generated === 0) {
    return 'No ideas were made in the last day. The generate job may not be running: check GitHub Actions.';
  }
  if (counts.reviewed === 0) {
    return 'Ideas were made today but none were reviewed. The review job may not have run: check GitHub Actions.';
  }
  return undefined;
}

/**
 * Send daily digest email.
 *
 * `cleared` = today's approved ideas that also cleared the FAS/novelty bar
 * (the ones genuinely worth featuring). `fallback` = the single best approved
 * idea to feature when nothing cleared the bar, so a day with good-but-familiar
 * ideas still shows the engine's best pick instead of an empty inbox.
 */
export async function sendDailyDigest(
  userId: string,
  picks: { cleared: Idea[]; fallback: Idea | null }
) {
  const resend = getResend();

  const highlights = picks.cleared.filter(i => i.status === 'approved');
  const fallback =
    picks.fallback && picks.fallback.status === 'approved' ? picks.fallback : null;

  let input: DigestInput;
  if (highlights.length > 0) {
    input = { kind: 'new', ideas: highlights };
  } else if (fallback) {
    input = { kind: 'best', ideas: [fallback] };
  } else {
    // Only reach into the vault when there's truly nothing approved to show.
    const [counts, vaultIdea] = await Promise.all([getTodayCounts(userId), getVaultIdea(userId)]);
    input = vaultIdea
      ? { kind: 'archive', ideas: [vaultIdea], warning: engineWarning(counts) }
      : { kind: 'empty', ideas: [], warning: engineWarning(counts) };
  }

  const { data, error } = await resend.emails.send({
    from: 'Idea Engine <onboarding@resend.dev>',
    to: DIGEST_EMAIL,
    subject: digestSubject(input),
    html: digestHTML(input),
  });

  if (error) {
    console.error('Failed to send digest email:', error);
    throw error;
  }

  console.log(`Digest email sent to ${DIGEST_EMAIL}: ${input.kind}, ${input.ideas.length} idea(s)`);
  return {
    success: true,
    data,
    message:
      input.kind === 'new'
        ? 'Digest sent'
        : input.kind === 'best'
          ? 'Digest sent (best approved idea featured — none cleared the bar)'
          : 'Empty digest sent (no approved ideas today)',
  };
}
