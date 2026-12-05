import { pick, randInt, shuffle, weightedPick, type Rng } from './rng';
import type { AnswerValue, Exercise, ExerciseKind, InputMode, Level } from './types';

interface Draft {
  kind: ExerciseKind;
  title: string;
  prompt: string;
  answer: AnswerValue;
  hint: string;
  /** Errores típicos, para que las opciones incorrectas sean creíbles. */
  traps?: number[];
  layout?: 'expression' | 'text';
}

/** Respuesta máxima que cada modo de entrada puede capturar. */
export const MAX_ANSWER: Record<InputMode, number> = {
  buttons: 9999,
  draw: 999,
  voice: 999,
  camera: 10,
};

const BOX = '▢';

// ── Aritmética ───────────────────────────────────────────────────────────────

function add(rng: Rng, level: Level): Draft {
  let a: number, b: number, c = 0;
  if (level === 1) {
    a = randInt(rng, 1, 8);
    b = randInt(rng, 1, 10 - a);
  } else if (level === 2) {
    a = randInt(rng, 6, 30);
    b = randInt(rng, 4, 20);
  } else if (level === 3) {
    a = randInt(rng, 15, 75);
    b = randInt(rng, 11, 99 - a);
  } else if (level === 4) {
    a = randInt(rng, 120, 700);
    b = randInt(rng, 60, 990 - a);
  } else {
    a = randInt(rng, 150, 500);
    b = randInt(rng, 110, 300);
    c = randInt(rng, 25, 990 - a - b);
  }
  const answer = a + b + c;
  const hint =
    level === 1
      ? `Empieza en ${Math.max(a, b)} y cuenta ${Math.min(a, b)} más.`
      : level <= 3
        ? 'Suma primero las decenas y después las unidades.'
        : 'Suma por columnas: unidades, decenas y centenas.';
  return {
    kind: 'add',
    title: '¿Cuánto es?',
    prompt: c ? `${a} + ${b} + ${c}` : `${a} + ${b}`,
    answer,
    hint,
    traps: [answer + 1, answer - 1, answer + 10, answer - 10, Math.abs(a - b)],
  };
}

function sub(rng: Rng, level: Level): Draft {
  let a: number, b: number, c = 0;
  if (level === 1) {
    a = randInt(rng, 2, 10);
    b = randInt(rng, 1, a);
  } else if (level === 2) {
    a = randInt(rng, 12, 50);
    b = randInt(rng, 3, Math.min(a - 1, 25));
  } else if (level === 3) {
    a = randInt(rng, 35, 100);
    b = randInt(rng, 12, a - 5);
  } else if (level === 4) {
    a = randInt(rng, 250, 999);
    b = randInt(rng, 60, a - 20);
  } else {
    a = randInt(rng, 400, 999);
    b = randInt(rng, 110, a - 150);
    c = randInt(rng, 25, a - b - 5);
  }
  const answer = a - b - c;
  const hint =
    level === 1
      ? `Empieza en ${a} y cuenta ${b} hacia atrás.`
      : level <= 3
        ? 'Resta primero las decenas y después las unidades.'
        : 'Resta por columnas. Si no alcanza, pide prestado a la columna de al lado.';
  return {
    kind: 'sub',
    title: '¿Cuánto es?',
    prompt: c ? `${a} − ${b} − ${c}` : `${a} − ${b}`,
    answer,
    hint,
    traps: [answer + 1, answer - 1, answer + 10, answer - 10, a + b],
  };
}

function mul(rng: Rng, level: Level): Draft {
  let a: number, b: number;
  if (level <= 2) {
    a = pick(rng, [2, 5, 10]);
    b = randInt(rng, 1, 10);
  } else if (level === 3) {
    a = randInt(rng, 2, 10);
    b = randInt(rng, 2, 10);
  } else if (level === 4) {
    a = randInt(rng, 11, 40);
    b = randInt(rng, 2, 9);
  } else if (rng() < 0.5) {
    a = randInt(rng, 11, 31);
    b = randInt(rng, 11, 25);
  } else {
    a = randInt(rng, 101, 199);
    b = randInt(rng, 2, 5);
  }
  if (rng() < 0.5) [a, b] = [b, a];
  const answer = a * b;
  return {
    kind: 'mul',
    title: '¿Cuánto es?',
    prompt: `${a} × ${b}`,
    answer,
    hint:
      level <= 3
        ? `${a} × ${b} es sumar ${a}, ${b} ${b === 1 ? 'vez' : 'veces'}.`
        : 'Separa el número grande en decenas y unidades, multiplica cada parte y suma.',
    traps: [a * (b + 1), a * (b - 1), (a + 1) * b, answer + 10, answer - 10, a + b],
  };
}

function div(rng: Rng, level: Level): Draft {
  let q: number, d: number;
  if (level <= 3) {
    q = randInt(rng, 2, 10);
    d = randInt(rng, 2, 10);
  } else if (level === 4) {
    d = randInt(rng, 2, 9);
    q = randInt(rng, 11, Math.min(50, Math.floor(450 / d)));
  } else {
    d = randInt(rng, 3, 12);
    q = randInt(rng, 12, Math.min(99, Math.floor(999 / d)));
  }
  return {
    kind: 'div',
    title: '¿Cuánto es?',
    prompt: `${q * d} ÷ ${d}`,
    answer: q,
    hint: `¿Qué número multiplicado por ${d} da ${q * d}?`,
    traps: [q + 1, q - 1, q + 2, q + 10, q - 10, d],
  };
}

function mixed(rng: Rng, level: Level): Draft {
  const hintOrder = 'Primero se multiplica o divide; después se suma o resta.';
  if (level <= 4) {
    const a = randInt(rng, 2, 9);
    const b = randInt(rng, 2, 9);
    const c = randInt(rng, 2, 20);
    const form = randInt(rng, 0, 2);
    if (form === 0) {
      return { kind: 'mixed', title: '¿Cuánto es?', prompt: `${a} × ${b} + ${c}`, answer: a * b + c, hint: hintOrder, traps: [a * (b + c), a * b - c, a * b + c + 1, a * b + c - 10] };
    }
    if (form === 1) {
      return { kind: 'mixed', title: '¿Cuánto es?', prompt: `${c} + ${a} × ${b}`, answer: c + a * b, hint: hintOrder, traps: [(c + a) * b, c + a + b, c + a * b + 1, c + a * b - 1] };
    }
    const product = a * b;
    const minus = randInt(rng, 1, product - 1);
    return { kind: 'mixed', title: '¿Cuánto es?', prompt: `${a} × ${b} − ${minus}`, answer: product - minus, hint: hintOrder, traps: [a * Math.abs(b - minus), product + minus, product - minus + 1, product - minus - 1] };
  }
  const form = randInt(rng, 0, 2);
  if (form === 0) {
    const a = randInt(rng, 3, 15);
    const b = randInt(rng, 3, 15);
    const c = randInt(rng, 2, 9);
    return { kind: 'mixed', title: '¿Cuánto es?', prompt: `(${a} + ${b}) × ${c}`, answer: (a + b) * c, hint: 'Primero resuelve lo que está entre paréntesis.', traps: [a + b * c, (a + b) * (c + 1), (a + b) * c + 10, (a + b) * c - c] };
  }
  if (form === 1) {
    const a = randInt(rng, 6, 12);
    const b = randInt(rng, 5, 9);
    const c = randInt(rng, 2, 5);
    const d = randInt(rng, 2, 5);
    return { kind: 'mixed', title: '¿Cuánto es?', prompt: `${a} × ${b} − ${c} × ${d}`, answer: a * b - c * d, hint: 'Resuelve primero las dos multiplicaciones y después resta.', traps: [(a * b - c) * d, a * b - c - d, a * b - c * d + 10, a * b - c * d - 1] };
  }
  const c = randInt(rng, 3, 9);
  const q = randInt(rng, 4, 20);
  const b = randInt(rng, 5, 40);
  return { kind: 'mixed', title: '¿Cuánto es?', prompt: `(${q * c + b} − ${b}) ÷ ${c}`, answer: q, hint: 'Primero resuelve lo que está entre paréntesis.', traps: [q + 1, q - 1, q + c, q * 2] };
}

// ── Secuencias ───────────────────────────────────────────────────────────────

function sequence(rng: Rng, level: Level): Draft {
  let seq: number[];
  let hint = 'Mira cuánto cambia de un número al siguiente.';
  if (level === 1) {
    const step = randInt(rng, 1, 2);
    const start = randInt(rng, 1, 6);
    seq = Array.from({ length: 5 }, (_, i) => start + i * step);
  } else if (level === 2) {
    const step = randInt(rng, 2, 5);
    const start = randInt(rng, 1, 15);
    seq = Array.from({ length: 5 }, (_, i) => start + i * step);
  } else if (level === 3) {
    const form = randInt(rng, 0, 2);
    if (form === 0) {
      const step = randInt(rng, 3, 9);
      const start = randInt(rng, 60, 99);
      seq = Array.from({ length: 5 }, (_, i) => start - i * step);
      hint = 'Los números bajan. ¿Cuánto se resta cada vez?';
    } else if (form === 1) {
      const start = randInt(rng, 1, 6);
      seq = Array.from({ length: 5 }, (_, i) => start * 2 ** i);
      hint = 'Cada número es el doble del anterior.';
    } else {
      const step = randInt(rng, 6, 12);
      const start = randInt(rng, 5, 30);
      seq = Array.from({ length: 5 }, (_, i) => start + i * step);
    }
  } else if (level === 4) {
    const start = randInt(rng, 1, 12);
    const base = randInt(rng, 1, 3);
    seq = [start];
    for (let i = 1; i < 6; i++) seq.push(seq[i - 1] + base * i);
    hint = 'La diferencia entre los números crece cada vez.';
  } else {
    const form = randInt(rng, 0, 2);
    if (form === 0) {
      seq = [randInt(rng, 1, 5), randInt(rng, 2, 6)];
      while (seq.length < 7) seq.push(seq[seq.length - 1] + seq[seq.length - 2]);
      hint = 'Cada número es la suma de los dos anteriores.';
    } else if (form === 1) {
      const start = randInt(rng, 1, 4);
      seq = Array.from({ length: 5 }, (_, i) => start * 3 ** i);
      hint = 'Cada número es el triple del anterior.';
    } else {
      const start = randInt(rng, 1, 6);
      seq = Array.from({ length: 6 }, (_, i) => (start + i) ** 2);
      hint = 'Son números multiplicados por sí mismos: 1×1, 2×2, 3×3…';
    }
  }
  const answer = seq[seq.length - 1];
  const shown = seq.slice(0, -1);
  const lastStep = answer - shown[shown.length - 1];
  return {
    kind: 'sequence',
    title: '¿Qué número sigue?',
    prompt: `${shown.join(', ')}, ${BOX}`,
    answer,
    hint,
    traps: [answer + 1, answer - 1, shown[shown.length - 1] + Math.abs(lastStep) + 2, answer + Math.abs(lastStep), answer - 2],
  };
}

// ── Problemas con contexto ───────────────────────────────────────────────────

interface Item { one: string; many: string; fem: boolean }

const ITEMS: Item[] = [
  { one: 'manzana', many: 'manzanas', fem: true },
  { one: 'naranja', many: 'naranjas', fem: true },
  { one: 'empanada', many: 'empanadas', fem: true },
  { one: 'pelota', many: 'pelotas', fem: true },
  { one: 'canica', many: 'canicas', fem: true },
  { one: 'figurita', many: 'figuritas', fem: true },
  { one: 'cuaderno', many: 'cuadernos', fem: false },
  { one: 'lápiz', many: 'lápices', fem: false },
  { one: 'pan', many: 'panes', fem: false },
  { one: 'plátano', many: 'plátanos', fem: false },
];
const PLACES = ['en el mercado', 'en la feria', 'en la bodega', 'en la tienda', 'en el quiosco', 'en la librería'];
const NAMES = ['Ana', 'Luis', 'María', 'José', 'Lucía', 'Mateo', 'Killa', 'Inti', 'Camila', 'Diego'];

function problem(rng: Rng, level: Level): Draft {
  const item = pick(rng, ITEMS);
  const name = pick(rng, NAMES);
  const place = pick(rng, PLACES);
  const how = item.fem ? 'Cuántas' : 'Cuántos';
  const each = item.fem ? 'cada una' : 'cada uno';
  const base = { kind: 'problem' as const, title: 'Problema', layout: 'text' as const };

  if (level <= 2) {
    const top = level === 1 ? 10 : 30;
    if (rng() < 0.5) {
      const a = randInt(rng, 2, top - 2);
      const b = randInt(rng, 2, top - a);
      return { ...base, prompt: `${name} tiene ${a} ${item.many}. Le regalan ${b} más. ¿${how} ${item.many} tiene ahora?`, answer: a + b, hint: 'Junta las dos cantidades: es una suma.', traps: [a + b + 1, a + b - 1, Math.abs(a - b), a + b + 10] };
    }
    const a = randInt(rng, 4, top);
    const b = randInt(rng, 2, a - 1);
    return { ...base, prompt: `${name} tiene ${a} ${item.many}. Regala ${b}. ¿${how} le quedan?`, answer: a - b, hint: 'Le quedan menos: es una resta.', traps: [a - b + 1, a - b - 1, a + b, a - b + 10] };
  }
  if (level === 3) {
    if (rng() < 0.5) {
      const qty = randInt(rng, 3, 9);
      const price = randInt(rng, 2, 9);
      return { ...base, prompt: `${cap(place)}, cada ${item.one} cuesta ${price} soles. ¿Cuánto cuestan ${qty} ${item.many}?`, answer: qty * price, hint: 'Multiplica el precio por la cantidad.', traps: [qty + price, qty * (price + 1), qty * price - price, qty * price + 10] };
    }
    const price = randInt(rng, 12, 45);
    const paid = pick(rng, [50, 100]);
    return { ...base, prompt: `${name} compra ${place} por ${price} soles y paga con ${paid} soles. ¿Cuánto le dan de vuelto?`, answer: paid - price, hint: 'Resta lo que costó a lo que pagó.', traps: [paid - price + 10, paid - price - 10, paid - price + 1, paid + price] };
  }
  if (level === 4) {
    if (rng() < 0.5) {
      const q1 = randInt(rng, 2, 8);
      const q2 = randInt(rng, 2, 6);
      const price = randInt(rng, 3, 12);
      return { ...base, prompt: `${name} compra ${q1} ${item.many} por la mañana y ${q2} por la tarde. Si ${each} cuesta ${price} soles, ¿cuánto gastó en total?`, answer: (q1 + q2) * price, hint: 'Primero suma las cantidades y después multiplica por el precio.', traps: [q1 * price + q2, (q1 + q2) + price, (q1 + q2) * price + price, (q1 + q2) * price - 10] };
    }
    const people = randInt(rng, 3, 9);
    const share = randInt(rng, 4, 25);
    return { ...base, prompt: `Se reparten ${people * share} ${item.many} entre ${people} amigos en partes iguales. ¿${how} recibe cada amigo?`, answer: share, hint: 'Repartir en partes iguales es dividir.', traps: [share + 1, share - 1, share + people, share * 2] };
  }
  if (rng() < 0.5) {
    const qty = randInt(rng, 3, 9);
    const price = randInt(rng, 8, 30);
    const off = randInt(rng, 5, 20);
    return { ...base, prompt: `${name} compra ${qty} ${item.many} a ${price} soles ${each}. Le descuentan ${off} soles. ¿Cuánto paga?`, answer: qty * price - off, hint: 'Calcula el total y después resta el descuento.', traps: [qty * price + off, qty * (price - off), qty * price, qty * price - off - 10].map(Math.abs) };
  }
  const qty = randInt(rng, 2, 5);
  const price = randInt(rng, 15, 45);
  const money = Math.ceil((qty * price + randInt(rng, 10, 90)) / 10) * 10;
  return { ...base, prompt: `${name} tiene ${money} soles. Compra ${qty} ${item.many} a ${price} soles ${each}. ¿Cuánto dinero le queda?`, answer: money - qty * price, hint: 'Calcula cuánto gastó y réstalo de lo que tenía.', traps: [money - price, money - qty * price + 10, money - qty * price - 10, qty * price] };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── Comparación ──────────────────────────────────────────────────────────────

function compare(rng: Rng, level: Level): Draft {
  const sign = (x: number, y: number): AnswerValue => (x < y ? '<' : x > y ? '>' : '=');
  const base = { kind: 'compare' as const, title: '¿Qué signo va?', hint: 'La boca abierta del signo mira al número más grande.' };
  if (level <= 2) {
    const top = level === 1 ? 20 : 100;
    const a = randInt(rng, 1, top);
    const b = rng() < 0.2 ? a : randInt(rng, 1, top);
    return { ...base, prompt: `${a} ${BOX} ${b}`, answer: sign(a, b) };
  }
  const a = randInt(rng, 3, level === 3 ? 12 : 30);
  const b = randInt(rng, 3, level === 3 ? 12 : 30);
  const left = a + b;
  const right = rng() < 0.25 ? left : left + randInt(rng, -4, 4);
  return { ...base, prompt: `${a} + ${b} ${BOX} ${right}`, answer: sign(left, right), hint: 'Resuelve primero la suma y después compara.' };
}

// ── Modo manos: la respuesta siempre cabe en 10 dedos ────────────────────────

function fingers(rng: Rng, level: Level): Draft {
  const title = '¿Cuánto es?';
  const traps = (n: number) => [n + 1, n - 1, n + 2, n - 2];
  if (level === 1) {
    if (rng() < 0.6) {
      const a = randInt(rng, 0, 4);
      const b = randInt(rng, 1, 5 - a);
      return { kind: 'add', title, prompt: `${a} + ${b}`, answer: a + b, hint: 'Levanta un dedo por cada uno y cuéntalos todos.', traps: traps(a + b) };
    }
    const a = randInt(rng, 2, 5);
    const b = randInt(rng, 1, a);
    return { kind: 'sub', title, prompt: `${a} − ${b}`, answer: a - b, hint: `Levanta ${a} dedos y baja ${b}.`, traps: traps(a - b) };
  }
  if (level === 2) {
    if (rng() < 0.5) {
      const a = randInt(rng, 1, 8);
      const b = randInt(rng, 1, 10 - a);
      return { kind: 'add', title, prompt: `${a} + ${b}`, answer: a + b, hint: `Empieza en ${Math.max(a, b)} y cuenta ${Math.min(a, b)} más.`, traps: traps(a + b) };
    }
    const a = randInt(rng, 4, 10);
    const b = randInt(rng, 1, a);
    return { kind: 'sub', title, prompt: `${a} − ${b}`, answer: a - b, hint: `Empieza en ${a} y cuenta ${b} hacia atrás.`, traps: traps(a - b) };
  }
  if (level === 3) {
    const form = randInt(rng, 0, 2);
    if (form === 0) {
      const x = randInt(rng, 2, 10);
      const a = randInt(rng, 3, 12);
      return { kind: 'add', title: '¿Qué número falta?', prompt: `${a} + ${BOX} = ${a + x}`, answer: x, hint: `¿Cuánto le falta a ${a} para llegar a ${a + x}?`, traps: traps(x) };
    }
    if (form === 1) {
      const a = randInt(rng, 11, 20);
      const r = randInt(rng, Math.max(1, a - 12), 10);
      return { kind: 'sub', title, prompt: `${a} − ${a - r}`, answer: r, hint: 'Resta primero las decenas y después las unidades.', traps: traps(r) };
    }
    const d = pick(rng, [2, 5, 10]);
    const q = randInt(rng, 1, 10);
    return { kind: 'div', title, prompt: `${q * d} ÷ ${d}`, answer: q, hint: `¿Qué número multiplicado por ${d} da ${q * d}?`, traps: traps(q) };
  }
  if (level === 4) {
    const form = randInt(rng, 0, 2);
    if (form === 0) {
      const d = randInt(rng, 3, 9);
      const q = randInt(rng, 2, 10);
      return { kind: 'div', title, prompt: `${q * d} ÷ ${d}`, answer: q, hint: `¿Qué número multiplicado por ${d} da ${q * d}?`, traps: traps(q) };
    }
    if (form === 1) {
      const a = randInt(rng, 3, 9);
      const x = randInt(rng, 2, 10);
      return { kind: 'mul', title: '¿Qué número falta?', prompt: `${a} × ${BOX} = ${a * x}`, answer: x, hint: `Repasa la tabla del ${a}.`, traps: traps(x) };
    }
    const r = randInt(rng, 0, 10);
    const a = randInt(rng, 8, 25);
    const b = randInt(rng, 5, 20);
    return { kind: 'mixed', title, prompt: `${a} + ${b} − ${a + b - r}`, answer: r, hint: 'Resuelve de izquierda a derecha.', traps: traps(r) };
  }
  const form = randInt(rng, 0, 2);
  if (form === 0) {
    const a = randInt(rng, 2, 9);
    const b = randInt(rng, 2, 9);
    const r = randInt(rng, 0, 10);
    return { kind: 'mixed', title, prompt: `${a} × ${b} − ${a * b - r}`, answer: r, hint: 'Primero la multiplicación, después la resta.', traps: traps(r) };
  }
  if (form === 1) {
    const d = randInt(rng, 3, 9);
    const q = randInt(rng, 1, 7);
    const plus = randInt(rng, 0, 10 - q);
    return { kind: 'mixed', title, prompt: `${q * d} ÷ ${d} + ${plus}`, answer: q + plus, hint: 'Primero la división, después la suma.', traps: traps(q + plus) };
  }
  const c = randInt(rng, 2, 6);
  const q = randInt(rng, 2, 10);
  const b = randInt(rng, 4, 20);
  return { kind: 'mixed', title, prompt: `(${q * c + b} − ${b}) ÷ ${c}`, answer: q, hint: 'Primero resuelve lo que está entre paréntesis.', traps: traps(q) };
}

// ── Mezcla de tipos por nivel ────────────────────────────────────────────────

type Maker = (rng: Rng, level: Level) => Draft;

const MAKERS: Record<ExerciseKind, Maker> = { add, sub, mul, div, mixed, sequence, problem, compare };

const MIX: Record<Level, readonly (readonly [ExerciseKind, number])[]> = {
  1: [['add', 4], ['sub', 3], ['sequence', 1.5], ['compare', 1.5], ['problem', 1]],
  2: [['add', 3], ['sub', 3], ['mul', 2], ['sequence', 1.5], ['compare', 1], ['problem', 1.5]],
  3: [['add', 2], ['sub', 2], ['mul', 3], ['div', 2], ['sequence', 1.5], ['problem', 2], ['compare', 1]],
  4: [['add', 1.5], ['sub', 1.5], ['mul', 2.5], ['div', 2], ['mixed', 2], ['sequence', 1.5], ['problem', 2]],
  5: [['add', 1], ['sub', 1], ['mul', 2], ['div', 2], ['mixed', 3], ['sequence', 1.5], ['problem', 2.5]],
};

function buildOptions(rng: Rng, draft: Draft): AnswerValue[] {
  if (typeof draft.answer !== 'number') return ['<', '=', '>'];
  const answer = draft.answer;
  const seen = new Set<number>([answer]);
  const wrong: number[] = [];
  const consider = (n: number) => {
    if (Number.isInteger(n) && n >= 0 && !seen.has(n)) {
      seen.add(n);
      wrong.push(n);
    }
  };
  for (const t of shuffle(rng, draft.traps ?? [])) {
    if (wrong.length >= 3) break;
    consider(t);
  }
  const spread = Math.max(3, Math.round(answer * 0.15));
  for (let i = 0; wrong.length < 3 && i < 60; i++) consider(answer + randInt(rng, -spread, spread));
  for (let n = answer + 1; wrong.length < 3; n++) consider(n);
  return shuffle(rng, [answer, ...wrong.slice(0, 3)]);
}

let counter = 0;

export interface GenerateOptions {
  level: Level;
  mode: InputMode;
  rng?: Rng;
  /** Enunciados recientes que no se deben repetir. */
  avoid?: readonly string[];
  kind?: ExerciseKind;
}

export function generateExercise({ level, mode, rng = Math.random, avoid = [], kind }: GenerateOptions): Exercise {
  const limit = MAX_ANSWER[mode];
  let draft: Draft | undefined;
  for (let attempt = 0; attempt < 40; attempt++) {
    let candidate: Draft;
    if (mode === 'camera') {
      candidate = fingers(rng, level);
    } else {
      let chosen = kind ?? weightedPick(rng, MIX[level]);
      // Los signos < = > solo se pueden responder tocando.
      if (chosen === 'compare' && mode !== 'buttons') chosen = 'add';
      candidate = MAKERS[chosen](rng, level);
    }
    const fits = typeof candidate.answer !== 'number' || (candidate.answer >= 0 && candidate.answer <= limit);
    if (!fits) continue;
    draft = candidate;
    if (!avoid.includes(candidate.prompt)) break;
  }
  if (!draft) draft = mode === 'camera' ? fingers(rng, 1) : add(rng, 1);

  counter += 1;
  return {
    id: `${Date.now().toString(36)}-${counter}`,
    kind: draft.kind,
    level,
    title: draft.title,
    prompt: draft.prompt,
    layout: draft.layout ?? 'expression',
    answer: draft.answer,
    options: buildOptions(rng, draft),
    hint: draft.hint,
  };
}

export function isCorrect(exercise: Exercise, given: AnswerValue | null): boolean {
  return given !== null && String(given) === String(exercise.answer);
}
