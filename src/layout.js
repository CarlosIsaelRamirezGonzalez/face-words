// ── Acomodo de palabras ──────────────────────────────────────────────────────────
// Llena la foto de renglones de texto, como una carta escrita muy apretada.
// Cada renglón tiene un tamaño de letra al azar y las palabras van una tras otra
// hasta salirse del borde.
//
// Cada palabra devuelta tiene:
//   x, y: centro, en unidades del mundo (la foto está centrada en 0, 0).
//   w, h: ancho y alto del rectángulo.
//   phrase: índice de su frase en PHRASES.

// Tamaños de renglón y qué tan seguido sale cada uno. Hay muchos chicos y pocos
// grandes, para que el retrato tenga detalle y algunas palabras se lean de lejos.
const TIERS = [0.55, 0.75, 1.0, 1.4, 2.1];
const WEIGHTS = [0.34, 0.28, 0.2, 0.12, 0.06];

// Generador de azar con semilla (mulberry32): mismo número, mismo resultado.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickTier(rand) {
  let r = rand();
  for (let i = 0; i < TIERS.length; i++) {
    r -= WEIGHTS[i];
    if (r <= 0) return TIERS[i];
  }
  return TIERS[0];
}

// Una pasada de acomodo con todos los tamaños multiplicados por `scale`.
function fill(worldW, worldH, entries, scale, seed) {
  const rand = seededRandom(seed);
  const words = [];
  let top = worldH / 2;
  while (top > -worldH / 2) {
    const h = pickTier(rand) * scale;
    const y = top - h / 2;
    let x = -worldW / 2 - rand() * h * 3;
    while (x < worldW / 2) {
      const phrase = Math.floor(rand() * entries.length);
      const w = h * entries[phrase].aspect;
      if (x + w / 2 > -worldW / 2 && x + w / 2 < worldW / 2) {
        words.push({ x: x + w / 2, y, w, h, phrase });
      }
      x += w + h * 0.2;
    }
    top -= h * 0.9; // los renglones se enciman un poco, como en el reel
  }
  return words;
}

// La cantidad de palabras depende del tamaño de letra. Se hace una pasada de
// prueba y se corrige la escala para acercarse a `target`.
export function layoutWords(worldW, worldH, entries, target, seed) {
  const trial = fill(worldW, worldH, entries, 1, seed);
  const scale = Math.sqrt(trial.length / target);
  return fill(worldW, worldH, entries, scale, seed);
}
