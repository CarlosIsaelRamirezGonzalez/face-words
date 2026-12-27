// ── Intro ────────────────────────────────────────────────────────────────────────
// La única parte automática: un "Te amo" solo en primer plano y la cámara que se
// aleja hasta mostrar el retrato completo. Después manda el cursor (ver main.js).
//
// Es una lista de fotogramas clave; entre dos claves se interpola con una curva
// suave. Cada clave dice cómo debe estar todo en ese segundo:
//   t: segundo en que se llega a esta clave.
//   label: etapa que se muestra en la barra de abajo mientras se llega aquí.
//   cam: { x, y, zoom } posición y acercamiento de la cámara.
//   reveal: retrato visible, de 0 (solo la primera palabra) a 1.

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a, b, t) => a + (b - a) * t;

export function buildIntro({ focusWord, wordZoom }) {
  const word = { cam: { x: focusWord.x, y: focusWord.y, zoom: wordZoom }, reveal: 0 };
  const portrait = { cam: { x: 0, y: 0, zoom: 1 }, reveal: 1 };
  const keys = [
    { t: 0, label: 'WORD', ...word },
    { t: 2.2, label: 'WORD', ...word },
    { t: 6.7, label: 'PORTRAIT', ...portrait },
  ];
  return { keys, duration: keys.at(-1).t };
}

// Regreso animado al primer "Te amo", para repetir la intro en loop. Parte de
// donde esté la cámara (retrato completo o acercada) y termina exactamente en
// la primera clave de la intro, así que la intro puede seguir sin salto.
//   from: { x, y, zoom } posición actual de la cámara.
//   reveal: el retrato se apaga solo en el último tramo, cuando la palabra ya
//   llena la pantalla.
export function buildRewind(intro, from, duration = 4) {
  const word = intro.keys[0];
  const keys = [
    { t: 0, label: 'REWIND', cam: { ...from }, reveal: 1 },
    { t: duration, label: 'WORD', cam: { ...word.cam }, reveal: 0 },
  ];
  return { keys, duration };
}

// Estado en el segundo `time`; después del final se queda en el retrato. El
// acercamiento se interpola en escala logarítmica para que pasar de 70× a 1× se
// sienta parejo y no de golpe.
export function sample(intro, time) {
  const { keys, duration } = intro;
  const tt = Math.min(Math.max(time, 0), duration);
  let i = 1;
  while (i < keys.length - 1 && keys[i].t < tt) i++;
  const a = keys[i - 1];
  const b = keys[i];
  const k = ease(Math.min(1, Math.max(0, (tt - a.t) / (b.t - a.t || 1))));
  return {
    done: time >= duration,
    progress: tt / duration,
    label: b.label,
    cam: {
      x: lerp(a.cam.x, b.cam.x, k),
      y: lerp(a.cam.y, b.cam.y, k),
      zoom: Math.exp(lerp(Math.log(a.cam.zoom), Math.log(b.cam.zoom), k)),
    },
    reveal: lerp(a.reveal, b.reveal, k),
  };
}
