import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { CONFIG } from './config.js';
import { PHRASES } from './phrases.js';
import { buildAtlas } from './atlas.js';
import { layoutWords, seededRandom } from './layout.js';
import { buildIntro, buildRewind, sample } from './timeline.js';
import { wordsVertex, wordsFragment, backdropVertex, backdropFragment } from './shaders.js';

// ── Escena, cámara y brillo ──────────────────────────────────────────────────────
// Se crean una sola vez. Al cambiar de foto solo se rehacen las palabras y el
// fondo. La cámara es ortográfica: sin perspectiva, solo acercar y mover.
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color('#000');

const camera = new THREE.OrthographicCamera();
camera.position.z = 10;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// Umbral alto: solo resplandece lo más claro, no toda la cara.
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 0.72);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// El atlas de frases no depende de la foto: se dibuja una vez.
const atlas = buildAtlas(PHRASES);

// Uniformes compartidos entre las palabras y el fondo (ver shaders.js).
const uniforms = {
  uPhoto: { value: null },
  uAtlas: { value: atlas.texture },
  uWorldSize: { value: new THREE.Vector2(100, 100) },
  uSpot: { value: new THREE.Vector2() },
  uSpotRadius: { value: CONFIG.spotRadius },
  uSpotOn: { value: 0 },
  uReveal: { value: 0 },
  uFocus: { value: 0 },
  uTime: { value: 0 },
  uWarm: { value: new THREE.Color(1.0, 0.62, 0.32) },
  uLevels: { value: new THREE.Vector2(0.06, 0.78) },
  uFace: { value: new THREE.Vector4(0, 0, 1000, 1000) },
  uPalette: { value: 0 },
  uMaxBright: { value: 0.78 },
  uSaturation: { value: 0.4 },
  uSoloColor: { value: new THREE.Color(1, 1, 1) },
};

// ── Paleta ───────────────────────────────────────────────────────────────────────
// Teclas 1, 2 y 3 eligen la paleta (ver CONFIG.palettes); P pasa a la siguiente.
// La elegida se guarda para la próxima vez. Al cambiar aparece su nombre un
// momento, abajo a la izquierda.
const PALETTE_KEY = 'face-words.palette';
let palette = CONFIG.palettes[0];

function setPalette(index, announce = false) {
  const i = (index + CONFIG.palettes.length) % CONFIG.palettes.length;
  palette = CONFIG.palettes[i];
  uniforms.uPalette.value = i;
  uniforms.uMaxBright.value = palette.maxBright;
  uniforms.uSaturation.value = palette.saturation;
  uniforms.uSoloColor.value.setRGB(...palette.solo);
  localStorage.setItem(PALETTE_KEY, String(i));
  if (announce) showToast(`Paleta: ${palette.name}`);
}

const toastEl = document.getElementById('toast');
let toastTimer = null;
function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 1200);
}

const savedPalette = Number(localStorage.getItem(PALETTE_KEY));
setPalette(Number.isInteger(savedPalette) && localStorage.getItem(PALETTE_KEY) !== null ? savedPalette : CONFIG.defaultPalette);

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const n = Number(e.key);
  if (n >= 1 && n <= CONFIG.palettes.length) setPalette(n - 1, true);
  else if (e.key === 'p' || e.key === 'P') setPalette(uniforms.uPalette.value + 1, true);
});

const wordsMaterial = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: wordsVertex,
  fragmentShader: wordsFragment,
  transparent: true,
  depthTest: false,
  depthWrite: false,
});
const backdropMaterial = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: backdropVertex,
  fragmentShader: backdropFragment,
});

// ── Mundo ────────────────────────────────────────────────────────────────────────
// La foto mide 100 unidades de alto y está centrada en (0, 0); el ancho depende
// de su proporción. Todo (palabras, cámara, foco) se mide en estas unidades.
const WORLD_H = 100;
let worldW = 100;

// Ajusta la cámara para que la foto completa quepa en la ventana con zoom 1.
function fitCamera() {
  const w = innerWidth;
  const h = innerHeight;
  const aspect = w / h;
  const viewH = Math.max(WORLD_H, worldW / aspect) * 1.06;
  camera.left = (-viewH * aspect) / 2;
  camera.right = (viewH * aspect) / 2;
  camera.top = viewH / 2;
  camera.bottom = -viewH / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
}
addEventListener('resize', fitCamera);

// Mitad del ancho y alto visibles con zoom 1, en unidades del mundo.
const halfView = () => ({ x: (camera.right - camera.left) / 2, y: (camera.top - camera.bottom) / 2 });

// ── Contraste de la cara ─────────────────────────────────────────────────────────
// Mide qué tan clara es la cara para estirar el contraste solo con ella: si el
// fondo es una ventana muy clara, no se come el retrato. Se reduce la foto a 128
// px, se calcula el brillo de cada pixel dentro de la caja de la cara (con la
// misma fórmula que el shader) y se toman los percentiles 3 y 97.
function faceLevels(image, [x1, y1, x2, y2]) {
  const W = 128;
  const H = Math.round((W * image.height) / image.width);
  const ctx = Object.assign(document.createElement('canvas'), { width: W, height: H })
    .getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  const lin = (v) => (v / 255) ** 2.2;
  const values = [];
  for (let y = Math.floor(y1 * H); y < Math.ceil(y2 * H); y++) {
    for (let x = Math.floor(x1 * W); x < Math.ceil(x2 * W); x++) {
      const i = (y * W + x) * 4;
      values.push(Math.sqrt(0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2])));
    }
  }
  values.sort((a, b) => a - b);
  const pick = (q) => values[Math.floor(q * (values.length - 1))];
  return [pick(0.03), Math.max(pick(0.97), pick(0.03) + 0.2)];
}

// ── Retrato ──────────────────────────────────────────────────────────────────────
// Todo lo que depende de la foto. `portrait` guarda lo del retrato actual:
//   words: las palabras (ver layout.js). center: sus centros en un arreglo plano.
//   intro: los fotogramas clave del inicio.
let portrait = null;
let wordsMesh = null;
let backdrop = null;

const $ = (id) => document.getElementById(id);

function buildPortrait(photo, landmarks) {
  // Paso 1: soltar el retrato anterior.
  if (wordsMesh) {
    scene.remove(wordsMesh, backdrop);
    wordsMesh.geometry.dispose();
    backdrop.geometry.dispose();
    uniforms.uPhoto.value?.dispose();
  }

  // Paso 2: medidas del mundo para esta foto.
  photo.colorSpace = THREE.SRGBColorSpace;
  worldW = WORLD_H * (photo.image.width / photo.image.height);
  uniforms.uPhoto.value = photo;
  uniforms.uWorldSize.value.set(worldW, WORLD_H);
  fitCamera();

  // Paso 3: contraste y elipse de la cara. La elipse es más grande que la caja
  // del detector para incluir el pelo y el cuello.
  const [bx1, by1, bx2, by2] = landmarks.box;
  uniforms.uLevels.value.set(...faceLevels(photo.image, landmarks.box));
  uniforms.uFace.value.set(
    ((bx1 + bx2) / 2 - 0.5) * worldW,
    (0.5 - ((by1 + by2) / 2 + (by2 - by1) * 0.15)) * WORLD_H,
    (bx2 - bx1) * worldW * 1.05,
    (by2 - by1) * WORLD_H * 1.15,
  );

  // Paso 4: repartir las palabras. La del principio es la más cercana a la nariz
  // (la detecta InsightFace), cambiada a "Te amo", la primera frase.
  const words = layoutWords(worldW, WORLD_H, atlas.entries, CONFIG.wordCount, CONFIG.seed);
  const [nx, ny] = landmarks.points.nose;
  const nose = { x: (nx - 0.5) * worldW, y: (0.5 - ny) * WORLD_H };
  const dist = (w) => (w.x - nose.x) ** 2 + (w.y - nose.y) ** 2;
  let focusIndex = 0;
  words.forEach((w, i) => {
    if (dist(w) < dist(words[focusIndex])) focusIndex = i;
  });
  const focus = words[focusIndex];
  focus.phrase = 0;
  focus.w = focus.h * atlas.entries[0].aspect;

  // Paso 5: cada palabra es una copia del mismo rectángulo con sus propios datos.
  const count = words.length;
  const center = new Float32Array(count * 2);
  const size = new Float32Array(count * 2);
  const uvs = new Float32Array(count * 4);
  const seeds = new Float32Array(count);
  const index = new Float32Array(count);
  const rand = seededRandom(CONFIG.seed + 1);
  words.forEach((w, i) => {
    center.set([w.x, w.y], i * 2);
    size.set([w.w, w.h], i * 2);
    uvs.set(atlas.entries[w.phrase].uv, i * 4);
    seeds[i] = rand();
    index[i] = i;
  });

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.copy(new THREE.PlaneGeometry(1, 1));
  geometry.instanceCount = count;
  geometry.setAttribute('aCenter', new THREE.InstancedBufferAttribute(center, 2));
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 2));
  geometry.setAttribute('aUv', new THREE.InstancedBufferAttribute(uvs, 4));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  geometry.setAttribute('aIndex', new THREE.InstancedBufferAttribute(index, 1));
  uniforms.uFocus.value = focusIndex;

  wordsMesh = new THREE.Mesh(geometry, wordsMaterial);
  wordsMesh.frustumCulled = false;
  backdrop = new THREE.Mesh(new THREE.PlaneGeometry(worldW, WORLD_H), backdropMaterial);
  scene.add(backdrop, wordsMesh);

  // Paso 6: intro. El acercamiento inicial hace que la primera palabra ocupe
  // media pantalla.
  const intro = buildIntro({
    focusWord: focus,
    wordZoom: (halfView().x * 2 * 0.5) / focus.w,
  });

  portrait = { words, center, count, intro };
  restartIntro();
}

// La palabra más cercana al foco, para la etiqueta del cursor.
function nearestWord(x, y) {
  const { center, count, words } = portrait;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < count; i++) {
    const d = (center[i * 2] - x) ** 2 + (center[i * 2 + 1] - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return PHRASES[words[best].phrase];
}

// ── Cursor ───────────────────────────────────────────────────────────────────────
// Después de la intro, el foco de color sigue al cursor. Un clic acerca la cámara
// (modo macro) y otro clic la aleja. Un doble clic reinicia la intro. En macro funciona como lupa: el punto de la
// foto que está debajo del cursor siempre es el que se ve aumentado, así que
// moviendo el cursor recorres la foto acercada.
//
// Estado:
//   pointer.inside: el cursor está sobre la escena.
//   pointer.x, pointer.y: posición en pixeles de pantalla.
//   macro: si el modo macro está activo. macroAmount: qué tanto se ve, de 0 a 1.
const pointer = { inside: false, x: 0, y: 0 };
let macro = false;
let macroAmount = 0;
let introTime = 0;
let spotOn = 0;

function restartIntro() {
  introTime = 0;
  rewind = null;
  macro = false;
  macroAmount = 0;
}

// Doble clic: la cámara regresa animada al primer "Te amo" (ver buildRewind) y
// al llegar vuelve a correr la intro.
//   rewind: la animación de regreso en curso, o null. rewindTime: su segundo.
let rewind = null;
let rewindTime = 0;

function startRewind() {
  const from = { x: camera.position.x, y: camera.position.y, zoom: camera.zoom };
  rewind = buildRewind(portrait.intro, from);
  rewindTime = 0;
  macro = false;
}

const toNdc = (x, y) => ({ x: (x / innerWidth) * 2 - 1, y: -(y / innerHeight) * 2 + 1 });

function onPointer(e) {
  pointer.inside = true;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
}
canvas.addEventListener('pointermove', onPointer);
canvas.addEventListener('pointerleave', () => (pointer.inside = false));
// Un doble clic dispara también dos clics sueltos. Para que no muevan el zoom,
// el clic sencillo espera un momento y se cancela si llega el doble clic.
const DOUBLE_CLICK_MS = 250;
let clickTimer = null;

canvas.addEventListener('click', (e) => {
  onPointer(e);
  if (!portrait || rewind || e.detail > 1) return;
  clearTimeout(clickTimer);
  clickTimer = setTimeout(() => {
    // Un clic durante la intro solo la salta; después, cada clic alterna el zoom.
    if (introTime < portrait.intro.duration) introTime = portrait.intro.duration;
    else macro = !macro;
  }, DOUBLE_CLICK_MS);
});

// Doble clic: regresa con zoom al primer "Te amo" y repite la intro, para grabar en loop.
canvas.addEventListener('dblclick', (e) => {
  onPointer(e);
  clearTimeout(clickTimer);
  if (portrait && !rewind) startRewind();
});

// ── Ciclo de dibujo ──────────────────────────────────────────────────────────────
const cursorEl = $('cursor');
const clock = new THREE.Clock();
let lastTooltip = null;
const tooltipEl = $('tooltip');
const tooltipLang = $('tooltip-lang');
const tooltipText = $('tooltip-text');

// Acerca `value` a `target` de forma suave e independiente de los fps.
const approach = (value, target, rate, dt) => value + (target - value) * (1 - Math.exp(-rate * dt));

function frame() {
  requestAnimationFrame(frame);
  if (!portrait) return;

  const dt = Math.min(clock.getDelta(), 0.1);
  const now = performance.now();
  let s;
  if (rewind) {
    rewindTime += dt;
    s = sample(rewind, rewindTime);
    // El retrato se apaga en el último 40 % del regreso, ya con la palabra encima.
    s.reveal = 1 - THREE.MathUtils.smoothstep(s.progress, 0.6, 1);
    if (s.done) restartIntro();
    s.done = false;
  } else {
    introTime += dt;
    s = sample(portrait.intro, introTime);
  }
  const half = halfView();

  let mouse = null;

  if (!s.done) {
    // Intro: la cámara sigue los fotogramas clave.
    camera.position.set(s.cam.x, s.cam.y, 10);
    camera.zoom = s.cam.zoom;
    spotOn = approach(spotOn, 0, 6, dt);
  } else {
    // Paso 1: acercar o alejar con suavidad.
    macroAmount = approach(macroAmount, macro ? 1 : 0, macro ? 2.5 : 2, dt);
    const zoom = Math.exp(macroAmount * Math.log(CONFIG.macroZoom));
    camera.zoom = zoom;

    // Paso 2: lupa. P es el punto de la foto que queda debajo del cursor con el
    // retrato completo; la cámara se coloca para que P siga debajo del cursor con
    // cualquier zoom. Así, al llevar el cursor a una orilla, se ve esa orilla.
    const ndc = toNdc(pointer.x, pointer.y);
    const P = { x: ndc.x * half.x, y: ndc.y * half.y };
    camera.position.set(P.x * (1 - 1 / zoom), P.y * (1 - 1 / zoom), 10);

    // Paso 3: el foco de color va en P.
    if (pointer.inside) {
      mouse = P;
      uniforms.uSpot.value.set(P.x, P.y);
    }
    spotOn = approach(spotOn, pointer.inside ? 1 : 0, 8, dt);
  }
  camera.updateProjectionMatrix();

  uniforms.uSpotOn.value = spotOn;
  uniforms.uSpotRadius.value = CONFIG.spotRadius * (1 - 0.45 * macroAmount);
  uniforms.uReveal.value = s.reveal;
  uniforms.uTime.value = now / 1000;
  bloom.strength = THREE.MathUtils.lerp(0.18, palette.bloom, s.reveal);

  // Cursor propio con brillo; el del sistema se oculta sobre la escena.
  canvas.style.cursor = s.done ? 'none' : 'default';
  const showCursor = s.done && pointer.inside;
  cursorEl.style.opacity = showCursor ? 1 : 0;
  cursorEl.style.transform = `translate(${pointer.x - 4}px, ${pointer.y - 2}px)`;
  // La etiqueta solo aparece cuando el cursor está sobre la foto.
  const onPhoto = mouse && Math.abs(mouse.x) <= worldW / 2 && Math.abs(mouse.y) <= WORLD_H / 2;
  tooltipEl.style.visibility = onPhoto ? 'visible' : 'hidden';
  if (onPhoto) {
    const phrase = nearestWord(mouse.x, mouse.y);
    if (phrase !== lastTooltip) {
      lastTooltip = phrase;
      tooltipLang.textContent = phrase.lang;
      tooltipText.textContent = phrase.text;
    }
  }

  composer.render();
}

// ── Arranque ─────────────────────────────────────────────────────────────────────
// Carga la foto y sus puntos, y arranca la intro.
async function loadPortrait() {
  const [photo, landmarks] = await Promise.all([
    new THREE.TextureLoader().loadAsync(CONFIG.photo),
    fetch(CONFIG.landmarks).then((r) => r.json()),
  ]);
  buildPortrait(photo, landmarks);
}

await loadPortrait();
requestAnimationFrame(frame);
