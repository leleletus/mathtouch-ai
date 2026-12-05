// Preprocesado de lo que el niño dibuja: separa los dígitos y deja cada uno
// con el formato de MNIST (caja de 20 px centrada por masa en 28×28).
// No depende del DOM ni del runtime de inferencia: se prueba en Node.

export interface InkGrid {
  width: number;
  height: number;
  /** Tinta por celda en [0, 1]. */
  ink: Float32Array;
}

export interface DigitCrop {
  /** 28×28 valores en [0, 1], listos para la red. */
  pixels: Float32Array;
  /** Caja del dígito en coordenadas de la rejilla. */
  box: { x: number; y: number; w: number; h: number };
}

const INK_THRESHOLD = 0.25;
const MAX_GRID_SIDE = 160;

/** Reduce la imagen del lienzo (canal alfa) a una rejilla pequeña promediando áreas. */
export function inkFromRgba(data: Uint8ClampedArray, width: number, height: number): InkGrid {
  const scale = Math.max(1, Math.ceil(Math.max(width, height) / MAX_GRID_SIDE));
  const gw = Math.ceil(width / scale);
  const gh = Math.ceil(height / scale);
  const ink = new Float32Array(gw * gh);
  const counts = new Uint16Array(gw * gh);
  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / scale);
    for (let x = 0; x < width; x++) {
      const cell = gy * gw + Math.floor(x / scale);
      ink[cell] += data[(y * width + x) * 4 + 3];
      counts[cell]++;
    }
  }
  for (let i = 0; i < ink.length; i++) ink[i] = counts[i] ? ink[i] / (counts[i] * 255) : 0;
  return { width: gw, height: gh, ink };
}

interface Component {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
  ids: number[];
}

function findComponents(grid: InkGrid): { labels: Int32Array; components: Component[] } {
  const { width, height, ink } = grid;
  const labels = new Int32Array(width * height).fill(-1);
  const components: Component[] = [];
  const stack: number[] = [];

  for (let start = 0; start < ink.length; start++) {
    if (ink[start] < INK_THRESHOLD || labels[start] !== -1) continue;
    const id = components.length;
    const comp: Component = { minX: width, maxX: 0, minY: height, maxY: 0, area: 0, ids: [id] };
    labels[start] = id;
    stack.push(start);
    while (stack.length) {
      const cell = stack.pop()!;
      const x = cell % width;
      const y = (cell - x) / width;
      comp.area++;
      if (x < comp.minX) comp.minX = x;
      if (x > comp.maxX) comp.maxX = x;
      if (y < comp.minY) comp.minY = y;
      if (y > comp.maxY) comp.maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (ink[next] >= INK_THRESHOLD && labels[next] === -1) {
            labels[next] = id;
            stack.push(next);
          }
        }
      }
    }
    components.push(comp);
  }
  return { labels, components };
}

/** Une trazos sueltos del mismo dígito (la barra del 5, el palo del 4…). */
function groupIntoDigits(components: Component[]): Component[] {
  const totalArea = components.reduce((s, c) => s + c.area, 0);
  const groups = components
    .filter((c) => c.area >= Math.max(3, totalArea * 0.012))
    .sort((a, b) => a.minX - b.minX)
    .map((c) => ({ ...c, ids: c.ids.slice() }));

  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < groups.length - 1 && !merged; i++) {
      const a = groups[i];
      const b = groups[i + 1];
      const overlap = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) + 1;
      const narrower = Math.min(a.maxX - a.minX, b.maxX - b.minX) + 1;
      if (overlap / narrower > 0.45) {
        groups.splice(i, 2, {
          minX: Math.min(a.minX, b.minX),
          maxX: Math.max(a.maxX, b.maxX),
          minY: Math.min(a.minY, b.minY),
          maxY: Math.max(a.maxY, b.maxY),
          area: a.area + b.area,
          ids: [...a.ids, ...b.ids],
        });
        merged = true;
      }
    }
  }
  return groups;
}

/** Remuestrea por promedio de áreas (sirve para reducir y para ampliar). */
function resample(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const out = new Float32Array(dw * dh);
  const fx = sw / dw;
  const fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = y * fy;
    const y1 = (y + 1) * fy;
    for (let x = 0; x < dw; x++) {
      const x0 = x * fx;
      const x1 = (x + 1) * fx;
      let sum = 0;
      let weight = 0;
      for (let sy = Math.floor(y0); sy < Math.min(sh, Math.ceil(y1)); sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        for (let sx = Math.floor(x0); sx < Math.min(sw, Math.ceil(x1)); sx++) {
          const wx = Math.min(x1, sx + 1) - Math.max(x0, sx);
          sum += src[sy * sw + sx] * wx * wy;
          weight += wx * wy;
        }
      }
      out[y * dw + x] = weight ? sum / weight : 0;
    }
  }
  return out;
}

function toMnist(crop: Float32Array, cw: number, ch: number): Float32Array {
  // El lado más largo ocupa 20 px, como en MNIST.
  const scale = 20 / Math.max(cw, ch);
  const dw = Math.max(1, Math.round(cw * scale));
  const dh = Math.max(1, Math.round(ch * scale));
  const small = resample(crop, cw, ch, dw, dh);

  let mass = 0;
  let cx = 0;
  let cy = 0;
  let peak = 0;
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      const v = small[y * dw + x];
      mass += v;
      cx += v * (x + 0.5);
      cy += v * (y + 0.5);
      if (v > peak) peak = v;
    }
  }
  const out = new Float32Array(28 * 28);
  if (!mass) return out;
  const offX = Math.round(14 - cx / mass);
  const offY = Math.round(14 - cy / mass);
  const gain = peak > 0 ? 1 / peak : 1;
  for (let y = 0; y < dh; y++) {
    const ty = y + offY;
    if (ty < 0 || ty >= 28) continue;
    for (let x = 0; x < dw; x++) {
      const tx = x + offX;
      if (tx < 0 || tx >= 28) continue;
      out[ty * 28 + tx] = Math.min(1, small[y * dw + x] * gain);
    }
  }
  return out;
}

/** Devuelve un recorte por dígito, de izquierda a derecha. */
export function segmentDigits(grid: InkGrid): DigitCrop[] {
  const { labels, components } = findComponents(grid);
  const digits = groupIntoDigits(components);
  return digits.map((d) => {
    const cw = d.maxX - d.minX + 1;
    const ch = d.maxY - d.minY + 1;
    const own = new Set(d.ids);
    const crop = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const cell = (d.minY + y) * grid.width + d.minX + x;
        // Solo la tinta de este dígito: los vecinos pueden invadir la caja.
        if (own.has(labels[cell]) || (labels[cell] === -1 && grid.ink[cell] > 0)) crop[y * cw + x] = grid.ink[cell];
      }
    }
    return { pixels: toMnist(crop, cw, ch), box: { x: d.minX, y: d.minY, w: cw, h: ch } };
  });
}
