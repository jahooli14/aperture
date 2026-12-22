/**
 * Gemini Chat Service
 * For generating reasoning and insights
 */

import { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold, type ResponseSchema } from '@google/generative-ai'
import { MODELS } from './models.js'
import { thinkingFragment, type ThinkingLevel } from './gemini-thinking.js'

// Validate API key at module load
if (!process.env.GEMINI_API_KEY) {
  console.error('[Gemini Chat] GEMINI_API_KEY environment variable is not set')
}

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || 'dummy-key-for-initialization')

// Token usage tracking (resets on deployment)
let tokenStats = {
  total_requests: 0,
  total_input_tokens: 0,
  total_output_tokens: 0,
  total_tokens: 0,
  estimated_cost_usd: 0,
  last_reset: new Date().toISOString(),
  by_operation: {} as Record<string, { count: number; input_tokens: number; output_tokens: number }>
}

/**
 * Get current token usage stats
 */
export function getTokenStats() {
  return { ...tokenStats }
}

/**
 * Reset token stats
 */
export function resetTokenStats() {
  tokenStats = {
    total_requests: 0,
    total_input_tokens: 0,
    total_output_tokens: 0,
    total_tokens: 0,
    estimated_cost_usd: 0,
    last_reset: new Date().toISOString(),
    by_operation: {}
  }
}

/**
 * Track token usage for an operation (estimates real tier pricing including thinking tokens).
 */
function trackTokenUsage(
  operation: string,
  inputTokens: number,
  outputTokens: number,
  thinkingTokens = 0,
  modelName: string = MODELS.DEFAULT_CHAT,
) {
  const billedOutput = outputTokens + thinkingTokens
  tokenStats.total_requests++
  tokenStats.total_input_tokens += inputTokens
  tokenStats.total_output_tokens += billedOutput
  tokenStats.total_tokens += inputTokens + billedOutput

  // Per-1M rates (Dec 2026 / Jan 2027): Flash-Lite $0.25/$1.50, Helium/Hydrogen $1.50/$7.50, Pro $2.00/$12.00
  const isProTier = /\bpro\b|neon|carbon/i.test(modelName)
  const isLiteTier = /lite/i.test(modelName)
  const inRate = isProTier ? 2.0 : isLiteTier ? 0.25 : 1.5
  const outRate = isProTier ? 12.0 : isLiteTier ? 1.5 : 7.5
  const inputCost = (inputTokens / 1_000_000) * inRate
  const outputCost = (billedOutput / 1_000_000) * outRate
  tokenStats.estimated_cost_usd += inputCost + outputCost

  if (!tokenStats.by_operation[operation]) {
    tokenStats.by_operation[operation] = { count: 0, input_tokens: 0, output_tokens: 0 }
  }
  tokenStats.by_operation[operation].count++
  tokenStats.by_operation[operation].input_tokens += inputTokens
  tokenStats.by_operation[operation].output_tokens += billedOutput
}

/**
 * Generate text using Gemini 3.1 Flash-Lite (fast, cost-effective)
 */
export async function generateText(
  prompt: string,
  options: {
    maxTokens?: number
    temperature?: number
    responseFormat?: 'text' | 'json'
    /** Optional Gemini ResponseSchema to enforce structured JSON output. */
    responseSchema?: ResponseSchema
    /** Optional system instruction passed to the model separate from the user turn. */
    systemInstruction?: string
    model?: string
    // Gemini 3.x thinking depth. Defaults to 'low' so callers that forget to
    // pass a level never silently fall back to uncapped HIGH thinking. Pass
    // 'minimal' for mechanical Flash-Lite calls or 'medium'/'high' explicitly.
    thinkingLevel?: ThinkingLevel
    /** Abort the request after this long. Unset waits as long as the SDK does. */
    timeoutMs?: number
    /** Token counts for this call, so a slow one can say where the time went. */
    onUsage?: (usage: { input: number; output: number; thinking: number; model?: string; total?: number }) => void
  } = {}
): Promise<string> {
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'dummy-key-for-initialization') {
    throw new Error('GEMINI_API_KEY environment variable is not configured')
  }

  const targetModel = options.model || MODELS.DEFAULT_CHAT

  try {
    const model = genAI.getGenerativeModel({
      model: targetModel,
      ...(options.systemInstruction ? { systemInstruction: options.systemInstruction } : {}),
      safetySettings: [
        { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
        { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
      ]
    })

    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: options.maxTokens || 2048,
        temperature: options.temperature || 0.7,
        ...((options.responseFormat === 'json' || options.responseSchema) && {
          responseMimeType: 'application/json'
        }),
        ...(options.responseSchema && {
          responseSchema: options.responseSchema
        }),
        ...thinkingFragment(options.thinkingLevel ?? 'low', targetModel)
      }
    }, options.timeoutMs ? { timeout: options.timeoutMs } : undefined)

    if (!result.response) {
      throw new Error('Gemini API returned no response object')
    }

    try {
      const text = result.response.text()
      if (!text || text.trim() === '') {
        throw new Error('Gemini returned empty response')
      }

      // Track token usage
      const usage = result.response.usageMetadata
      if (usage) {
        const thinkingTokens = (usage as { thoughtsTokenCount?: number }).thoughtsTokenCount ?? 0
        options.onUsage?.({
          input: usage.promptTokenCount || 0,
          output: usage.candidatesTokenCount || 0,
          thinking: thinkingTokens,
          // Which model actually answered: "-latest" is an alias, and what it
          // points at can change under us.
          model: (result.response as { modelVersion?: string }).modelVersion,
          // The API's own total, so any tokens it spent that the other counts
          // leave out (hidden thinking) show up as total - in - out.
          total: usage.totalTokenCount,
        })
        trackTokenUsage('generateText', usage.promptTokenCount || 0, usage.candidatesTokenCount || 0, thinkingTokens, targetModel)
        console.log(`[Token Stats] Input: ${usage.promptTokenCount}, Output: ${usage.candidatesTokenCount}, Thinking: ${thinkingTokens}, Total cost: $${tokenStats.estimated_cost_usd.toFixed(4)}`)
      }

      return text
    } catch (e) {
      // Check for safety blocks
      if (result.response.promptFeedback?.blockReason) {
        throw new Error(`Gemini blocked content: ${result.response.promptFeedback.blockReason}`)
      }
      // Check for empty candidates
      if (!result.response.candidates || result.response.candidates.length === 0) {
        throw new Error('Gemini returned no candidates - possibly safety filtered')
      }
      // Check for finish reason
      if (result.response.candidates?.[0]?.finishReason) {
        const reason = result.response.candidates[0].finishReason
        if (reason !== 'STOP') {
          throw new Error(`Gemini stopped generation: ${reason}`)
        }
      }
      console.error('[Gemini Chat] Response parsing error:', {
        hasResponse: !!result.response,
        candidatesCount: result.response.candidates?.length,
        finishReason: result.response.candidates?.[0]?.finishReason
      })
      throw e
    }
  } catch (error: any) {
    console.error('[Gemini Chat] Generation error:', error)
    console.error('[Gemini Chat] Error details:', {
      message: error?.message,
      status: error?.status,
      promptLength: prompt.length
    })
    throw error
  }
}

/**
 * Generate connection reasoning in batch
 * More efficient than individual calls
 */
export async function generateBatchReasoning(
  sourceContent: string,
  sourceType: string,
  matches: Array<{ title: string; type: string; similarity: number }>
): Promise<Array<{ index: number; reasoning: string }>> {
  const prompt = `Someone saved a note and here are related things from their collection. Explain briefly why each one connects.

Source ${sourceType}: "${sourceContent.slice(0, 500)}"

Related items found (sorted by relevance):
${matches.map((m, i) =>
    `${i + 1}. [${m.type}] "${m.title}" (${(m.similarity * 100).toFixed(0)}% match)`
  ).join('\n')}

For each item, write ONE concise sentence (max 15 words) explaining why it's relevant to the source.

Output as JSON array:
[
  { "index": 1, "reasoning": "..." },
  { "index": 2, "reasoning": "..." },
  ...
]`

  const response = await generateText(prompt, {
    maxTokens: 1024,
    temperature: 0.7,
    responseFormat: 'json'
  })

  try {
    const parsed = JSON.parse(response)
    return Array.isArray(parsed) ? parsed : []
  } catch (e) {
    console.error('[Gemini Chat] generateBatchReasoning: failed to parse response', e)
    return []
  }
}
