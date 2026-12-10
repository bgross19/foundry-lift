/**
 * Zero-dependency ISO/IEC 18004 QR Code matrix generator (Versions 1-4, Byte mode, ECC-L, Mask 0).
 * Supports URLs and strings up to 78 UTF-8 bytes completely offline.
 */

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  eccCodewords: number;
  maxBytes: number;
  alignPos: number | null;
}

const VERSION_SPECS: QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, eccCodewords: 7, maxBytes: 17, alignPos: null },
  { version: 2, size: 25, dataCodewords: 34, eccCodewords: 10, maxBytes: 32, alignPos: 18 },
  { version: 3, size: 29, dataCodewords: 55, eccCodewords: 15, maxBytes: 53, alignPos: 22 },
  { version: 4, size: 33, dataCodewords: 80, eccCodewords: 20, maxBytes: 78, alignPos: 26 },
];

// GF(256) with primitive polynomial 0x11d (ISO 18004 QR spec)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildRsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function computeRsEcc(data: Uint8Array, eccCount: number): Uint8Array {
  const gen = buildRsGenerator(eccCount);
  const work = new Uint8Array(data.length + eccCount);
  work.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const coef = work[i];
    if (coef === 0) continue;
    for (let j = 0; j < gen.length; j++) {
      work[i + j] ^= gfMul(gen[j], coef);
    }
  }
  return work.slice(data.length);
}

function computeBchFormatBits(eccLevelBits: number, maskId: number): number {
  const data = ((eccLevelBits & 0x3) << 3) | (maskId & 0x7);
  let rem = data << 10;
  const gen = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) {
      rem ^= gen << (i - 10);
    }
  }
  return (((data << 10) | rem) ^ 0x5412) & 0x7fff;
}

function placeFinder(
  modules: boolean[][],
  reserved: boolean[][],
  top: number,
  left: number
): void {
  const size = modules.length;
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = top + dr;
      const c = left + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      reserved[r][c] = true;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      if (!inOuter) {
        modules[r][c] = false;
      } else {
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        modules[r][c] = isBorder || isCenter;
      }
    }
  }
}

function placeAlignment(
  modules: boolean[][],
  reserved: boolean[][],
  centerR: number,
  centerC: number
): void {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = centerR + dr;
      const c = centerC + dc;
      reserved[r][c] = true;
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      modules[r][c] = dist === 2 || dist === 0;
    }
  }
}

function encodeBytePayload(bytes: Uint8Array, dataCodewords: number): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >> i) & 1);
    }
  };

  // Byte mode indicator (0100) + 8-bit length (valid for versions 1-9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  const totalBits = dataCodewords * 8;
  const termBits = Math.min(4, totalBits - bits.length);
  pushBits(0, termBits);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const out = new Uint8Array(dataCodewords);
  const byteLen = bits.length / 8;
  for (let i = 0; i < byteLen; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i * 8 + j];
    }
    out[i] = b;
  }

  let padIdx = 0;
  for (let i = byteLen; i < dataCodewords; i++) {
    out[i] = padIdx % 2 === 0 ? 0xec : 0x11;
    padIdx += 1;
  }
  return out;
}

export function generateQrMatrix(text: string): {
  size: number;
  modules: boolean[][];
} {
  const bytes = new TextEncoder().encode(text);
  const spec =
    VERSION_SPECS.find((v) => bytes.length <= v.maxBytes) ??
    VERSION_SPECS[VERSION_SPECS.length - 1];
  const clampedBytes =
    bytes.length > spec.maxBytes ? bytes.slice(0, spec.maxBytes) : bytes;

  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );

  // Finder patterns
  placeFinder(modules, reserved, 0, 0);
  placeFinder(modules, reserved, 0, size - 7);
  placeFinder(modules, reserved, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    if (!reserved[6][i]) {
      reserved[6][i] = true;
      modules[6][i] = dark;
    }
    if (!reserved[i][6]) {
      reserved[i][6] = true;
      modules[i][6] = dark;
    }
  }

  // Alignment pattern for versions 2-4
  if (spec.alignPos != null) {
    placeAlignment(modules, reserved, spec.alignPos, spec.alignPos);
  }

  // Dark module
  reserved[4 * spec.version + 9][8] = true;
  modules[4 * spec.version + 9][8] = true;

  // Format information reservation & placement (ECC-L = 0b01, Mask 0 = 0b000)
  const formatBits = computeBchFormatBits(0b01, 0b000);
  const placeFormatBit = (r: number, c: number, bitIdx: number) => {
    reserved[r][c] = true;
    modules[r][c] = ((formatBits >> bitIdx) & 1) === 1;
  };

  for (let i = 0; i <= 5; i++) placeFormatBit(8, i, 14 - i);
  placeFormatBit(8, 7, 8);
  placeFormatBit(8, 8, 7);
  placeFormatBit(7, 8, 6);
  for (let i = 0; i <= 5; i++) placeFormatBit(5 - i, 8, 5 - i);

  for (let i = 0; i <= 6; i++) placeFormatBit(size - 1 - i, 8, 14 - i);
  for (let i = 0; i <= 7; i++) placeFormatBit(8, size - 8 + i, 7 - i);

  // Encode data + RS ECC codewords
  const dataBytes = encodeBytePayload(clampedBytes, spec.dataCodewords);
  const eccBytes = computeRsEcc(dataBytes, spec.eccCodewords);
  const allCodewords = new Uint8Array(dataBytes.length + eccBytes.length);
  allCodewords.set(dataBytes, 0);
  allCodewords.set(eccBytes, dataBytes.length);

  // Place data bits in zig-zag columns, applying Mask 0: (r + c) % 2 === 0
  let bitIndex = 0;
  const totalBits = allCodewords.length * 8;
  let upward = true;

  for (let col = size - 1; col >= 0; col -= 2) {
    if (col === 6) col -= 1; // Skip vertical timing column
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (c < 0 || reserved[r][c]) continue;
        let bit = false;
        if (bitIndex < totalBits) {
          const byteVal = allCodewords[bitIndex >> 3];
          bit = ((byteVal >> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex += 1;
        }
        // Mask 0 inversion
        modules[r][c] = (r + c) % 2 === 0 ? !bit : bit;
      }
    }
    upward = !upward;
  }

  return { size, modules };
}
