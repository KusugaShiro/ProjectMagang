/**
 * Utilitas perapi nama tab sheet `.xlsx` langsung di sisi frontend.
 * Mengubah hanya `xl/workbook.xml` dan `docProps/app.xml` di dalam arsip ZIP
 * agar nama sheet menjadi `K1`..`K10` tanpa tambahan teks dalam kurung,
 * sekaligus mempertahankan 100% worksheet, style, rumus, dan warna tab.
 */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function hitungCrc32(bytes) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function escapeXmlAttr(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

/**
 * Normalisasi nama sheet `K5(APBN)`, `K8a(Rafie)`, `K9b(Rekap Bulwas)`, `K10(PPNS)`
 * menjadi `K5`, `K8a`, `K9b`, `K10`, dst. Teks non-sheet (mis. `Worksheets`) dibiarkan utuh.
 */
export function bersihkanNamaSheet(rawName) {
  const trimmed = String(rawName ?? '').trim()
  const match = trimmed.match(/^(K(?:10|[1-9][a-c]?))(?:\s*\(.*\))?$/i)
  if (!match) return rawName
  return `K${match[1].slice(1).toLowerCase()}`
}

async function decompressEntryPayload(bytes, method) {
  if (method === 0) return bytes
  if (method !== 8 || typeof DecompressionStream !== 'function') {
    throw new Error(`Metode kompresi ZIP tidak didukung: ${method}`)
  }
  const ds = new DecompressionStream('deflate-raw')
  const writer = ds.writable.getWriter()
  writer.write(new Uint8Array(bytes)).catch(() => {})
  writer.close().catch(() => {})
  const buf = await new Response(ds.readable).arrayBuffer()
  return new Uint8Array(buf)
}

function patchWorkbookXml(xmlText) {
  return xmlText.replace(/<sheet\b([^>]*?)\bname="([^"]*)"([^>]*)>/g, (full, before, name, after) => {
    const cleaned = bersihkanNamaSheet(name)
    if (cleaned === name) return full
    return `<sheet${before}name="${escapeXmlAttr(cleaned)}"${after}>`
  })
}

function patchAppXml(xmlText) {
  return xmlText.replace(/<vt:lpstr>([^<]*)<\/vt:lpstr>/g, (full, text) => {
    const cleaned = bersihkanNamaSheet(text)
    if (cleaned === text) return full
    return `<vt:lpstr>${escapeXmlAttr(cleaned)}</vt:lpstr>`
  })
}

function findEocdOffset(bytes) {
  const minOffset = Math.max(0, bytes.length - 65557)
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return i
    }
  }
  return -1
}

function concatUint8Arrays(chunks, totalLength) {
  const out = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

export async function rapikanNamaSheetXlsxBlob(blob) {
  try {
    const buffer = await blob.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    const view = new DataView(buffer)

    const eocdOffset = findEocdOffset(bytes)
    if (eocdOffset < 0) return blob

    const totalEntries = view.getUint16(eocdOffset + 10, true)
    const cdSize = view.getUint32(eocdOffset + 12, true)
    const cdOffset = view.getUint32(eocdOffset + 16, true)
    const zipCommentLen = view.getUint16(eocdOffset + 20, true)
    if (
      totalEntries === 0xffff ||
      cdSize === 0xffffffff ||
      cdOffset === 0xffffffff ||
      cdOffset + cdSize > eocdOffset
    ) {
      return blob
    }

    const zipComment = bytes.subarray(eocdOffset + 22, eocdOffset + 22 + zipCommentLen)
    const utf8Decoder = new TextDecoder('utf-8')
    const utf8Encoder = new TextEncoder()

    const localChunks = []
    const cdChunks = []
    let currentOffset = 0
    let cdTotalBytes = 0
    let cursor = cdOffset

    for (let idx = 0; idx < totalEntries; idx++) {
      if (cursor + 46 > eocdOffset || view.getUint32(cursor, true) !== 0x02014b50) {
        return blob
      }

      const verMade = view.getUint16(cursor + 4, true)
      const verNeed = view.getUint16(cursor + 6, true)
      let flags = view.getUint16(cursor + 8, true)
      let method = view.getUint16(cursor + 10, true)
      const modTime = view.getUint16(cursor + 12, true)
      const modDate = view.getUint16(cursor + 14, true)
      let crc = view.getUint32(cursor + 16, true)
      let compSize = view.getUint32(cursor + 20, true)
      let uncompSize = view.getUint32(cursor + 24, true)
      const nameLen = view.getUint16(cursor + 28, true)
      const extraLen = view.getUint16(cursor + 30, true)
      const commentLen = view.getUint16(cursor + 32, true)
      const internalAttr = view.getUint16(cursor + 36, true)
      const externalAttr = view.getUint32(cursor + 38, true)
      const origLocalOffset = view.getUint32(cursor + 42, true)

      if (
        compSize === 0xffffffff ||
        uncompSize === 0xffffffff ||
        origLocalOffset === 0xffffffff ||
        origLocalOffset + 30 > cdOffset ||
        view.getUint32(origLocalOffset, true) !== 0x04034b50
      ) {
        return blob
      }

      const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen)
      const cdExtraBytes = bytes.subarray(cursor + 46 + nameLen, cursor + 46 + nameLen + extraLen)
      const commentBytes = bytes.subarray(
        cursor + 46 + nameLen + extraLen,
        cursor + 46 + nameLen + extraLen + commentLen,
      )
      const entryName = utf8Decoder.decode(nameBytes)

      const lfNameLen = view.getUint16(origLocalOffset + 26, true)
      const lfExtraLen = view.getUint16(origLocalOffset + 28, true)
      const dataStart = origLocalOffset + 30 + lfNameLen + lfExtraLen
      const dataEnd = dataStart + compSize
      if (dataEnd > cdOffset) return blob

      let payloadBytes = bytes.subarray(dataStart, dataEnd)
      let localExtraBytes = bytes.subarray(
        origLocalOffset + 30 + lfNameLen,
        origLocalOffset + 30 + lfNameLen + lfExtraLen,
      )
      let cdExtraOut = cdExtraBytes

      // Hilangkan bit data descriptor karena ukuran/CRC sudah lengkap di header
      flags = flags & ~0x0008

      if (entryName === 'xl/workbook.xml' || entryName === 'docProps/app.xml') {
        const rawBytes = await decompressEntryPayload(payloadBytes, method)
        const xml = utf8Decoder.decode(rawBytes)
        const patchedXml =
          entryName === 'xl/workbook.xml' ? patchWorkbookXml(xml) : patchAppXml(xml)
        payloadBytes = utf8Encoder.encode(patchedXml)
        method = 0
        flags = 0
        crc = hitungCrc32(payloadBytes)
        compSize = payloadBytes.length
        uncompSize = payloadBytes.length
        localExtraBytes = new Uint8Array(0)
        cdExtraOut = new Uint8Array(0)
      }

      const localHeader = new Uint8Array(30 + nameBytes.length + localExtraBytes.length)
      const lhView = new DataView(localHeader.buffer)
      lhView.setUint32(0, 0x04034b50, true)
      lhView.setUint16(4, method === 0 ? 20 : verNeed, true)
      lhView.setUint16(6, flags, true)
      lhView.setUint16(8, method, true)
      lhView.setUint16(10, modTime, true)
      lhView.setUint16(12, modDate, true)
      lhView.setUint32(14, crc, true)
      lhView.setUint32(18, compSize, true)
      lhView.setUint32(22, uncompSize, true)
      lhView.setUint16(26, nameBytes.length, true)
      lhView.setUint16(28, localExtraBytes.length, true)
      localHeader.set(nameBytes, 30)
      localHeader.set(localExtraBytes, 30 + nameBytes.length)

      const cdHeader = new Uint8Array(46 + nameBytes.length + cdExtraOut.length + commentBytes.length)
      const cdView = new DataView(cdHeader.buffer)
      cdView.setUint32(0, 0x02014b50, true)
      cdView.setUint16(4, verMade, true)
      cdView.setUint16(6, method === 0 ? 20 : verNeed, true)
      cdView.setUint16(8, flags, true)
      cdView.setUint16(10, method, true)
      cdView.setUint16(12, modTime, true)
      cdView.setUint16(14, modDate, true)
      cdView.setUint32(16, crc, true)
      cdView.setUint32(20, compSize, true)
      cdView.setUint32(24, uncompSize, true)
      cdView.setUint16(28, nameBytes.length, true)
      cdView.setUint16(30, cdExtraOut.length, true)
      cdView.setUint16(32, commentBytes.length, true)
      cdView.setUint16(34, 0, true)
      cdView.setUint16(36, internalAttr, true)
      cdView.setUint32(38, externalAttr, true)
      cdView.setUint32(42, currentOffset, true)
      cdHeader.set(nameBytes, 46)
      cdHeader.set(cdExtraOut, 46 + nameBytes.length)
      cdHeader.set(commentBytes, 46 + nameBytes.length + cdExtraOut.length)

      localChunks.push(localHeader, payloadBytes)
      currentOffset += localHeader.length + payloadBytes.length

      cdChunks.push(cdHeader)
      cdTotalBytes += cdHeader.length

      cursor += 46 + nameLen + extraLen + commentLen
    }

    const eocd = new Uint8Array(22 + zipComment.length)
    const eocdView = new DataView(eocd.buffer)
    eocdView.setUint32(0, 0x06054b50, true)
    eocdView.setUint16(4, 0, true)
    eocdView.setUint16(6, 0, true)
    eocdView.setUint16(8, totalEntries, true)
    eocdView.setUint16(10, totalEntries, true)
    eocdView.setUint32(12, cdTotalBytes, true)
    eocdView.setUint32(16, currentOffset, true)
    eocdView.setUint16(20, zipComment.length, true)
    eocd.set(zipComment, 22)

    const finalBytes = concatUint8Arrays(
      [...localChunks, ...cdChunks, eocd],
      currentOffset + cdTotalBytes + eocd.length,
    )
    return new Blob([finalBytes], {
      type:
        blob.type ||
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
  } catch {
    return blob
  }
}
