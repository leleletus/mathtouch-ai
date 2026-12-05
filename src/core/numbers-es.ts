// Convierte lo que devuelve el reconocedor de voz ("veintitrés", "ciento dos",
// "23", "son cuarenta y cinco") en un número entero.

const UNITS: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17,
  dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
  veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28,
  veintinueve: 29,
};
const TENS: Record<string, number> = {
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
};
const HUNDREDS: Record<string, number> = {
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600,
  seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800,
  novecientos: 900, novecientas: 900,
};

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();

export function parseSpanishNumber(text: string): number | null {
  const clean = normalize(text);
  if (!clean) return null;

  // El reconocedor suele devolver cifras directamente.
  const digits = clean.match(/\d+/g);
  if (digits) {
    const n = Number(digits[digits.length - 1]);
    return Number.isFinite(n) && n <= 9999 ? n : null;
  }

  let total = 0;
  let thousands = 0;
  let found = false;
  let stage = 3; // 3 = centenas permitidas, 2 = decenas, 1 = unidades, 0 = nada más
  for (const word of clean.split(/\s+/)) {
    if (word === 'y') continue;
    if (word === 'mil' && !thousands) {
      thousands = (found ? total : 1) * 1000;
      total = 0;
      stage = 3;
      found = true;
    } else if (word in HUNDREDS && stage >= 3) {
      total += HUNDREDS[word];
      stage = 2;
      found = true;
    } else if (word in TENS && stage >= 2) {
      total += TENS[word];
      stage = 1;
      found = true;
    } else if (word in UNITS && stage >= 1) {
      const value = UNITS[word];
      if (value >= 10 && stage < 2) break;
      total += value;
      stage = 0;
      found = true;
    } else if (found) {
      break; // el número terminó; lo que sigue es otra cosa
    }
  }
  return found ? thousands + total : null;
}

/** Prueba todas las alternativas del reconocedor y devuelve el primer número válido. */
export function firstNumber(alternatives: readonly string[], max: number): number | null {
  for (const text of alternatives) {
    const n = parseSpanishNumber(text);
    if (n !== null && n <= max) return n;
  }
  return null;
}
