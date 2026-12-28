/** Paper grain: shading made of scattered dots instead of smooth gradients. */

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/** Dots of one colour; density(x, y) from 0 to 1 is the chance of a dot. */
export function stipple(w, h, [r, g, b], density, rand = Math.random) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const image = ctx.createImageData(c.width, c.height);
  const { data } = image;
  for (let y = 0, p = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++, p += 4) {
      if (rand() >= density(x, y)) continue;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return c;
}
