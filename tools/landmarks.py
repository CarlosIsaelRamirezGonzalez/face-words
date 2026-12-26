"""Saca los puntos de la cara de una foto y los guarda para la animación.

Usa el mismo detector que Face-recognizer (InsightFace `buffalo_l`, solo la parte
de detección) y escribe un JSON con la caja de la cara y sus cinco puntos: los dos
ojos, la nariz y las dos comisuras de la boca.

Uso (con el entorno de Face-recognizer, que ya tiene InsightFace):
    ../Face-recognizer/.venv/bin/python tools/landmarks.py public/photo.jpg

El formato del archivo de salida está descrito en `FaceLandmarks`.
"""

import argparse
import json
import sys
from dataclasses import dataclass
from pathlib import Path

import cv2
from insightface.app import FaceAnalysis

# Los modelos ya están descargados dentro de Face-recognizer; no se duplican.
PROJECT = Path(__file__).resolve().parent.parent
DEFAULT_MODELS = PROJECT.parent / "Face-recognizer" / "modelos"
DEFAULT_OUTPUT = PROJECT / "public" / "landmarks.json"


@dataclass(frozen=True)
class Point:
    """Un punto de la foto.

    Attributes:
        x: posición horizontal. En pixeles o normalizada de 0 a 1, según quién lo use.
        y: posición vertical, con el origen arriba.
    """

    x: float
    y: float


@dataclass(frozen=True)
class Box:
    """Rectángulo que encierra la cara.

    Attributes:
        x1: borde izquierdo.
        y1: borde superior.
        x2: borde derecho.
        y2: borde inferior.
    """

    x1: float
    y1: float
    x2: float
    y2: float

    @property
    def area(self) -> float:
        """Área del rectángulo, en las mismas unidades al cuadrado."""
        return (self.x2 - self.x1) * (self.y2 - self.y1)


@dataclass(frozen=True)
class ImageSize:
    """Tamaño de la foto.

    Attributes:
        width: ancho en pixeles.
        height: alto en pixeles.
    """

    width: int
    height: int


@dataclass(frozen=True)
class FacePoints:
    """Los cinco puntos de la cara, nombrados por el lado de la imagen.

    Attributes:
        eye_left: ojo que queda a la izquierda en la foto.
        eye_right: ojo que queda a la derecha en la foto.
        nose: punta de la nariz.
        mouth_left: comisura que queda a la izquierda en la foto.
        mouth_right: comisura que queda a la derecha en la foto.
    """

    eye_left: Point
    eye_right: Point
    nose: Point
    mouth_left: Point
    mouth_right: Point


@dataclass(frozen=True)
class DetectedFace:
    """Una cara tal como la da el detector, en pixeles.

    Attributes:
        image: tamaño de la foto donde se encontró.
        box: caja de la cara, en pixeles.
        points: los cinco puntos, en pixeles.
        score: seguridad del detector, de 0 a 1.
    """

    image: ImageSize
    box: Box
    points: FacePoints
    score: float


@dataclass(frozen=True)
class FaceLandmarks:
    """Lo que la animación necesita saber de la cara, normalizado de 0 a 1.

    Todas las coordenadas van de 0 a 1 respecto al ancho y alto de la foto, con el
    origen arriba a la izquierda, para que la animación no dependa del tamaño real.

    Attributes:
        image: tamaño original de la foto.
        box: caja de la cara, normalizada.
        points: los cinco puntos, normalizados.
        score: seguridad del detector, de 0 a 1.
    """

    image: ImageSize
    box: Box
    points: FacePoints
    score: float

    @classmethod
    def from_detection(cls, face: DetectedFace) -> "FaceLandmarks":
        """Normaliza una cara detectada en pixeles.

        Args:
            face: la cara con coordenadas en pixeles.

        Returns:
            La misma cara con coordenadas de 0 a 1, redondeadas a 4 decimales.
        """
        w, h = face.image.width, face.image.height

        def norm(p: Point) -> Point:
            return Point(round(p.x / w, 4), round(p.y / h, 4))

        b = face.box
        return cls(
            image=face.image,
            box=Box(round(b.x1 / w, 4), round(b.y1 / h, 4), round(b.x2 / w, 4), round(b.y2 / h, 4)),
            points=FacePoints(
                eye_left=norm(face.points.eye_left),
                eye_right=norm(face.points.eye_right),
                nose=norm(face.points.nose),
                mouth_left=norm(face.points.mouth_left),
                mouth_right=norm(face.points.mouth_right),
            ),
            score=round(face.score, 3),
        )

    def to_json(self, indent: int | None = None) -> str:
        """Convierte al JSON que lee la página.

        Formato: `image` como `{"width", "height"}`, `box` como `[x1, y1, x2, y2]`,
        cada punto de `points` como `[x, y]` y `score` como número.

        Args:
            indent: espacios de sangría; `None` lo deja en una sola línea.

        Returns:
            El texto JSON.
        """
        p = self.points
        pairs = {
            "eye_left": p.eye_left,
            "eye_right": p.eye_right,
            "nose": p.nose,
            "mouth_left": p.mouth_left,
            "mouth_right": p.mouth_right,
        }
        return json.dumps(
            {
                "image": {"width": self.image.width, "height": self.image.height},
                "box": [self.box.x1, self.box.y1, self.box.x2, self.box.y2],
                "points": {name: [pt.x, pt.y] for name, pt in pairs.items()},
                "score": self.score,
            },
            indent=indent,
        )


def detect_main_face(photo: Path, models_dir: Path) -> DetectedFace:
    """Encuentra la cara principal de una foto.

    Carga solo el detector de InsightFace y se queda con la cara más grande, porque
    en un retrato la protagonista es la que ocupa más espacio.

    Args:
        photo: ruta de la foto.
        models_dir: carpeta que contiene `models/buffalo_l`.

    Returns:
        La cara más grande, en pixeles.

    Raises:
        SystemExit: si la foto no se puede leer o no tiene ninguna cara.
    """
    image = cv2.imread(str(photo))
    if image is None:
        sys.exit(f"No se pudo leer la foto: {photo}")

    app = FaceAnalysis(
        name="buffalo_l",
        root=str(models_dir),
        allowed_modules=["detection"],
        providers=["CPUExecutionProvider"],
    )
    app.prepare(ctx_id=-1, det_size=(640, 640))

    faces = app.get(image)
    if not faces:
        sys.exit(f"No se encontró ninguna cara en {photo}")

    boxes = [Box(*(float(v) for v in f.bbox)) for f in faces]
    best = max(range(len(faces)), key=lambda i: boxes[i].area)
    face = faces[best]

    # InsightFace da los puntos en este orden: dos ojos, nariz, dos comisuras.
    # Se ordenan de izquierda a derecha para nombrarlos por el lado de la imagen.
    kps = [Point(float(x), float(y)) for x, y in face.kps]
    eyes = sorted(kps[0:2], key=lambda p: p.x)
    mouth = sorted(kps[3:5], key=lambda p: p.x)

    height, width = image.shape[:2]
    return DetectedFace(
        image=ImageSize(width, height),
        box=boxes[best],
        points=FacePoints(eyes[0], eyes[1], kps[2], mouth[0], mouth[1]),
        score=float(face.det_score),
    )


def main() -> None:
    """Lee los argumentos de la consola, detecta la cara y guarda el JSON."""
    parser = argparse.ArgumentParser(description="Puntos de la cara para face-words")
    parser.add_argument("photo", type=Path, help="foto del retrato")
    parser.add_argument("--models", type=Path, default=DEFAULT_MODELS,
                        help="carpeta con models/buffalo_l")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT,
                        help="dónde guardar el JSON; con '-' lo imprime en la consola")
    args = parser.parse_args()

    landmarks = FaceLandmarks.from_detection(detect_main_face(args.photo, args.models))

    if str(args.out) == "-":
        print(landmarks.to_json())
        return
    args.out.write_text(landmarks.to_json(indent=2) + "\n", encoding="utf-8")
    print(f"Puntos guardados en {args.out} (seguridad {landmarks.score})")


if __name__ == "__main__":
    main()
