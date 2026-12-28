// Restores images made by QrLink (src/ImageCodec.cs and src/ImageCodes.cs). The entropy decoder uses
// integer arithmetic only and must make exactly the same predictions as the C# encoder,
// so change both together.
const QliCodec = (() => {
  'use strict';
  const INPUTS = 8, MAX_SIDE = 4096;
  const { squash, stretch, rate } = (() => {
    const point = [1,1,1,2,3,5,8,13,22,36,60,98,162,267,439,720,1179,1919,3108,4971,7812,11955,17625,24743,32768,
      40793,47911,53581,57724,60565,62428,63617,64357,64816,65097,65269,65374,65438,65476,65500,65514,65523,65528,65531,65533,65534,65535,65535,65535];
    const squash = new Int32Array(6145), stretch = new Int16Array(65536), rate = new Int32Array(256);
    for (let i = 0; i <= 6144; i++) {
      const k = i >> 7, f = i & 127;
      const v = k >= 48 ? point[48] : (point[k] * (128 - f) + point[k + 1] * f) >> 7;
      squash[i] = Math.min(65519, Math.max(16, v));
    }
    for (let p = 0, s = 0; p < 65536; p++) {
      while (s < 6144 && squash[s] < p) s++;
      stretch[p] = s - 3072;
    }
    for (let n = 0; n < 256; n++) rate[n] = Math.floor(163840 / (n * 10 + 16));
    return { squash, stretch, rate };
  })();

  class BitReader {
    constructor(input, tableBits, sets) {
      this.shift = 32 - tableBits;
      this.chance = []; this.seen = [];
      for (let i = 0; i < INPUTS; i++) {
        this.chance.push(new Uint16Array(1 << tableBits).fill(32768));
        this.seen.push(new Uint8Array(1 << tableBits));
      }
      this.weight = new Int32Array(INPUTS * sets).fill(11468);
      this.H = new Int32Array(INPUTS); this.slot = new Int32Array(INPUTS); this.vote = new Int32Array(INPUTS);
      this.input = input; this.pos = 0; this.low = 0; this.high = 0xFFFFFFFF; this.x = 0;
      for (let i = 0; i < 4; i++) this.x = this.x * 256 + this.next();
    }
    next() { return this.pos < this.input.length ? this.input[this.pos++] : 0; }
    code(node, set) {
      const { H, slot, vote, weight, chance, seen, shift } = this;
      const start = set * INPUTS, salt = Math.imul(node + 1, 0x2F0B4C47);
      let dot = 0;
      for (let i = 0; i < INPUTS; i++) {
        const k = Math.imul(H[i] + salt | 0, 0x9E3779B1) >>> shift;
        slot[i] = k;
        vote[i] = stretch[chance[i][k]];
        dot += weight[start + i] * vote[i];
      }
      const p = squash[Math.max(-3072, Math.min(3072, Math.floor(dot / 65536))) + 3072];
      const middle = this.low + Math.floor((this.high - this.low) * p / 65536);
      const bit = this.x <= middle ? 1 : 0;
      if (bit) this.high = middle; else this.low = middle + 1;
      while ((this.low ^ this.high) >>> 24 === 0) {
        this.low = (this.low << 8) >>> 0;
        this.high = (this.high << 8 | 255) >>> 0;
        this.x = (this.x << 8 | this.next()) >>> 0;
      }
      const error = (bit << 16) - p;
      for (let i = 0; i < INPUTS; i++) {
        const w = weight[start + i] + (vote[i] * error >> 14);
        weight[start + i] = Math.max(-524288, Math.min(524288, w));
        const k = slot[i], v = chance[i][k], n = seen[i][k];
        chance[i][k] = v + (((bit ? 65535 : 0) - v) * rate[n] >> 14);
        if (n < 255) seen[i][k] = n + 1;
      }
      return bit;
    }
  }

  const mix = (a, b) => Math.imul(a ^ (b + 0x5BD1E995 + (a << 6) + (a >>> 2)), 0x5BD1E995);
  const mix3 = (a, b, c) => mix(mix(a, b), c);
  const mix4 = (a, b, c, d) => mix(mix(mix(a, b), c), d);

  // ---- Text style ----

  function readPixels(coder, w, h, colours) {
    const side = 6, above = 5, stride = w + side * 2, px = new Uint8Array(stride * (h + above)), H = coder.H;
    let depth = 0;
    while (1 << depth < colours) depth++;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y + above) * stride + x + side, n1 = o - stride, n2 = n1 - stride, n3 = n2 - stride, n4 = n3 - stride, n5 = n4 - stride;
      const W = px[o - 1], N = px[n1], NW = px[n1 - 1], NE = px[n1 + 1], WW = px[o - 2], NN = px[n2];
      let c = H[0] = mix3(W, N, 1);
      c = H[1] = mix3(c, NW, NE);
      c = H[2] = mix3(c, WW, NN);
      c = H[3] = mix3(mix3(c, px[n1 + 2], px[n1 - 2]), px[n2 + 1], px[n2 - 1]);
      c = mix4(mix3(c, px[o - 3], px[n1 + 3]), px[n1 - 3], px[n2 + 2], px[n2 - 2]);
      c = H[4] = mix4(c, px[n3], px[n3 - 1], px[n3 + 1]);
      for (let i = 4; i < 7; i++) c = mix3(c, px[o - i], px[n1 + i]);
      for (let i = -3; i < 4; i++) c = mix3(c, px[n4 + i], px[n5 + i]);
      H[5] = c;
      H[6] = mix3(W, WW, 7);
      H[7] = mix3(N, NN, 8);
      const set = (W === N ? 1 : 0) + (N === NE ? 2 : 0) + (W === NW ? 4 : 0) + (WW === W ? 8 : 0);
      if (coder.code(0, set)) { px[o] = W; continue; }
      if (N !== W && coder.code(1, 16 + set)) { px[o] = N; continue; }
      let node = 1;
      for (let b = depth - 1; b >= 0; b--) node = node * 2 + coder.code(1 + node, 32 + Math.min(15, node));
      px[o] = node - (1 << depth);
    }
    return (x, y) => px[(y + above) * stride + x + side];
  }

  // ---- Photo style ----

  const zigzag = [];
  for (let s = 0; s < 15; s++) for (let i = 0; i <= s; i++) {
    const row = s % 2 ? i : s - i, column = s - row;
    if (row < 8 && column < 8) zigzag.push(row * 8 + column);
  }
  const wave = [];
  for (let k = 0; k < 8; k++) for (let n = 0; n < 8; n++) wave.push(Math.sqrt((k ? 2 : 1) / 8) * Math.cos((2 * n + 1) * k * Math.PI / 16));

  const size = v => Math.min(v < 0 ? -v : v, 15);
  const limit = (v, most) => Math.max(-most, Math.min(most, v));

  function readNumber(coder, node, set) {
    const negative = coder.code(node, set + 2);
    let k = 1;
    while (k < 20 && coder.code(node + 1 + k, set + (k === 1 ? 0 : 1))) k++;
    if (k === 20) {
      let bits = 0, rest = 1;
      while (bits < 14 && coder.code(node + 24 + bits, set + 1)) bits++;
      for (let b = bits - 1; b >= 0; b--) rest = rest * 2 + coder.code(node + 40 + b, set + 1);
      k = 19 + rest;
    }
    return negative ? -k : k;
  }

  function readBlocks(coder, bw, bh, plane) {
    const H = coder.H, q = new Int32Array(bw * bh * 64), ends = new Int32Array(bw * bh), colour = plane > 0 ? 1 : 0;
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      const b = by * bw + bx, o = b * 64, left = bx > 0, up = by > 0, upRight = up && bx + 1 < bw, upLeft = up && left;
      const el = left ? ends[b - 1] : 0, eu = up ? ends[b - bw] : 0;
      const around = el + eu + (upRight ? ends[b - bw + 1] : 0) + (upLeft ? ends[b - bw - 1] : 0);
      H[0] = mix(plane, 901); H[1] = mix3(plane, el, 902); H[2] = mix3(plane, eu, 903); H[3] = mix3(plane, (el + eu) >> 2, 904);
      H[4] = mix4(plane, el >> 2, eu >> 2, 905); H[5] = mix3(plane, around >> 3, 906); H[6] = 906; H[7] = 907;
      let node = 1;
      for (let i = 0; i < 7; i++) node = node * 2 + coder.code(node, 0);
      const end = ends[b] = Math.min(64, node - 128);
      let sum = 0, count = 0;
      for (let i = end - 1; i >= 0; i--) {
        const z = zigzag[i], r = z >> 3, c = z & 7, a = o + z;
        const l = left ? q[a - 64] : 0, u = up ? q[a - 64 * bw] : 0;
        const ur = upRight ? q[a - 64 * bw + 64] : 0, ul = upLeft ? q[a - 64 * bw - 64] : 0;
        if (i === 0) {
          const guess = !left ? u : !up ? l : Math.abs(u - ul) < Math.abs(l - ul) ? l : u;
          const change = Math.min(9, (Math.abs(l - ul) + Math.abs(u - ul)) >> 1);
          H[0] = mix(plane, 21); H[1] = mix3(plane, change, 22); H[2] = mix3(plane, Math.min(sum, 30), 23);
          H[3] = mix4(plane, Math.min(sum >> 2, 8), change, 24); H[4] = mix3(plane, limit(u - l, 9), 25);
          H[5] = mix3(plane, size(l - ul), 26); H[6] = mix3(plane, size(u - ul), 27); H[7] = mix3(plane, l + u - 2 * guess, 28);
          q[a] = guess + (coder.code(200, 9) ? readNumber(coder, 210, 10) : 0);
          continue;
        }
        const inside = 2 * (c < 7 ? size(q[a + 1]) : 0) + 2 * (r < 7 ? size(q[a + 8]) : 0) + (c < 7 && r < 7 ? size(q[a + 9]) : 0)
          + (c < 6 ? size(q[a + 2]) : 0) + (r < 6 ? size(q[a + 16]) : 0);
        const outside = size(l) * 2 + size(u) * 2 + size(ur) + size(ul), place = plane * 64 + z;
        H[0] = mix(place, 11);
        H[1] = mix3(place, Math.min(outside, 20), 12);
        H[2] = mix3(place, Math.min(inside, 20), 13);
        H[3] = mix4(colour, Math.min(inside, 15), Math.min(outside, 15), 14);
        H[4] = mix4(place, limit(l, 3), limit(u, 3), 15);
        H[5] = mix4(place, Math.min(sum, 24), Math.min(end - i, 8), 16);
        H[6] = mix4(colour + (r === 0 ? 2 : 0) + (c === 0 ? 4 : 0), Math.min(sum, 30), Math.min(count, 12), 17);
        H[7] = mix3(mix3(colour, i >> 2, Math.min(outside, 8)), Math.min(inside, 8), Math.min(sum >> 1, 8));
        if (i !== end - 1 && !coder.code(0, 1 + Math.min(i >> 3, 3))) continue;
        q[a] = readNumber(coder, 2, 5);
        sum += size(q[a]);
        count++;
      }
    }
    return q;
  }

  function readPlane(coder, w, h, step, plane) {
    const bw = (w + 7) >> 3, bh = (h + 7) >> 3, q = readBlocks(coder, bw, bh, plane), out = new Float64Array(w * h);
    const steps = Array.from({ length: 64 }, (_, i) =>
      Math.max(1, Math.floor((step * (plane ? 16 : 10) * (100 + 12 * ((i >> 3) + (i & 7))) + 500) / 1000)));
    const t = new Float64Array(64), v = new Float64Array(64);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      const o = (by * bw + bx) * 64;
      for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) {
        let s = 0;
        for (let n = 0; n < 8; n++) s += q[o + r * 8 + n] * steps[r * 8 + n] * wave[n * 8 + k];
        t[k * 8 + r] = s;
      }
      for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) {
        let s = 0;
        for (let n = 0; n < 8; n++) s += t[r * 8 + n] * wave[n * 8 + k];
        v[k * 8 + r] = s;
      }
      for (let i = 0; i < 64; i++) {
        const x = bx * 8 + (i & 7), y = by * 8 + (i >> 3);
        if (x < w && y < h) out[y * w + x] = v[i];
      }
    }
    return out;
  }

  /** Reads a half-size colour plane at a full-size position, blending the nearest four values. */
  function between(plane, w, h, x, y) {
    const x0 = x >> 1, y0 = y >> 1;
    const x1 = Math.max(0, Math.min(w - 1, x0 + (x & 1 ? 1 : -1))), y1 = Math.max(0, Math.min(h - 1, y0 + (y & 1 ? 1 : -1)));
    return (plane[y0 * w + x0] * 9 + plane[y0 * w + x1] * 3 + plane[y1 * w + x0] * 3 + plane[y1 * w + x1]) / 16;
  }

  /** Turns the joined data back into { width, height, rgba }. */
  function restore(data) {
    if (data[0] !== 1) throw new Error('This image was made by a newer version of QrLink. Update this reader page.');
    const style = data[1], w = data[2] | data[3] << 8, h = data[4] | data[5] << 8;
    if (!w || !h || w > MAX_SIDE || h > MAX_SIDE) throw new Error('The image data is damaged.');
    const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
    if (style === 1) {
      const colours = data[6] + 1, start = 7 + colours * 3;
      const at = readPixels(new BitReader(data.subarray(start), 20, 48), w, h, colours);
      for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
        const c = 7 + at(x, y) * 3;
        rgba[o] = data[c]; rgba[o + 1] = data[c + 1]; rgba[o + 2] = data[c + 2];
      }
    } else if (style === 2) {
      const coder = new BitReader(data.subarray(7), 18, 13), cw = (w + 1) >> 1, ch = (h + 1) >> 1;
      const luma = readPlane(coder, w, h, data[6], 0), cb = readPlane(coder, cw, ch, data[6], 1), cr = readPlane(coder, cw, ch, data[6], 2);
      const clamp = v => v <= 0 ? 0 : v >= 255 ? 255 : Math.floor(v + 0.5);
      for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
        const l = luma[y * w + x] + 128, b = between(cb, cw, ch, x, y), r = between(cr, cw, ch, x, y);
        rgba[o] = clamp(l + 1.402 * r); rgba[o + 1] = clamp(l - 0.344136 * b - 0.714136 * r); rgba[o + 2] = clamp(l + 1.772 * b);
      }
    } else throw new Error('The image data is damaged.');
    return { width: w, height: h, rgba };
  }

  // ---- The text in each code ----

  const PREFIX = 'QLI1:', DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

  /** Reads the text of one code. Returns { id, index, total, bytes }, or null when it is not an image part. */
  function parsePart(text) {
    if (!text.startsWith(PREFIX)) return null;
    const s = text.slice(PREFIX.length), out = [];
    for (let i = 0; i < s.length; i += 3) {
      const d = [...s.slice(i, i + 3)].map(c => DIGITS.indexOf(c));
      if (d.length < 2 || d.includes(-1)) return null;
      const v = d[0] + d[1] * 45 + (d[2] || 0) * 2025;
      if (v > (d.length === 3 ? 65535 : 255)) return null;
      if (d.length === 3) out.push(v >> 8);
      out.push(v & 255);
    }
    if (out.length < 9) return null;
    const id = (out[0] << 24 | out[1] << 16 | out[2] << 8 | out[3]) >>> 0, index = out[4] << 8 | out[5], total = out[6] << 8 | out[7];
    return index < total ? { id, index, total, bytes: Uint8Array.from(out.slice(8)) } : null;
  }

  function crc32(data) {
    let crc = -1;
    for (const b of data) {
      crc ^= b;
      for (let i = 0; i < 8; i++) crc = crc & 1 ? crc >>> 1 ^ 0xEDB88320 : crc >>> 1;
    }
    return ~crc >>> 0;
  }

  /** Joins the parts (arrays of bytes, in order) and checks them against the id. */
  function join(parts, id) {
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { data.set(p, at); at += p.length; }
    if (crc32(data) !== id) throw new Error('The parts do not fit together. Start over and scan the codes again.');
    return data;
  }

  return { parsePart, join, restore };
})();
if (typeof module !== 'undefined') module.exports = QliCodec;
