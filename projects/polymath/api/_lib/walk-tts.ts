/**
 * Two voices out of a walk script, through Gemini TTS on the native API
 * (@google/genai generateContent with a multi-speaker voice config). The
 * OpenAI-compatible endpoint has no audio output, so this is the one place
 * the app needs the native one.
 *
 * The script is split into chunks of about a minute (chunkTurns) that are
 * spoken in parallel and joined in order, so three minutes of audio fits
 * inside the function's time limit. Every failure says which model, which
 * chunk and why, into the trace, so a bad night can be read from
 * job=walk-episode without the Vercel dashboard.
 *
 * Models: GEMINI_TTS_MODEL if set, then gemini-2.5-flash-preview-tts
 * (verified live 28 Nov 2026: 85s of two-voice audio in 26s). Not
 * gemini-3.8-flash-tts: it rejects this request shape (it wants
 * speech_metadata.speaker on every part). A model the API refuses
 * outright falls through to the next.
 */

import { GoogleGenAI, Modality } from '@google/genai'
import { chunkTurnsForStreaming, ttsTranscript, HOSTS, type WalkTurn } from './walk-script.js'
import { pcmFromAudio, pcmToWav, pcmToMp3, pcmSeconds, masterEpisodePcm, TTS_SAMPLE_RATE } from './wav.js'

export const VOICES = { A: 'Leda', B: 'Charon' } as const

export function ttsModels(): string[] {
  const pinned = process.env.GEMINI_TTS_MODEL?.trim()
  return [...new Set([pinned, 'gemini-2.5-flash-preview-tts'].filter((m): m is string => !!m))]
}

interface InlineAudio { data?: string; mimeType?: string }
interface TtsResponse { candidates?: { content?: { parts?: { inlineData?: InlineAudio }[] } }[] }

/** The audio bytes in a generateContent response, or why there are none. Pure. */
export function audioFromResponse(res: TtsResponse): { bytes: Buffer; mime?: string } | { error: string } {
  const parts = res.candidates?.[0]?.content?.parts ?? []
  const audio = parts.map(p => p.inlineData).filter((d): d is InlineAudio => !!d?.data)
  if (!audio.length) return { error: res.candidates?.length ? 'no audio in the response' : 'no candidates (blocked or empty)' }
  return { bytes: Buffer.concat(audio.map(a => Buffer.from(a.data!, 'base64'))), mime: audio[0].mimeType }
}

function isModelRefusal(message: string): boolean {
  return /\b404\b|not found|is not supported|unsupported|does not support/i.test(message)
}

/**
 * How it should sound. Every chunk shares this base voice direction so the
 * voices stay consistent across chunks, with optional beat-specific cues.
 */
export const TTS_STYLE = 'Two close friends talking on a walk. Alive, warm and natural, letting quick reactions land crisply and longer stories breathe.'

/**
 * What one TTS call reads. A bare transcript sometimes makes the model try to
 * answer it ("Model tried to generate text, but it should only be used for
 * TTS", a 400), which used to kill the whole episode. Google's documented
 * shape names it as something to read aloud. Pure.
 */
export function ttsPrompt(turns: WalkTurn[], chunkCue = ''): string {
  const extra = chunkCue.trim() ? ` ${chunkCue.trim()}` : ''
  return `${TTS_STYLE}${extra} Read every line below aloud exactly as written, as ${HOSTS.A} and ${HOSTS.B}, and nothing else.\n\n${ttsTranscript(turns)}`
}

function cueForChunk(turns: WalkTurn[], index: number, total: number): string {
  if (index === total - 1 && total > 1) {
    return 'Ease into a warm, unhurried walk-off on the final question.'
  }
  const hasQuickReaction = turns.some(t => t.line.trim().split(/\s+/).filter(Boolean).length <= 9)
  if (hasQuickReaction) {
    return 'Keep the short interruption brisk and spontaneous.'
  }
  return ''
}

/** A chunk that comes back as text, empty, or with a passing error is tried again. */
const CHUNK_TRIES = 3
const MAX_TTS_CONCURRENCY = 4

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise(resolve => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  signal: AbortSignal,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  let completed = 0
  let failed = false
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length && !failed && !signal.aborted) {
      const idx = next++
      try {
        results[idx] = await fn(items[idx], idx)
        completed++
      } catch (e) {
        failed = true
        throw e
      }
    }
  })
  await Promise.all(workers)
  if (completed < items.length) throw new Error('aborted')
  return results
}

async function speakChunkWithRetry(
  ai: GoogleGenAI,
  model: string,
  turns: WalkTurn[],
  signal: AbortSignal,
  chunkCue = '',
): Promise<{ pcm: Buffer; sampleRate: number }> {
  let last: unknown
  for (let attempt = 1; attempt <= CHUNK_TRIES; attempt++) {
    if (signal.aborted) break
    try {
      return await speakChunk(ai, model, turns, signal, chunkCue)
    } catch (e) {
      last = e
      if (isModelRefusal(e instanceof Error ? e.message : String(e))) break
      if (attempt < CHUNK_TRIES && !signal.aborted) {
        const delayMs = 800 * attempt + Math.random() * 500
        await sleep(delayMs, signal)
      }
    }
  }
  throw last instanceof Error ? last : new Error(String(last ?? 'aborted'))
}

async function speakChunk(
  ai: GoogleGenAI,
  model: string,
  turns: WalkTurn[],
  signal: AbortSignal,
  chunkCue = '',
): Promise<{ pcm: Buffer; sampleRate: number }> {
  const res = await ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts: [{ text: ttsPrompt(turns, chunkCue) }] }],
    config: {
      abortSignal: signal,
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            { speaker: HOSTS.A, voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES.A } } },
            { speaker: HOSTS.B, voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES.B } } },
          ],
        },
      },
    },
  })
  const audio = audioFromResponse(res as TtsResponse)
  if ('error' in audio) throw new Error(audio.error)
  return pcmFromAudio(audio.bytes, audio.mime)
}

/**
 * Estimate each turn's start time (seconds) from the exact PCM duration of
 * each synthesized chunk, interpolating by word count (plus optional speaker
 * breath weight and mastered chunk offsets). Pure.
 */
export function estimateTurnStartSeconds(
  chunks: WalkTurn[][],
  chunkDurations: number[],
  opts?: { chunkOffsetsSec?: number[]; pauseWeightWords?: number },
): number[] {
  const starts: number[] = []
  const pauseWeight = opts?.pauseWeightWords ?? 0
  let cursor = 0
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]
    const chunkStart = opts?.chunkOffsetsSec?.[i] ?? cursor
    const dur = Math.max(0, Number.isFinite(chunkDurations[i]) ? chunkDurations[i] : 0)
    const weights = chunk.map(t => {
      const wc = t.line.trim().split(/\s+/).filter(Boolean).length
      return Math.max(1, wc) + (wc > 0 ? pauseWeight : 0)
    })
    const totalWeight = weights.reduce((sum, w) => sum + w, 0)
    let offset = 0
    for (let j = 0; j < chunk.length; j++) {
      starts.push(Math.round((chunkStart + offset) * 10) / 10)
      offset += totalWeight > 0 ? (weights[j] / totalWeight) * dur : 0
    }
    cursor = chunkStart + dur
  }
  return starts
}

export interface SpeakScriptHooks {
  onFirstChunk?: (preview: {
    audio: Buffer
    contentType: 'audio/mpeg' | 'audio/wav'
    ext: 'mp3' | 'wav'
    seconds: number
  }) => Promise<void>
}

function encodeAudio(pcm: Buffer, rate: number): { audio: Buffer; contentType: 'audio/mpeg' | 'audio/wav'; ext: 'mp3' | 'wav'; fellBack?: string } {
  try {
    return { audio: pcmToMp3(pcm, rate, 64), contentType: 'audio/mpeg', ext: 'mp3' }
  } catch (encErr) {
    return {
      audio: pcmToWav(pcm, rate),
      contentType: 'audio/wav',
      ext: 'wav',
      fellBack: encErr instanceof Error ? encErr.message : String(encErr),
    }
  }
}

/**
 * The whole episode as one studio-mastered MP3 (falling back to WAV if encoding fails).
 * Supports optional `hooks.onFirstChunk` for fast-start streaming playback.
 * Throws with a readable message; every step is also pushed to `trace`.
 */
export async function speakScript(
  turns: WalkTurn[],
  budgetMs: number,
  trace: string[],
  hooks?: SpeakScriptHooks,
): Promise<{
  audio: Buffer
  contentType: 'audio/mpeg' | 'audio/wav'
  ext: 'mp3' | 'wav'
  seconds: number
  model: string
  turnStartSeconds: number[]
}> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('GEMINI_API_KEY is not set')
  const ai = new GoogleGenAI({ apiKey: key })
  const chunks = chunkTurnsForStreaming(turns)
  const deadline = Date.now() + budgetMs
  let lastError = 'no TTS model to try'

  for (const model of ttsModels()) {
    const left = deadline - Date.now()
    if (left < 15_000) { trace.push(`tts: ${Math.round(left / 1000)}s left, not trying ${model}`); break }
    let timedOut = false
    const ctrl = new AbortController()
    const timer = setTimeout(() => { timedOut = true; ctrl.abort() }, left)
    const t0 = Date.now()
    let previewTask: Promise<void> | null = null
    try {
      const parts = await mapWithConcurrency(chunks, MAX_TTS_CONCURRENCY, ctrl.signal, async (c, i) => {
        const res = await speakChunkWithRetry(ai, model, c, ctrl.signal, cueForChunk(c, i, chunks.length)).catch((e: unknown) => {
          ctrl.abort()
          throw new Error(`chunk ${i + 1}/${chunks.length}: ${e instanceof Error ? e.message : String(e)}`)
        })
        if (i === 0 && chunks.length > 1 && hooks?.onFirstChunk) {
          const previewRate = res.sampleRate || TTS_SAMPLE_RATE
          const previewMaster = masterEpisodePcm([res.pcm], { sampleRate: previewRate, withIntro: true, withOutro: false })
          const encoded = encodeAudio(previewMaster.pcm, previewRate)
          const previewSec = pcmSeconds(previewMaster.pcm, previewRate)
          previewTask = hooks.onFirstChunk({
            audio: encoded.audio,
            contentType: encoded.contentType,
            ext: encoded.ext,
            seconds: previewSec,
          }).then(
            () => { trace.push(`tts preview: ${previewSec.toFixed(0)}s ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`) },
            () => {},
          )
        }
        return res
      })
      if (previewTask) await previewTask
      const rate = parts[0].sampleRate || TTS_SAMPLE_RATE
      if (parts.some(p => (p.sampleRate || TTS_SAMPLE_RATE) !== rate)) throw new Error('chunks came back at different sample rates')
      const mastered = masterEpisodePcm(parts.map(p => p.pcm), { sampleRate: rate, withIntro: true, withOutro: true })
      const turnStartSeconds = estimateTurnStartSeconds(chunks, mastered.chunkDurationsSec, {
        chunkOffsetsSec: mastered.chunkOffsetsSec,
        pauseWeightWords: 2.2,
      })
      const seconds = pcmSeconds(mastered.pcm, rate)
      const encoded = encodeAudio(mastered.pcm, rate)
      if (encoded.fellBack) {
        trace.push(`tts ${model}: mp3 encode fell back to wav (${encoded.fellBack})`)
      } else {
        trace.push(`tts ${model}: ${chunks.length} chunks, ${seconds.toFixed(0)}s mp3 (${(encoded.audio.length / 1024 / 1024).toFixed(1)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
      }
      return {
        audio: encoded.audio,
        contentType: encoded.contentType,
        ext: encoded.ext,
        seconds,
        model,
        turnStartSeconds,
      }
    } catch (e) {
      lastError = `${model}: ${timedOut ? 'timed out' : e instanceof Error ? e.message : String(e)}`
      trace.push(`tts FAILED ${lastError}`)
      ctrl.abort()
      // Only a model the API doesn't know or can't do this with is worth
      // falling through for; a quota or safety failure would fail again.
      if (!isModelRefusal(lastError)) break
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error(lastError)
}
