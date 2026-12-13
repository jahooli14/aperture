/**
 * Adds their project names to a transcription request (see voiceVocab.ts).
 * Reads the project store's cache only: no fetch, never blocks a recording.
 */
import { useProjectStore } from '../stores/useProjectStore'
import { voiceVocab } from './voiceVocab'

export function appendVoiceVocab(form: FormData): void {
  try {
    const names = voiceVocab(useProjectStore.getState().allProjects)
    if (names.length) form.append('vocab', JSON.stringify(names))
  } catch {
    // The names are a hint; a recording never waits on them.
  }
}
