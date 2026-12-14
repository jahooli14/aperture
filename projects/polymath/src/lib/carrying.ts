/** Which take they chose to carry from the full-screen view (localStorage). */
const CARRY_KEY = 'theseus-carrying'

export function getCarrying(): string | null {
  try { return localStorage.getItem(CARRY_KEY) } catch { return null }
}

export function setCarrying(id: string | null): void {
  try { if (id) localStorage.setItem(CARRY_KEY, id); else localStorage.removeItem(CARRY_KEY) } catch { /* private window */ }
}
