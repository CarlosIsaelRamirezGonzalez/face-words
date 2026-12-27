// ── Shaders ──────────────────────────────────────────────────────────────────────
// Programas que corren en la tarjeta de video, uno por cada pixel o vértice.
//
// Uniformes compartidos (valores iguales para todas las palabras):
//   uPhoto: la foto. uAtlas: el atlas de frases.
//   uWorldSize: ancho y alto de la foto en unidades del mundo.
//   uSpot: centro del foco de color. uSpotRadius: su radio.
//   uSpotOn: qué tan encendido está el foco, de 0 a 1.
//   uReveal: qué tanto se ve el retrato, de 0 (solo la primera palabra) a 1.
//   uFocus: índice de la palabra que se ve sola al principio.
//   uTime: segundos desde que arrancó, para que las palabras floten.
//   uWarm: color cálido del brillo.
//   uLevels: brillo mínimo y máximo de la cara (de 0 a 1); se estira el contraste
//     para que ese rango ocupe de negro a blanco, aunque el fondo sea más claro.
//   uFace: elipse alrededor de la cara y el pelo, (centro x, centro y, radio x,
//     radio y) en unidades del mundo. Fuera de ella las letras se apagan.
//   uPalette: paleta de las letras. 0 = Foto (colores reales de la foto, apagados),
//     1 = Cálido (rosa, ámbar y durazno, un tono por idioma), 2 = Clásico (gris).
//   uMaxBright: brillo máximo de una letra (de 0 a 1). Menos de 1 = sin blancos
//     puros, para que de noche no deslumbre.
//   uSaturation: cuánto color de la foto conservan las letras en la paleta Foto.
//   uSoloColor: color del primer "Te amo", el que se ve solo al principio.

// ── Palabras: vértices ──────────────────────────────────────────────────────────
// Coloca cada rectángulo en su lugar. Las palabras cerca del foco crecen un poco
// y se mecen, como si flotaran.
export const wordsVertex = /* glsl */ `
  uniform vec2 uWorldSize;
  uniform vec2 uSpot;
  uniform float uSpotRadius;
  uniform float uSpotOn;
  uniform float uFocus;
  uniform float uTime;

  attribute vec2 aCenter;
  attribute vec2 aSize;
  attribute vec4 aUv;
  attribute float aSeed;
  attribute float aIndex;

  varying vec2 vAtlasUv;
  varying vec2 vPhotoUv;
  varying float vSpot;
  varying float vFocus;
  varying float vHue;

  void main() {
    float d = distance(aCenter, uSpot);
    float m = (1.0 - smoothstep(uSpotRadius * 0.25, uSpotRadius, d)) * uSpotOn;

    vec2 lift = vec2(
      sin(uTime * 0.8 + aSeed * 6.2831) * 0.35,
      sin(uTime * 1.3 + aSeed * 12.566) * 0.55
    ) * m;
    float grow = 1.0 + 0.3 * m;

    vec2 world = aCenter + position.xy * aSize * grow + lift;

    vAtlasUv = mix(aUv.xy, aUv.zw, position.xy + 0.5);
    vPhotoUv = aCenter / uWorldSize + 0.5 + position.xy * aSize / uWorldSize;
    vSpot = m;
    vFocus = 1.0 - step(0.5, abs(aIndex - uFocus));
    // Un número fijo por frase (la misma celda del atlas = el mismo idioma), para
    // darle a cada idioma su propio tono en la paleta Cálido.
    vHue = fract(sin(dot(aUv.xy, vec2(127.1, 311.7))) * 43758.5453);

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 0.0, 1.0);
  }
`;

// ── Palabras: color ─────────────────────────────────────────────────────────────
// Cada pixel de letra toma el brillo de la foto en ese punto: claro donde la foto
// es clara, casi invisible donde es oscura. El brillo nunca pasa de uMaxBright.
// El tono depende de la paleta (ver uPalette). Dentro del foco toma el color real
// de la foto más un toque cálido.
export const wordsFragment = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform sampler2D uPhoto;
  uniform float uReveal;
  uniform vec3 uWarm;
  uniform vec2 uWorldSize;
  uniform vec2 uLevels;
  uniform vec4 uFace;
  uniform float uPalette;
  uniform float uMaxBright;
  uniform float uSaturation;
  uniform vec3 uSoloColor;

  varying vec2 vAtlasUv;
  varying vec2 vPhotoUv;
  varying float vSpot;
  varying float vFocus;
  varying float vHue;

  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

  // Un color con luminancia 1: así el brillo lo decide solo el tono de la foto.
  vec3 unitLuma(vec3 c) {
    return c / max(dot(c, LUMA), 0.001);
  }

  void main() {
    float glyph = texture2D(uAtlas, vAtlasUv).a;
    if (glyph < 0.02) discard;

    vec3 photo = texture2D(uPhoto, clamp(vPhotoUv, 0.0, 1.0)).rgb;
    float lum = sqrt(dot(photo, vec3(0.2126, 0.7152, 0.0722)));
    float tone = smoothstep(uLevels.x, uLevels.y, lum);

    // Fondo apagado: el retrato vive dentro de la elipse de la cara.
    vec2 world = (vPhotoUv - 0.5) * uWorldSize;
    float e = length((world - uFace.xy) / uFace.zw);
    tone *= mix(0.22, 1.0, 1.0 - smoothstep(0.75, 1.2, e));

    float bright = pow(tone, 1.4) * uMaxBright + 0.02;

    vec3 tint;
    if (uPalette < 0.5) {
      // Foto: el color real de ese punto, con poca saturación y un poco cálido.
      vec3 chroma = mix(vec3(dot(photo, LUMA)), photo, uSaturation);
      tint = unitLuma(chroma * vec3(1.04, 0.98, 0.9) + 0.02);
    } else if (uPalette < 1.5) {
      // Cálido: cada idioma entre rosa, durazno y ámbar.
      vec3 rose = vec3(1.0, 0.6, 0.66);
      vec3 peach = vec3(1.0, 0.7, 0.56);
      vec3 amber = vec3(1.0, 0.78, 0.45);
      vec3 c = vHue < 0.5 ? mix(rose, peach, vHue * 2.0) : mix(peach, amber, vHue * 2.0 - 1.0);
      tint = unitLuma(c);
    } else {
      // Clásico: gris, con las mismas luces bajadas.
      tint = vec3(1.0);
    }
    // Ningún canal llega a blanco puro.
    vec3 gray = min(tint * bright, vec3(0.95));
    vec3 colour = min(photo * 1.35 + uWarm * 0.1, vec3(1.0));
    vec3 col = mix(gray, colour, vSpot);

    float alpha = glyph * mix(0.16, 1.0, tone);
    alpha = min(1.0, alpha + glyph * vSpot * 0.35);
    alpha *= uReveal;

    // La primera palabra se ve completa, en su color, mientras el retrato aparece.
    float solo = vFocus * (1.0 - uReveal);
    col = mix(col, uSoloColor, solo);
    alpha = max(alpha, glyph * solo);

    gl_FragColor = vec4(col, alpha);
  }
`;

// ── Fondo ───────────────────────────────────────────────────────────────────────
// Un plano detrás de las palabras. Casi negro, salvo donde está el foco: ahí se
// asoma la foto a color con un halo cálido, que es lo que da el "brillo".
export const backdropVertex = /* glsl */ `
  uniform vec2 uWorldSize;
  varying vec2 vUv;
  varying vec2 vWorld;
  void main() {
    vUv = uv;
    vWorld = (uv - 0.5) * uWorldSize;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
  }
`;

export const backdropFragment = /* glsl */ `
  uniform sampler2D uPhoto;
  uniform vec2 uSpot;
  uniform float uSpotRadius;
  uniform float uSpotOn;
  uniform float uReveal;
  uniform vec3 uWarm;
  varying vec2 vUv;
  varying vec2 vWorld;

  void main() {
    vec3 photo = texture2D(uPhoto, vUv).rgb;
    float lum = dot(photo, vec3(0.2126, 0.7152, 0.0722));
    float d = distance(vWorld, uSpot);
    float m = (1.0 - smoothstep(0.0, uSpotRadius * 1.3, d)) * uSpotOn;

    vec3 col = vec3(lum) * 0.04 * uReveal;
    col += photo * m * 0.45;
    col += uWarm * m * m * 0.12;
    gl_FragColor = vec4(col, 1.0);
  }
`;
