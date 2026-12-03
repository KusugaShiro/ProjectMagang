/**
 * Utilitas penyimpanan template nama & NIP penandatangan (Kepala Balai & Pembuat Laporan)
 * di localStorage browser agar dapat dipilih ulang lintas periode tanpa mengubah backend.
 */

export const SIGNATORY_TEMPLATES_STORAGE_KEY = 'rekap_template_penandatangan_v1'

const VALID_ROLES = new Set(['kepala_balai', 'pembuat_laporan'])

function normalizeRoleList(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter(item => item && typeof item === 'object' && typeof item.nama === 'string' && item.nama.trim())
    .map(item => ({
      id: String(item.id || `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      nama: item.nama.trim(),
      nip: typeof item.nip === 'string' ? item.nip.trim() : '',
    }))
}

function writeTemplates(templates) {
  try {
    localStorage.setItem(SIGNATORY_TEMPLATES_STORAGE_KEY, JSON.stringify(templates))
  } catch {
    // Abaikan jika penyimpanan browser tidak tersedia
  }
}

export function loadSignatoryTemplates() {
  try {
    const raw = localStorage.getItem(SIGNATORY_TEMPLATES_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      kepala_balai: normalizeRoleList(parsed?.kepala_balai),
      pembuat_laporan: normalizeRoleList(parsed?.pembuat_laporan),
    }
  } catch {
    return {
      kepala_balai: [],
      pembuat_laporan: [],
    }
  }
}

export function saveSignatoryTemplate(role, { nama = '', nip = '' } = {}) {
  if (!VALID_ROLES.has(role)) {
    return { ok: false, error: 'Peran penandatangan tidak valid.' }
  }

  const cleanNama = String(nama ?? '').trim()
  const cleanNip = String(nip ?? '').trim()
  if (!cleanNama) {
    return { ok: false, error: 'Nama wajib diisi sebelum menyimpan template.' }
  }

  const templates = loadSignatoryTemplates()
  const list = templates[role]
  const targetNamaLower = cleanNama.toLowerCase()
  const targetNipLower = cleanNip.toLowerCase()

  const exactMatch = list.find(
    item => item.nama.toLowerCase() === targetNamaLower && item.nip.toLowerCase() === targetNipLower,
  )
  if (exactMatch) {
    return { ok: true, status: 'exists', item: exactMatch, templates }
  }

  const sameNameMatch = list.find(item => item.nama.toLowerCase() === targetNamaLower)
  if (sameNameMatch) {
    sameNameMatch.nama = cleanNama
    sameNameMatch.nip = cleanNip
    writeTemplates(templates)
    return { ok: true, status: 'updated', item: sameNameMatch, templates }
  }

  const created = {
    id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    nama: cleanNama,
    nip: cleanNip,
  }
  list.push(created)
  writeTemplates(templates)
  return { ok: true, status: 'created', item: created, templates }
}

export function deleteSignatoryTemplate(role, id) {
  const templates = loadSignatoryTemplates()
  if (!VALID_ROLES.has(role) || !id) return templates

  templates[role] = templates[role].filter(item => item.id !== String(id))
  writeTemplates(templates)
  return templates
}
