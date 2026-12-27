// ── Configuración ────────────────────────────────────────────────────────────────
// Todo lo que cambias para usar otra foto o ajustar el efecto está aquí.
export const CONFIG = {
  // Foto del retrato y sus puntos (los genera tools/landmarks.py).
  photo: '/photo.jpg',
  landmarks: '/landmarks.json',

  // Cuántas frases se reparten sobre la foto. El reel usa unas 7,000.
  wordCount: 7000,

  // Semilla del azar: la misma semilla da siempre el mismo acomodo de palabras.
  seed: 7,

  // Acercamiento del modo macro (se activa y desactiva con un clic).
  macroZoom: 3.2,

  // Radio del foco de color, en unidades del mundo (la foto mide 100 de alto).
  spotRadius: 10,

  // Paletas de las letras. Se cambian con las teclas 1, 2 y 3 (o P para pasar a
  // la siguiente) y la elegida se recuerda. Todas bajan las luces para que de
  // noche no deslumbre:
  //   maxBright: brillo máximo de una letra (1 = blanco puro).
  //   saturation: cuánto color de la foto se conserva (solo en Foto).
  //   solo: color del primer "Te amo".
  //   bloom: intensidad del resplandor con el retrato completo.
  palettes: [
    { name: 'Foto', maxBright: 0.82, saturation: 0.65, solo: [1.0, 0.82, 0.74], bloom: 0.28 },
    { name: 'Cálido', maxBright: 0.8, saturation: 0, solo: [1.0, 0.72, 0.62], bloom: 0.3 },
    { name: 'Clásico', maxBright: 0.82, saturation: 0, solo: [0.94, 0.94, 0.94], bloom: 0.3 },
  ],
  defaultPalette: 1,
};
