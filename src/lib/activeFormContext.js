import { ref } from 'vue'

export const activeFormContext = ref(null)

export function setActiveFormContext({
  id_wilayah,
  jenis_periode = 'bulanan',
  bulan = 1,
  triwulan = 1,
  tahun = 2026,
}) {
  activeFormContext.value = {
    id_wilayah: Number(id_wilayah),
    jenis_periode: jenis_periode === 'triwulan' ? 'triwulan' : 'bulanan',
    bulan: Number(bulan) || 1,
    triwulan: Number(triwulan) || 1,
    tahun: Number(tahun) || 2026,
  }
}

export function clearActiveFormContext() {
  activeFormContext.value = null
}
