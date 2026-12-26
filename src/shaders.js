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

    gl_Position = projectionMatrix * viewMatrix * vec4(world, 0.0, 1.0);
  }
`;

// ── Palabras: color ─────────────────────────────────────────────────────────────
// Cada pixel de letra toma el brillo de la foto en ese punto: blanco donde la
// foto es clara, casi invisible donde es oscura. Dentro del foco toma el color
// real de la foto más un toque cálido.
export const wordsFragment = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform sampler2D uPhoto;
  uniform float uReveal;
  uniform vec3 uWarm;
  uniform vec2 uWorldSize;
  uniform vec2 uLevels;
  uniform vec4 uFace;

  varying vec2 vAtlasUv;
  varying vec2 vPhotoUv;
  varying float vSpot;
  varying float vFocus;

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

    vec3 gray = vec3(pow(tone, 1.4) * 1.1 + 0.02);
    vec3 colour = photo * 1.6 + uWarm * 0.12;
    vec3 col = mix(gray, colour, vSpot);

    float alpha = glyph * mix(0.16, 1.0, tone);
    alpha = min(1.0, alpha + glyph * vSpot * 0.35);
    alpha *= uReveal;

    // La primera palabra se ve blanca y completa mientras el retrato aparece.
    float solo = vFocus * (1.0 - uReveal);
    col = mix(col, vec3(1.0), solo);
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
