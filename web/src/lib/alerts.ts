const KEY = 'dts:cleared-alerts:v1'

type ClearedMap = Record<string, number>

function read(): ClearedMap {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return parsed as ClearedMap
  } catch {
    return {}
  }
}

function write(map: ClearedMap) {
  try { localStorage.setItem(KEY, JSON.stringify(map)) } catch {}
}

export function alertKey(doc: { id: number; arrivedAt?: string | null; pendingReceipt?: boolean; level?: string }) {
  // Include arrivedAt/pendingReceipt/level so the alert returns if the situation changes.
  return [doc.id, doc.arrivedAt ?? '', doc.pendingReceipt ? 'pending' : 'active', doc.level ?? ''].join('|')
}

export function getClearedAlerts(): ClearedMap {
  return read()
}

export function clearAlert(key: string) {
  const map = read()
  map[key] = Date.now()
  write(map)
}

export function clearAlerts(keys: string[]) {
  const map = read()
  const now = Date.now()
  for (const k of keys) map[k] = now
  write(map)
}

export function resetClearedAlerts() {
  try { localStorage.removeItem(KEY) } catch {}
}

export function isAlertCleared(key: string): boolean {
  return Boolean(read()[key])
}
