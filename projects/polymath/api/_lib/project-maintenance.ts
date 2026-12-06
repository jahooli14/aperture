import { getSupabaseClient } from './supabase.js'
import { generateText } from './gemini-chat.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { readStage } from './project-state.js'

const supabase = getSupabaseClient()

export async function identifyRottingProjects(userId: string): Promise<any[]> {
  const cutoffDays = 14 // Projects inactive for 14 days or more are "rotting"

  const { data: projects, error } = await supabase
    .from('projects')
    .select('id, title, description, last_active, created_at, status, metadata')
    .eq('user_id', userId)
    .in('status', ['active', 'dormant', 'upcoming']) // Only consider projects that are not yet buried/completed

  if (error) {
    console.error('[identifyRottingProjects] Error fetching projects:', error)
    throw error
  }

  // Ideas and the build list are never "rotting": they wait, and are never
  // nagged about (the owner's sort, project-state.ts).
  const rottingProjects = projects.filter(p => {
    const stage = readStage(p.metadata)
    if (stage === 'idea' || stage === 'build') return false
    const lastActive = new Date(p.last_active || p.created_at)
    const now = new Date()
    const daysInactive = Math.floor((now.getTime() - lastActive.getTime()) / (1000 * 60 * 60 * 24))
    return daysInactive >= cutoffDays
  })

  return rottingProjects
}

export async function generateZebraReport(project: any): Promise<string> {
  const prompt = `This project is being shelved. Write a one-paragraph honest summary (under 150 words): what worked, what stalled, what parts are worth saving for later.

  Project Title: "${project.title}"
  Project Description: "${project.description || 'No description provided.'}"

  ${PLAIN_ENGLISH_RULES}
  One paragraph. No bullets.`

  try {
    const report = await generateText(prompt, { temperature: 0.7, maxTokens: 500 })
    return report.trim()
  } catch (error) {
    console.error('[generateZebraReport] Error generating report:', error)
    return `The hunt for "${project.title}" has concluded. Lessons archived.`
  }
}

export async function buryProject(projectId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('projects')
    .update({ status: 'abandoned', state: 'mull', is_priority: false, up_next_position: null })
    // 'graveyard' is not allowed by projects_status_check; 'abandoned' is the stored word.
    .eq('id', projectId)
    .eq('user_id', userId)

  if (error) {
    console.error(`[buryProject] Error burying project ${projectId}:`, error)
    throw error
  }
}

export async function resurrectProject(projectId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('projects')
    .update({ status: 'active', last_active: new Date().toISOString() })
    .eq('id', projectId)
    .eq('user_id', userId)

  if (error) {
    console.error(`[resurrectProject] Error resurrecting project ${projectId}:`, error)
    throw error
  }
}

/**
 * Picks the best graveyard project candidate to surface in synthesis.
 * Scoring: older burial = higher priority (they've been forgotten longest),
 * with a recency boost if the project has relevant metadata (capabilities/tags).
 * Returns null if no graveyard projects exist.
 */
export async function pickSynthesisResurfaceCandidate(userId: string): Promise<any | null> {
  const { data: projects, error } = await supabase
    .from('projects')
    .select('id, title, description, metadata, updated_at, created_at, status')
    .eq('user_id', userId)
    .in('status', ['abandoned', 'graveyard'])

  if (error) {
    console.error('[pickSynthesisResurfaceCandidate] Error fetching graveyard projects:', error)
    return null
  }

  if (!projects || projects.length === 0) return null

  // Score each project: older burial wins (longest forgotten), capped at 365 days
  const now = Date.now()
  const scored = projects.map(p => {
    const buriedMs = now - new Date(p.updated_at || p.created_at).getTime()
    const daysBuried = Math.min(buriedMs / (1000 * 60 * 60 * 24), 365)
    // Bonus if project has capabilities or tags (more context = better synthesis)
    const hasContext = (p.metadata?.capabilities?.length > 0 || p.metadata?.tags?.length > 0) ? 20 : 0
    return { project: p, score: daysBuried + hasContext }
  })

  scored.sort((a, b) => b.score - a.score)
  return scored[0].project
}