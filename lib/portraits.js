// The players' faces, cut from Matthew's character art for the summary cards and the croquet round map.
// Every number here was set by opening the art: the hero images are 600 x 800, the cards 420 x 560.
// Ari's two images are a plain stand-in drawing until Matthew's art of him is in; set his numbers again when it is.
// Clara's and Luigi's are cut from the playing scenes of Matthew's art (never the framed cards: no frame, name, rank or stat bars).

/** The framed portrait on a summary card: a square of the hero image, w wide, its top-left corner at (x, y). Fractions of the image. */
export const HERO_CROP = {
  polo: { x: 0.15, y: 0, w: 0.5 }, shades: { x: 0.24, y: 0.082, w: 0.5 }, cap: { x: 0.18, y: 0.015, w: 0.5 },
  brad: { x: 0.195, y: 0.11, w: 0.5 }, jbock: { x: 0.195, y: 0.037, w: 0.5 }, haus: { x: 0.25, y: 0.082, w: 0.5 },
  ari: { x: 0.25, y: 0.03, w: 0.5 }, clara: { x: 0.45, y: 0.025, w: 0.5 }, luigi: { x: 0.275, y: 0.05, w: 0.5 },
};
/** The face on a card image for a round crop: centre (x of the width, y of the height) and radius (of the width). */
export const FACE_CROP = {
  polo: { x: 0.35, y: 0.185, r: 0.165 }, shades: { x: 0.49, y: 0.17, r: 0.15 }, cap: { x: 0.43, y: 0.13, r: 0.15 },
  brad: { x: 0.445, y: 0.215, r: 0.165 }, jbock: { x: 0.45, y: 0.17, r: 0.14 }, haus: { x: 0.49, y: 0.205, r: 0.16 },
  ari: { x: 0.5, y: 0.2, r: 0.17 }, clara: { x: 0.44, y: 0.268, r: 0.24 }, luigi: { x: 0.44, y: 0.3, r: 0.29 },
};

/** CSS for an <img> of a hero inside a square frame so the frame shows HERO_CROP[look]. */
export function heroStyle(look) {
  const c = HERO_CROP[look] || HERO_CROP.polo, k = 100 / c.w;
  return { width: `${k}%`, left: `${-c.x * k}%`, top: `${-c.y * k * 4 / 3}%` };   // the image is 3:4, so its height is 4/3 of its width
}

/** The faces a player can pull: one square each in art/players/<look>-moods.webp, two across and two down, in this order. */
export const MOODS = ['happy', 'focused', 'shocked', 'laughing'];
/** The players whose mood art is in (the others have none yet: moodStyle answers null for them). */
export const MOOD_LOOKS = ['polo', 'shades', 'cap', 'brad', 'haus', 'clara'];
/**
 * CSS for a square element so it shows a player's face in a mood ('happy' | 'focused' | 'shocked' | 'laughing'),
 * or null when that player has no mood art (or the mood is not one of the four): show their usual face instead.
 */
export function moodStyle(look, mood) {
  const i = MOODS.indexOf(mood);
  if (i < 0 || !MOOD_LOOKS.includes(look)) return null;
  return { backgroundImage: `url(art/players/${look}-moods.webp)`, backgroundSize: '200% 200%', backgroundPosition: `${(i % 2) * 100}% ${(i >> 1) * 100}%`, backgroundRepeat: 'no-repeat' };
}

/** @type {Record<string, HTMLImageElement>} */ const faces = {};
/** Load the card images once; resolves when they are in (or have failed: a face that did not load is drawn as a letter). */
export function preloadFaces(looks) {
  return Promise.all([...new Set(looks)].filter(id => FACE_CROP[id]).map(id => {
    let im = faces[id];
    if (!im) { im = faces[id] = new Image(); im.decoding = 'async'; im.src = `art/players/${id}-card.webp`; }
    return im.complete ? Promise.resolve() : new Promise(res => { im.addEventListener('load', res, { once: true }); im.addEventListener('error', res, { once: true }); });
  }));
}
/** A player's face in a circle of radius r at (x, y) on a 2D canvas, or their initial on a plain disc until the art is in. */
export function drawFace(g, look, name, x, y, r, fill = '#3f8e45') {
  const im = faces[look], c = FACE_CROP[look];
  g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.closePath(); g.fillStyle = fill; g.fill(); g.clip();
  if (im && c && im.complete && im.naturalWidth) {
    const W = im.naturalWidth, H = im.naturalHeight, rr = c.r * W;
    g.drawImage(im, c.x * W - rr, c.y * H - rr, rr * 2, rr * 2, x - r, y - r, r * 2, r * 2);
  } else {
    g.fillStyle = '#ffffff'; g.font = `800 ${Math.round(r)}px Archivo, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText((name || '?').slice(0, 1).toUpperCase(), x, y + 1);
  }
  g.restore();
}
