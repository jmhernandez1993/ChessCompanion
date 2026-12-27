import { think, type Ask } from './engine'

self.onmessage = (e: MessageEvent<Ask & { id: number }>) => {
  const { id, ...ask } = e.data
  self.postMessage({ id, ...think(ask) })
}
