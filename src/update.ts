// Keeps the installed app current. A phone keeps it open in the background for days, so it looks for a new version
// every time it comes back on screen, and swaps over by itself unless something is being done on the board.
import { useSyncExternalStore } from 'react'

const sw = import.meta.env.MODE !== 'preview' && 'serviceWorker' in navigator ? navigator.serviceWorker : null
export const installed = !!sw && import.meta.env.PROD
export const BUILT = new Date(__BUILT__)

let ready = false, touched = false
const subs = new Set<() => void>()

/** Asks for a new version. 'now' means it is being fetched and the app will switch over. */
export async function look(): Promise<'latest' | 'now' | 'offline'> {
  try {
    const r = await sw?.getRegistration()
    if (!r) return 'offline'
    await r.update()
    return ready || r.installing || r.waiting ? 'now' : 'latest'
  } catch { return 'offline' }
}

export function keepCurrent() {
  if (!installed || !sw) return
  let had = !!sw.controller // the very first install is not an update
  addEventListener('pointerdown', () => { touched = true }, true)
  sw.addEventListener('controllerchange', () => {
    if (!had) { had = true; return }
    if (!touched) return location.reload()
    ready = true
    subs.forEach((f) => f())
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    touched = false
    if (ready) location.reload(); else void look()
  })
}

/** True when a new version is in place and only a reload is missing. */
export const useReady = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => ready)
