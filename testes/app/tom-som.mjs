// Música sintetizada (acordes, baixo, melodia e bateria) para testar "Descobrir o tom",
// e a mesma conta de espectro que o navegador faz no AnalyserNode.
export const TAXA = 44100;
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

function sorteio(semente) {
  let s = semente >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// graus: 0 = primeiro grau do tom. Em tom menor o V sai maior (como na maioria das músicas).
export function musica({ tonica, menor = false, graus, voltas = 2, segundos = 2, desafina = 0, bateria = true, semente = 1 }) {
  const escala = menor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const total = Math.round(TAXA * segundos * graus.length * voltas), som = new Float32Array(total), r = sorteio(semente);
  const tocar = (midi, inicio, dur, forca, harmonicos) => {
    const f = hz(midi + desafina), ate = Math.min(total, inicio + dur);
    for (let h = 1; h <= harmonicos; h++) {
      const passo = 2 * Math.PI * f * h / TAXA, a = forca / Math.pow(h, 1.2), fase = r() * 6.28;
      for (let i = inicio; i < ate; i++) som[i] += a * Math.min(1, (i - inicio) / 400, (ate - i) / 400) * Math.sin(passo * (i - inicio) + fase);
    }
  };
  const compasso = Math.round(TAXA * segundos);
  for (let n = 0; n < graus.length * voltas; n++) {
    const g = graus[n % graus.length], inicio = n * compasso;
    const notas = [0, 2, 4].map(k => tonica + escala[(g + k) % 7] + (g + k >= 7 ? 12 : 0));
    if (menor && g === 4) notas[1] += 1;
    for (const x of notas) tocar(48 + (x % 24) + (x % 24 < 7 ? 12 : 0), inicio, compasso, 0.05, 8);
    tocar(36 + (notas[0] % 12), inicio, compasso, 0.10, 6);
    for (let k = 0; k < 4; k++) {
      const m = r() < 0.7 ? notas[Math.floor(r() * 3)] : tonica + escala[Math.floor(r() * 7)];
      tocar(72 + (m % 12), inicio + k * compasso / 4, compasso / 4, 0.045, 5);
    }
  }
  if (bateria) for (let b = 0; b < total; b += TAXA / 2) {
    for (let i = 0; i < 3500 && b + i < total; i++) som[b + i] += (r() - 0.5) * 0.25 * Math.exp(-i / 900) + 0.12 * Math.exp(-i / 1500) * Math.sin(2 * Math.PI * 55 * i / TAXA);
  }
  return som;
}

export function wav(som) {
  const b = Buffer.alloc(44 + som.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + som.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(TAXA, 24); b.writeUInt32LE(TAXA * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(som.length * 2, 40);
  for (let i = 0; i < som.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, som[i])) * 32767), 44 + i * 2);
  return b;
}

// Espectro em dB como o getFloatFrequencyData: janela de Blackman, módulo dividido pelo tamanho
const N = 16384;
const janela = Float64Array.from({ length: N }, (_, n) => 0.42 - 0.5 * Math.cos(2 * Math.PI * n / N) + 0.08 * Math.cos(4 * Math.PI * n / N));
export function espectro(som, inicio) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (som[inicio + i] || 0) * janela[i];
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  const db = new Float32Array(N / 2);
  for (let i = 0; i < N / 2; i++) db[i] = 20 * Math.log10(Math.hypot(re[i], im[i]) / N);
  return db;
}
export const TAMANHO = N;
