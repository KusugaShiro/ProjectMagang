import { ref } from 'vue'

export const activeFormContext = ref(null)

export function setActiveFormContext({
  id_wilayah,
  jenis_periode = 'bulanan',
  bulan = null,
  triwulan = null,
  tahun = null,
}) {
  const now = new Date()
  const resolvedBulan = Number(bulan) || (now.getMonth() + 1)
  const resolvedTahun = Number(tahun) || now.getFullYear()
  const resolvedTriwulan = Number(triwulan) || Math.floor((resolvedBulan + 2) / 3)
  activeFormContext.value = {
    id_wilayah: Number(id_wilayah),
    jenis_periode: jenis_periode === 'triwulan' ? 'triwulan' : 'bulanan',
    bulan: resolvedBulan,
    triwulan: resolvedTriwulan,
    tahun: resolvedTahun,
  }
}

export function clearActiveFormContext() {
  activeFormContext.value = null
}
