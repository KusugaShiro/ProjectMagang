/**
 * Pengelola nomor dokumen tampil (#1, #2, #3, ...) berbasis localStorage di sisi frontend.
 * Nomor tidak mengambil nilai auto-increment database (`id_laporan`), otomatis merapat
 * berurutan (1..N) bila ada dokumen yang dihapus (misal #1, #2, #3 -> hapus #2 -> #3 jadi #2),
 * dan dokumen baru langsung melanjutkan ke nomor urut berikutnya.
 */

export const DOCUMENT_NUMBERS_STORAGE_KEY = 'rekap_nomor_dokumen_v1'

function readMap() {
  try {
    if (typeof localStorage === 'undefined') return {}
    const raw = localStorage.getItem(DOCUMENT_NUMBERS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeMap(map) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(DOCUMENT_NUMBERS_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Abaikan jika penyimpanan browser tidak tersedia
  }
}

function sortByIdAsc(docs) {
  return [...(Array.isArray(docs) ? docs : [])]
    .filter(d => d && d.id_laporan !== undefined && d.id_laporan !== null)
    .sort((a, b) => Number(a.id_laporan) - Number(b.id_laporan))
}

export function syncDocumentNumbers(docs) {
  const sorted = sortByIdAsc(docs)
  const nextMap = {}
  sorted.forEach((doc, idx) => {
    nextMap[String(doc.id_laporan)] = idx + 1
  })
  writeMap(nextMap)
  return nextMap
}

export function ensureDocumentNumbersWithoutPrune(docs) {
  const sorted = sortByIdAsc(docs)
  const map = { ...readMap() }
  let maxVal = 0
  for (const val of Object.values(map)) {
    const num = Number(val)
    if (Number.isInteger(num) && num > maxVal) {
      maxVal = num
    }
  }

  let changed = false
  for (const doc of sorted) {
    const key = String(doc.id_laporan)
    const existing = Number(map[key])
    if (Number.isInteger(existing) && existing >= 1) continue
    maxVal += 1
    map[key] = maxVal
    changed = true
  }

  if (changed) {
    writeMap(map)
  }
  return map
}

export function assignDocumentNumber(id_laporan) {
  if (id_laporan === undefined || id_laporan === null) return null
  const map = ensureDocumentNumbersWithoutPrune([{ id_laporan }])
  return map[String(id_laporan)] ?? null
}

export function releaseDocumentNumber(id_laporan) {
  if (id_laporan === undefined || id_laporan === null) return
  const current = readMap()
  const key = String(id_laporan)
  const entries = Object.entries(current)
    .filter(([k]) => k !== key)
    .sort((a, b) => {
      const na = Number(a[1]) || 0
      const nb = Number(b[1]) || 0
      if (na !== nb) return na - nb
      return Number(a[0]) - Number(b[0])
    })

  const compacted = {}
  entries.forEach(([k], idx) => {
    compacted[k] = idx + 1
  })
  writeMap(compacted)
}

export function getNextAvailableDocumentNumber(docs = null) {
  const map = Array.isArray(docs) ? syncDocumentNumbers(docs) : readMap()
  return Object.keys(map).length + 1
}
