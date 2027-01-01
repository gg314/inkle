import * as THREE from "three";

/** Modeled on letters cut in stone. It is only fetched for the loom. */
const FONT = "Marcellus, Georgia, serif";
const fetchFont = () =>
  new FontFace("Marcellus", "url(/fonts/Marcellus.woff2)").load();
/** Sharpness, in pixels to the centimeter. */
const PX = 130;

/**
 * Words cut into wood: darker at the bottom of each stroke, in shadow under its
 * upper edge, and catching the light on the lower one. `tall` is the height of
 * the tall letters in centimeters.
 */
export function carved(text: string, tall: number, ready: () => void) {
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    roughness: 0.8,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.receiveShadow = true;

  const draw = () => {
    g.font = `100px ${FONT}`;
    const size = (100 * tall * PX) / g.measureText("h").actualBoundingBoxAscent;
    g.font = `${size}px ${FONT}`;
    g.letterSpacing = `${0.05 * tall * PX}px`;
    const pad = 0.3 * PX;
    canvas.width = Math.ceil(g.measureText(text).width + 2 * pad);
    canvas.height = Math.ceil(1.5 * tall * PX + 2 * pad);
    // Setting the size forgets everything else
    g.font = `${size}px ${FONT}`;
    g.letterSpacing = `${0.05 * tall * PX}px`;
    const y = pad + 1.1 * tall * PX;
    const deep = 0.035 * tall * PX;
    g.fillStyle = "rgb(255 240 215 / 0.6)";
    g.fillText(text, pad, y + deep);
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "#000";
    g.fillText(text, pad, y);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "rgb(112 74 42 / 0.42)";
    g.fillText(text, pad, y);
    // The shadow inside: everything but the letters, moved down onto them
    const shade = document.createElement("canvas");
    shade.width = canvas.width;
    shade.height = canvas.height;
    const s = shade.getContext("2d") as CanvasRenderingContext2D;
    s.font = g.font;
    s.letterSpacing = g.letterSpacing;
    s.fillStyle = "#2a1608";
    s.fillRect(0, 0, shade.width, shade.height);
    s.globalCompositeOperation = "destination-out";
    s.filter = `blur(${deep * 0.6}px)`;
    s.fillText(text, pad, y + 1.6 * deep);
    s.filter = "none";
    s.globalCompositeOperation = "destination-in";
    s.fillText(text, pad, y);
    g.globalAlpha = 0.5;
    g.drawImage(shade, 0, 0);
    g.globalAlpha = 1;
    mesh.scale.set(canvas.width / PX, canvas.height / PX, 1);
    // A new size needs a new texture on the graphics card
    texture.dispose();
    texture.needsUpdate = true;
  };

  let gone = false;
  // Left out until the font is there, or drawn in another if it never comes
  mesh.visible = false;
  fetchFont()
    .then((font) => document.fonts.add(font))
    .catch(() => {})
    .then(() => {
      if (gone) return;
      draw();
      mesh.visible = true;
      ready();
    });
  const dispose = () => {
    gone = true;
    texture.dispose();
    material.dispose();
    mesh.geometry.dispose();
  };
  return { mesh, dispose };
}
