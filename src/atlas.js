import * as THREE from 'three';

// ── Atlas de texto ───────────────────────────────────────────────────────────────
// Dibujar 7,000 textos uno por uno sería lento. En su lugar cada frase se dibuja
// una sola vez en un lienzo grande (el "atlas") y cada palabra en pantalla es un
// rectángulo que recorta su frase de ahí.
//
// Devuelve:
//   texture: la textura del atlas, con el texto en blanco sobre transparente.
//   entries: por cada frase, en el mismo orden que `phrases`:
//     uv: [u0, v0, u1, v1], esquina inferior izquierda y superior derecha
//         dentro de la textura, de 0 a 1.
//     aspect: ancho entre alto del rectángulo, para no deformar el texto.

const WIDTH = 2048;
const FONT_PX = 56;
const ROW = 80; // alto de cada renglón del atlas, con aire arriba y abajo
const PAD = 12;
const FONT = `600 ${FONT_PX}px "Iowan Old Style", "Palatino", Georgia, serif`;

export function buildAtlas(phrases) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  // Paso 1: medir cada frase y acomodarlas en renglones de izquierda a derecha.
  ctx.font = FONT;
  const boxes = [];
  let x = 0;
  let y = 0;
  for (const phrase of phrases) {
    const w = Math.ceil(ctx.measureText(phrase.text).width) + PAD * 2;
    if (x + w > WIDTH) {
      x = 0;
      y += ROW;
    }
    boxes.push({ x, y, w });
    x += w;
  }
  const height = THREE.MathUtils.ceilPowerOfTwo(y + ROW);

  // Paso 2: dibujar. Cambiar el tamaño del lienzo borra la fuente, por eso se
  // vuelve a poner después.
  canvas.width = WIDTH;
  canvas.height = height;
  ctx.font = FONT;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  phrases.forEach((phrase, i) => {
    const b = boxes[i];
    ctx.fillText(phrase.text, b.x + PAD, b.y + ROW / 2);
  });

  // Paso 3: pasar las cajas a coordenadas de textura. En WebGL la v crece hacia
  // arriba, al revés que en el lienzo.
  const entries = boxes.map((b) => ({
    uv: [b.x / WIDTH, 1 - (b.y + ROW) / height, (b.x + b.w) / WIDTH, 1 - b.y / height],
    aspect: b.w / ROW,
  }));

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  return { texture, entries };
}
