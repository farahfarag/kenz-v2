// KENZ-QR: a small QR code encoder, so the store's link can be printed without any outside service.
// Byte mode, error correction level M, versions 1 to 10 (up to ~210 characters, plenty for a link).
// Everything here is the standard algorithm: bit stream, Reed-Solomon blocks, the matrix, the masks.

const ECC_PER_BLOCK_M = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]          // index = version
const BLOCKS_M: number[][] = [[], [1, 16], [1, 28], [1, 44], [2, 32], [2, 43], [4, 27], [4, 31], [2, 38, 2, 39], [3, 36, 2, 37], [4, 43, 1, 44]]
const TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346]
const ALIGN: number[][] = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]
const VERSION_INFO = { 7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3 } as Record<number, number>

function dataCodewords(v: number): number {
  return TOTAL_CODEWORDS[v] - ECC_PER_BLOCK_M[v] * (BLOCKS_M[v][0] + (BLOCKS_M[v][2] || 0))
}

function utf8(s: string): number[] {
  return Array.from(new TextEncoder().encode(s))
}

/** GF(256) tables, polynomial 0x11d. */
const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
;(() => {
  let x = 1
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
})()

function mul(a: number, b: number): number { return a && b ? EXP[LOG[a] + LOG[b]] : 0 }

function rsGenerator(n: number): number[] {
  let poly = [1]
  for (let i = 0; i < n; i++) {
    const next = new Array(poly.length + 1).fill(0)
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= mul(poly[j], 1)
      next[j + 1] ^= mul(poly[j], EXP[i])
    }
    poly = next
  }
  return poly
}

function rsRemainder(data: number[], eccLen: number): number[] {
  const gen = rsGenerator(eccLen)
  const out = new Array(eccLen).fill(0)
  for (const b of data) {
    const factor = b ^ out[0]
    out.shift()
    out.push(0)
    for (let i = 0; i < eccLen; i++) out[i] ^= mul(gen[i + 1], factor)
  }
  return out
}

/** Bits of one QR symbol: mode + length + bytes + terminator + padding, split into RS blocks and interleaved. */
export function codewords(text: string): { v: number; data: number[] } {
  const bytes = utf8(text)
  let v = 1
  for (; v <= 10; v++) {
    const lenBits = v < 10 ? 8 : 16
    const need = 4 + lenBits + bytes.length * 8
    if (need <= dataCodewords(v) * 8) break
  }
  if (v > 10) throw new Error('the text is too long for this QR size')
  const total = dataCodewords(v)
  const bits: number[] = []
  const push = (val: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1) }
  push(0b0100, 4)
  push(bytes.length, v < 10 ? 8 : 16)
  for (const b of bytes) push(b, 8)
  const cap = total * 8
  for (let i = 0; i < 4 && bits.length < cap; i++) bits.push(0)
  while (bits.length % 8) bits.push(0)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]
    data.push(b)
  }
  let pad = 0
  while (data.length < total) { data.push(pad % 2 === 0 ? 0xec : 0x11); pad++ }

  // split into blocks, add each block's ECC, then interleave the way the standard requires
  const spec = BLOCKS_M[v]
  const groups: { n: number; len: number }[] = [{ n: spec[0], len: spec[1] }]
  if (spec[2]) groups.push({ n: spec[2], len: spec[3] })
  const blocks: number[][] = []
  let at = 0
  for (const g of groups) for (let i = 0; i < g.n; i++) { blocks.push(data.slice(at, at + g.len)); at += g.len }
  const eccs = blocks.map((b) => rsRemainder(b, ECC_PER_BLOCK_M[v]))
  const out: number[] = []
  const maxLen = Math.max(...blocks.map((b) => b.length))
  for (let i = 0; i < maxLen; i++) for (const b of blocks) if (i < b.length) out.push(b[i])
  for (let i = 0; i < ECC_PER_BLOCK_M[v]; i++) for (const e of eccs) out.push(e[i])
  return { v, data: out }
}

function formatBits(mask: number): number {
  const data = (0b00 << 3) | mask   // 00 = error correction level M
  let rem = data << 10
  for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10)
  return ((data << 10) | rem) ^ 0x5412
}

type Grid = (0 | 1 | null)[][]

function newGrid(size: number): Grid {
  return Array.from({ length: size }, () => new Array(size).fill(null))
}

function placeFunctionPatterns(g: Grid, v: number) {
  const size = g.length
  const finder = (r: number, c: number) => {
    for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) {
      const y = r + i, x = c + j
      if (y < 0 || x < 0 || y >= size || x >= size) continue
      const inside = i >= 0 && i <= 6 && j >= 0 && j <= 6
      const dark = inside && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4))
      g[y][x] = dark ? 1 : 0
    }
  }
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0)
  for (let i = 8; i < size - 8; i++) { g[6][i] = i % 2 === 0 ? 1 : 0; g[i][6] = i % 2 === 0 ? 1 : 0 }
  for (const r of ALIGN[v]) for (const c of ALIGN[v]) {
    if ((r < 8 && c < 8) || (r < 8 && c > size - 9) || (r > size - 9 && c < 8)) continue
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const dark = Math.max(Math.abs(i), Math.abs(j)) !== 1
      g[r + i][c + j] = dark ? 1 : 0
    }
  }
  g[size - 8][8] = 1   // the dark module
}

function reserveFormat(g: Grid) {
  const size = g.length
  for (let i = 0; i < 9; i++) { if (g[8][i] === null) g[8][i] = 0; if (g[i][8] === null) g[i][8] = 0 }
  for (let i = 0; i < 8; i++) { if (g[8][size - 1 - i] === null) g[8][size - 1 - i] = 0; if (g[size - 1 - i][8] === null) g[size - 1 - i][8] = 0 }
}

function placeData(g: Grid, data: number[]) {
  const size = g.length
  const bits: number[] = []
  for (const b of data) for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1)
  let idx = 0
  let up = true
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let step = 0; step < size; step++) {
      const row = up ? size - 1 - step : step
      for (const col of [right, right - 1]) {
        if (g[row][col] !== null) continue
        g[row][col] = idx < bits.length ? (bits[idx] as 0 | 1) : 0
        idx++
      }
    }
    up = !up
  }
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
]

function penalty(g: Grid): number {
  const size = g.length
  let score = 0
  const runScore = (line: (0 | 1 | null)[]) => {
    let s = 0, run = 1
    for (let i = 1; i <= line.length; i++) {
      if (i < line.length && line[i] === line[i - 1]) run++
      else { if (run >= 5) s += 3 + (run - 5); run = 1 }
    }
    return s
  }
  for (let i = 0; i < size; i++) {
    score += runScore(g[i])
    score += runScore(g.map((row) => row[i]))
  }
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
    const v = g[r][c]
    if (v === g[r][c + 1] && v === g[r + 1][c] && v === g[r + 1][c + 1]) score += 3
  }
  const pattern = [1, 0, 1, 1, 1, 0, 1]
  const hasPattern = (line: (0 | 1 | null)[], i: number) => pattern.every((p, k) => line[i + k] === p)
  for (let i = 0; i < size; i++) {
    const row = g[i], col = g.map((r) => r[i])
    for (let j = 0; j + 7 <= size; j++) {
      for (const line of [row, col]) {
        if (hasPattern(line, j)) {
          const before = line.slice(Math.max(0, j - 4), j).every((v) => v === 0)
          const after = line.slice(j + 7, j + 11).every((v) => v === 0)
          if (before || after) score += 40
        }
      }
    }
  }
  const dark = g.flat().filter((v) => v === 1).length
  const ratio = Math.abs((dark * 100) / (size * size) - 50)
  score += Math.floor(ratio / 5) * 10
  return score
}

function writeFormat(g: Grid, mask: number) {
  const size = g.length
  const bits = formatBits(mask)
  // the 15 bits go most-significant first: down the top-left edge, then the two short runs
  const bitAt = (i: number) => (((bits >> (14 - i)) & 1) as 0 | 1)
  for (let i = 0; i < 15; i++) {
    const bit = bitAt(i)
    if (i < 6) g[8][i] = bit
    else if (i === 6) g[8][7] = bit
    else if (i === 7) g[8][8] = bit
    else if (i === 8) g[7][8] = bit
    else g[14 - i][8] = bit
    if (i < 7) g[size - 1 - i][8] = bit
    else g[8][size - 15 + i] = bit
  }
  g[size - 8][8] = 1   // the dark module: always on, and never one of the format bits
}

function writeVersion(g: Grid, v: number) {
  if (v < 7) return
  const size = g.length
  const bits = VERSION_INFO[v]
  for (let i = 0; i < 18; i++) {
    const bit = ((bits >> i) & 1) as 0 | 1
    const r = Math.floor(i / 3), c = i % 3
    g[size - 11 + c][r] = bit
    g[r][size - 11 + c] = bit
  }
}

/** The finished QR code: `true` is a dark module. `size` is the number of modules per side. */
export function qrMatrix(text: string, forceMask = -1): boolean[][] {
  const { v, data } = codewords(text)
  const size = 17 + 4 * v
  let best: Grid | null = null
  let bestScore = Infinity
  for (let mask = forceMask >= 0 ? forceMask : 0; mask < (forceMask >= 0 ? forceMask + 1 : 8); mask++) {
    const g = newGrid(size)
    placeFunctionPatterns(g, v)
    reserveFormat(g)
    writeVersion(g, v)
    placeData(g, data)
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      if (isFunctionModule(r, c, size, v)) continue
      if (MASKS[mask](r, c)) g[r][c] = g[r][c] ? 0 : 1
    }
    writeFormat(g, mask)
    const score = penalty(g)
    if (score < bestScore) { bestScore = score; best = g }
  }
  const grid = best!
  return grid.map((row) => row.map((v2) => v2 === 1))
}

/** Modules that the mask must not touch: finders, timing, alignment, format and version areas. */
function isFunctionModule(r: number, c: number, size: number, v: number): boolean {
  if (r === 6 || c === 6) return true
  if (r < 9 && c < 9) return true
  if (r < 9 && c > size - 9) return true
  if (r > size - 9 && c < 9) return true
  for (const ar of ALIGN[v]) for (const ac of ALIGN[v]) {
    if ((ar < 8 && ac < 8) || (ar < 8 && ac > size - 9) || (ar > size - 9 && ac < 8)) continue
    if (Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2) return true
  }
  if (v >= 7 && ((r < 6 && c >= size - 11 && c < size - 8) || (c < 6 && r >= size - 11 && r < size - 8))) return true
  return false
}

/** The QR as an SVG path string, ready for a print-quality image. */
export function qrSvgPath(text: string, moduleSize = 4): { path: string; size: number } {
  const m = qrMatrix(text)
  const n = m.length
  const quiet = 2
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r][c]) d += `M${(c + quiet) * moduleSize} ${(r + quiet) * moduleSize}h${moduleSize}v${moduleSize}h-${moduleSize}z`
  }
  return { path: d, size: (n + quiet * 2) * moduleSize }
}
