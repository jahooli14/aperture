import { writeFileSync } from 'fs'
import { generateText } from '../api/_lib/gemini-chat.js'
import { MODELS } from '../api/_lib/models.js'
import { buildWalkScriptPrompt, parseWalkScript, groundScript, scriptWords } from '../api/_lib/walk-script.js'
import { speakScript } from '../api/_lib/walk-tts.js'
const input = {
  take: 'Dazzle paint never hid a ship. It hid which way it was heading. Imagine your book told only by what the narrator gets wrong about direction.',
  stake: null, sources: ['Zebra stripes note', 'Going Analogue'],
  notes: [{ title: 'Zebra stripes note', body: 'Zebra stripes are like dazzle camouflage on ships. They might confuse where it is heading.' }],
  project: 'Going Analogue',
}
const t0 = Date.now(); const trace: string[] = []
const text = await generateText(buildWalkScriptPrompt(input), { model: MODELS.FLASH, responseFormat: 'json', thinkingLevel: 'low', maxTokens: 4096, timeoutMs: 25_000 })
const parsed = parseWalkScript(text); if (!parsed) throw new Error('unreadable script')
const g = groundScript(parsed, input); if (!g.script) throw new Error('grounding: ' + g.reason)
console.log(`script: ${g.script.turns.length} turns, ${scriptWords(g.script)} words, dropped ${g.dropped.length}, ${((Date.now()-t0)/1000).toFixed(1)}s`)
writeFileSync(process.argv[2] + '/script.json', JSON.stringify(g.script, null, 2))
const { wav, seconds, model } = await speakScript(g.script.turns, 82_000 - (Date.now() - t0), trace)
writeFileSync(process.argv[2] + '/episode.wav', wav)
console.log(trace.join('\n')); console.log(`total ${((Date.now()-t0)/1000).toFixed(1)}s, ${seconds.toFixed(0)}s audio, ${(wav.length/1e6).toFixed(1)} MB, ${model}`)
