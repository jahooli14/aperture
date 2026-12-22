import type { SupabaseClient } from '@supabase/supabase-js'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { cosineSimilarity, generateEmbedding } from './gemini-embeddings.js'
import { MODELS } from './models.js'
import { thinkingFragment } from './gemini-thinking.js'

export interface LinkItemParams {
  itemId: string
  itemType: string
  content?: string
  embedding?: number[]
}

export interface LinkItemResult {
  connections: Array<{
    id: string
    type: string
    title: string
    similarity: number
    reasoning: string
    connectionType: string
    autoLinked: boolean
  }>
  autoLinked: number
  suggestions: number
}

/**
 * Finds semantic connections for an item across memories, projects, articles,
 * and list items, generates AI reasoning, and inserts auto-links or suggestions.
 */
export async function linkItemForUser(
  supabase: SupabaseClient,
  userId: string,
  params: LinkItemParams
): Promise<LinkItemResult> {
  const { itemId, itemType, content, embedding: providedEmbedding } = params

  const AUTO_LINK_THRESHOLD = 0.82
  const SUGGESTION_THRESHOLD = 0.45
  const MAX_CANDIDATES = 8

  let embedding: number[] | undefined = providedEmbedding
  if (!embedding) {
    if (!content) {
      throw new Error('content or embedding required')
    }
    embedding = await generateEmbedding(content)
  }

  interface Candidate {
    id: string
    type: string
    title: string
    content: string
    similarity: number
  }
  const candidates: Candidate[] = []

  const [memoriesRes, projectsRes, articlesRes, listItemsRes] = await Promise.all([
    itemType !== 'thought'
      ? supabase.from('memories').select('id, title, body, embedding').eq('user_id', userId).neq('id', itemId).not('embedding', 'is', null).limit(100)
      : Promise.resolve({ data: [] }),
    itemType !== 'project'
      ? supabase.from('projects').select('id, title, description, embedding').eq('user_id', userId).neq('id', itemId).not('embedding', 'is', null).limit(100)
      : Promise.resolve({ data: [] }),
    itemType !== 'article'
      ? supabase.from('reading_queue').select('id, title, excerpt, embedding').eq('user_id', userId).neq('id', itemId).not('embedding', 'is', null).limit(100)
      : Promise.resolve({ data: [] }),
    itemType !== 'list_item'
      ? supabase.from('list_items').select('id, content, metadata, embedding').eq('user_id', userId).neq('id', itemId).not('embedding', 'is', null).limit(100)
      : Promise.resolve({ data: [] }),
  ])

  for (const m of (memoriesRes.data || []) as any[]) {
    if (!m.embedding) continue
    const sim = cosineSimilarity(embedding, m.embedding)
    if (sim >= SUGGESTION_THRESHOLD) {
      candidates.push({
        id: m.id,
        type: 'thought',
        title: m.title || m.body?.slice(0, 60) || 'Untitled',
        content: m.body?.slice(0, 300) || '',
        similarity: sim,
      })
    }
  }
  for (const p of (projectsRes.data || []) as any[]) {
    if (!p.embedding) continue
    const sim = cosineSimilarity(embedding, p.embedding)
    if (sim >= SUGGESTION_THRESHOLD) {
      candidates.push({
        id: p.id,
        type: 'project',
        title: p.title || 'Untitled',
        content: p.description?.slice(0, 300) || '',
        similarity: sim,
      })
    }
  }
  for (const a of (articlesRes.data || []) as any[]) {
    if (!a.embedding) continue
    const sim = cosineSimilarity(embedding, a.embedding)
    if (sim >= SUGGESTION_THRESHOLD) {
      candidates.push({
        id: a.id,
        type: 'article',
        title: a.title || 'Untitled',
        content: a.excerpt?.slice(0, 300) || '',
        similarity: sim,
      })
    }
  }
  for (const li of (listItemsRes.data || []) as any[]) {
    if (!li.embedding) continue
    const sim = cosineSimilarity(embedding, li.embedding)
    if (sim >= SUGGESTION_THRESHOLD) {
      candidates.push({
        id: li.id,
        type: 'list_item',
        title: li.content || li.metadata?.title || 'Untitled',
        content: li.metadata?.description || '',
        similarity: sim,
      })
    }
  }

  candidates.sort((a, b) => b.similarity - a.similarity)
  const top = candidates.slice(0, MAX_CANDIDATES)

  if (top.length === 0) {
    return { connections: [], autoLinked: 0, suggestions: 0 }
  }

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '')
  const model = genAI.getGenerativeModel({ model: MODELS.DEFAULT_CHAT })
  const sourceLabel = content?.slice(0, 200) || `${itemType} ${itemId}`
  const candidateList = top.map((c, i) => `${i + 1}. [${c.type}] "${c.title}": ${c.content}`).join('\n')
  const prompt = `Someone saved a note and here are related things from their collection. For each one, explain in one sentence why it connects — be specific about the shared idea, not vague. Also pick the best connection type.

SOURCE (${itemType}): "${sourceLabel}"

CANDIDATES:
${candidateList}

Return ONLY a JSON array with exactly ${top.length} objects in the same order:
[{"reason": "...", "type": "relates_to|inspired_by|evolves_from|reading_flow"}]

Be specific: mention actual shared concepts. Do not say "both are about X".`

  let reasonings: Array<{ reason: string; type: string }> = []
  try {
    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', ...thinkingFragment('minimal') },
    })
    const text = result.response.text()
    const match = text.match(/\[[\s\S]*?\]/)
    if (match) reasonings = JSON.parse(match[0])
  } catch {
    reasonings = top.map(c => ({ reason: `${Math.round(c.similarity * 100)}% semantic overlap`, type: 'relates_to' }))
  }

  const normSourceType = itemType === 'memory' ? 'thought' : itemType
  const autoLinkedIds: string[] = []
  const suggestedIds: string[] = []

  for (let i = 0; i < top.length; i++) {
    const c = top[i]
    const r = reasonings[i] || { reason: 'Semantically related', type: 'relates_to' }

    const { data: existing } = await supabase
      .from('connections')
      .select('id')
      .eq('user_id', userId)
      .or(`and(source_type.eq.${normSourceType},source_id.eq.${itemId},target_type.eq.${c.type},target_id.eq.${c.id}),and(source_type.eq.${c.type},source_id.eq.${c.id},target_type.eq.${normSourceType},target_id.eq.${itemId})`)
      .maybeSingle()
    if (existing) continue

    const isTodo = normSourceType === 'todo'
    if (!isTodo && c.similarity >= AUTO_LINK_THRESHOLD) {
      await supabase.from('connections').insert({
        user_id: userId,
        source_type: normSourceType,
        source_id: itemId,
        target_type: c.type,
        target_id: c.id,
        connection_type: r.type || 'relates_to',
        created_by: 'ai',
        ai_reasoning: r.reason,
      })
      autoLinkedIds.push(c.id)
    } else {
      const { error: suggestErr } = await supabase.from('connection_suggestions').insert({
        user_id: userId,
        from_item_type: normSourceType,
        from_item_id: itemId,
        to_item_type: c.type,
        to_item_id: c.id,
        reasoning: r.reason,
        confidence: c.similarity,
        status: 'pending',
      })
      if (suggestErr) {
        console.error('[connections] Failed to persist suggestion:', suggestErr.message, { from: normSourceType, to: c.type })
      } else {
        suggestedIds.push(c.id)
      }
    }
  }

  return {
    connections: top.map((c, i) => ({
      id: c.id,
      type: c.type,
      title: c.title,
      similarity: c.similarity,
      reasoning: reasonings[i]?.reason || '',
      connectionType: reasonings[i]?.type || 'relates_to',
      autoLinked: autoLinkedIds.includes(c.id),
    })),
    autoLinked: autoLinkedIds.length,
    suggestions: suggestedIds.length,
  }
}
