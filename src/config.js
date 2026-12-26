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
};
