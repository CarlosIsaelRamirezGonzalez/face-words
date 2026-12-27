# face-words

Un retrato hecho con unas 7,000 frases de "te amo" en 69 idiomas. Está inspirado en
un reel donde una foto se arma con palabras y un cursor le devuelve el color.

## Qué hace

1. **Intro:** aparece un solo "Te amo" en primer plano, brillando. La cámara se aleja
   y aparecen las demás palabras hasta formar la cara. Un clic salta la intro.
2. **Explorar:** donde pasas el cursor, las letras recuperan el color de la foto,
   brillan, crecen un poco y flotan. Una etiqueta muestra el idioma en español y la
   frase en ese idioma (por ejemplo, *TURCO · Seni seviyorum*).
3. **Macro:** un clic acerca la cámara 3.2×. Acercada funciona como lupa: lo que está
   debajo del cursor es lo que se ve aumentado. Otro clic la aleja.
4. **Paletas:** las teclas **1**, **2** y **3** cambian el color de las letras (o **P** para pasar a la
   siguiente) y la elegida se recuerda. **Foto** usa los colores reales de la foto, apagados; **Cálido**
   le da a cada idioma un tono entre rosa, durazno y ámbar; **Clásico** es gris. Las tres bajan las luces
   (ninguna letra llega a blanco puro y el resplandor solo toca lo más claro) para que de noche no
   deslumbre. Se ajustan en `CONFIG.palettes`.
5. **Loop:** un doble clic regresa la cámara con zoom al primer "Te amo" y repite
   la intro, para grabar la animación en bucle.

## Cómo correrlo

```bash
npm install
npm run dev
```

Abre la dirección que muestra Vite (por ejemplo `http://localhost:5173`).

## Cómo cambiar la foto

1. Reemplaza `public/photo.jpg`. Funciona mejor un retrato de frente con la cara bien
   iluminada; el fondo puede ser claro, porque el contraste se ajusta con la cara.
2. Genera sus puntos con el detector de Face-recognizer:

   ```bash
   ../Face-recognizer/.venv/bin/python tools/landmarks.py public/photo.jpg
   ```

   Eso reescribe `public/landmarks.json`. Recarga la página.

   Si no tienes el entorno de Face-recognizer, crea uno con `requirements.txt`:

   ```bash
   python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
   .venv/bin/python tools/landmarks.py public/photo.jpg
   ```

   Los modelos se siguen leyendo de `../Face-recognizer/modelos`; para usar otra
   carpeta pasa `--models /ruta`.

`public/photo.jpg` es una foto personal: si subes el proyecto a un repositorio
público, agrégala al `.gitignore`.

---

## La lógica detrás

La idea es tratar la foto como un **mapa de brillo** y escribir encima, con letras,
una carta muy apretada. Cada letra no tiene un color propio: lo toma de la foto en
el punto donde está. Donde la foto es clara, la letra es blanca; donde es oscura,
casi desaparece. Vistas de lejos, miles de letras forman la cara.

### 1. Puntos de la cara (Python, una sola vez por foto)

`tools/landmarks.py` usa InsightFace (`buffalo_l`, el mismo modelo de
Face-recognizer, solo su parte de detección) para encontrar la cara y cinco puntos:
ojos, nariz y comisuras de la boca. Los guarda normalizados de 0 a 1 en
`public/landmarks.json`, así la página no depende del tamaño real de la foto.

La página usa esos datos para tres cosas:

- **La caja de la cara**, para ajustar el contraste (ver punto 4).
- **Una elipse alrededor de cara y pelo**, para apagar el fondo.
- **La nariz**, para escoger dónde aparece el "Te amo" de la intro.

### 2. El atlas de frases

Dibujar 7,000 textos uno por uno sería muy lento. En su lugar, `atlas.js` escribe
cada una de las 69 frases **una sola vez** en un lienzo grande (el *atlas*) y anota
en qué rectángulo quedó cada una. Ese lienzo se convierte en una textura de la
tarjeta de video.

### 3. El acomodo de palabras

`layout.js` llena la foto de renglones, como una hoja escrita. Cada renglón tiene un
tamaño de letra al azar: muchos chicos para dar detalle y pocos grandes que se leen
de lejos. Las palabras van una tras otra hasta salirse del borde, y los renglones
se enciman un poco. El azar tiene semilla, así que el acomodo siempre es el mismo.

Como el número de palabras depende del tamaño de letra, primero hace una pasada de
prueba y luego corrige la escala para acercarse a `wordCount`.

### 4. Dibujar todo de un golpe (instancing)

Todas las palabras comparten **un mismo rectángulo**. Lo que cambia entre ellas
(centro, tamaño, qué parte del atlas recortar) se manda como datos por copia. Así la
tarjeta de video dibuja las 7,000 en una sola llamada.

Por cada pixel de letra, el shader (`shaders.js`):

1. Lee la letra en el atlas; si ahí no hay tinta, no dibuja nada.
2. Lee la foto en ese mismo punto y calcula su brillo.
3. Estira el contraste con `uLevels`: el rango de brillo **de la cara** pasa a ir de
   negro a blanco. Así, si el fondo es una ventana muy clara, no le gana a la cara.
4. Apaga las letras fuera de la elipse de la cara.
5. Si está cerca del cursor, mezcla el gris con el color real de la foto y un toque
   cálido.

Detrás de las palabras hay un plano casi negro que, solo alrededor del cursor, deja
ver la foto a color con un halo. Al final, un paso de *bloom* hace que lo claro se
"derrame" un poco: de ahí sale el brillo.

### 5. La cámara

La cámara es **ortográfica**: no hay perspectiva, solo acercar y mover, como en el
reel. La foto mide 100 unidades de alto y está centrada en (0, 0); todo se mide en
esas unidades.

- **Intro:** tres fotogramas clave (palabra sola → palabra sola → retrato) con una
  curva suave. El zoom se interpola en escala logarítmica para que pasar de ~70× a
  1× se sienta parejo.
- **Lupa:** en macro la cámara se coloca de modo que el punto de la foto bajo el
  cursor siga bajo el cursor con cualquier zoom:
  `cámara = P × (1 − 1/zoom)`, donde `P` es ese punto. Por eso, al llevar el cursor a
  una orilla, ves esa orilla.

### 6. El ciclo de dibujo

En cada cuadro (`frame()` en `main.js`): avanza la intro o aplica la lupa, mueve el
foco de color al cursor, busca la palabra más cercana para la etiqueta, actualiza
los valores del shader y dibuja.

---

## Cómo se construyó (en orden)

1. **Análisis del reel:** se descompuso en palabra sola, zoom hacia afuera, retrato de
   palabras, foco de color, etiqueta de idioma y brillo.
2. **Puntos de la cara:** `tools/landmarks.py`, reusando los modelos de
   Face-recognizer.
3. **Frases y atlas:** `phrases.js` y `atlas.js`.
4. **Acomodo:** `layout.js`.
5. **Shaders y escena:** `shaders.js` y `main.js`, con instancing y *bloom*.
6. **Recorrido automático:** al principio era un video: el cursor visitaba ojo, labios y
   pelo solo.
7. **Interactivo:** se cambió a control con el cursor. Primero con espera (quieto =
   acercar), luego al revés, y al final con clic para acercar y alejar.
8. **Etiqueta en dos renglones:** idioma en español arriba y frase abajo.
9. **Limpieza:** se quitaron el panel de subida, los datos de las esquinas y la barra
   de etapas.
10. **Contraste por cara:** para fotos con fondo claro, el contraste se calcula solo con
    la cara y el fondo se apaga.

## Para qué sirve cada archivo

```
face-words/
├── index.html
├── vite.config.js
├── package.json
├── requirements.txt
├── public/
│   ├── photo.jpg
│   └── landmarks.json
├── src/
│   ├── main.js
│   ├── config.js
│   ├── phrases.js
│   ├── atlas.js
│   ├── layout.js
│   ├── shaders.js
│   ├── timeline.js
│   └── style.css
└── tools/
    └── landmarks.py
```

| Archivo | Qué hace |
|---|---|
| `index.html` | La página: el lienzo donde se dibuja y el cursor con su etiqueta. |
| `vite.config.js` | Configuración del servidor de desarrollo (permite `await` al nivel superior). |
| `package.json` | Dependencias de la página (`three`, `vite`) y los comandos `dev`, `build`, `preview`. |
| `requirements.txt` | Dependencias de Python para `tools/landmarks.py` (InsightFace, ONNX Runtime, OpenCV, NumPy). |
| `public/photo.jpg` | La foto del retrato. |
| `public/landmarks.json` | Caja de la cara y cinco puntos, normalizados de 0 a 1. Lo genera `tools/landmarks.py`. |
| `src/main.js` | Punto de entrada. Crea la escena, la cámara y el *bloom*; arma el retrato a partir de la foto; maneja el cursor, el clic y la lupa; corre el ciclo de dibujo. |
| `src/config.js` | Lo que se ajusta: foto, cantidad de palabras, semilla, zoom del macro, radio del foco. |
| `src/phrases.js` | Las 69 frases: nombre del idioma en español y la frase en su alfabeto. La primera ("Te amo") es la de la intro. |
| `src/atlas.js` | Dibuja todas las frases una vez en una textura y devuelve dónde quedó cada una. |
| `src/layout.js` | Reparte las palabras en renglones sobre la foto, con azar de semilla fija. |
| `src/shaders.js` | Programas de la tarjeta de video: posición y flotado de cada palabra, su color según la foto, el foco y el fondo. |
| `src/timeline.js` | Los fotogramas clave de la intro y cómo interpolar entre ellos. |
| `src/style.css` | Fondo negro, cursor propio con brillo y la etiqueta de dos renglones. |
| `tools/landmarks.py` | Detecta la cara con InsightFace y escribe `landmarks.json`. Sus datos viajan en modelos (`Point`, `Box`, `FacePoints`, `DetectedFace`, `FaceLandmarks`), no en diccionarios sueltos. |

## Ajustes (`src/config.js`)

| Clave | Para qué |
|---|---|
| `photo`, `landmarks` | Rutas de la foto y sus puntos. |
| `wordCount` | Cuántas palabras, aproximado (7,000 por defecto). |
| `seed` | Semilla del acomodo; otra semilla da otro acomodo. |
| `macroZoom` | Cuánto acerca el clic (3.2×). |
| `spotRadius` | Tamaño del foco de color. |

## Tecnologías

- **three.js:** WebGL, cámara ortográfica, instancing, *bloom*.
- **Vite:** servidor de desarrollo y empaquetado.
- **InsightFace + ONNX Runtime:** detección de la cara, desde el entorno de
  Face-recognizer.

El código está en inglés; los comentarios y la documentación, en español.
