// Prueba de extremo a extremo en un Chromium real (Playwright):
//   - la app compilada arranca y no pide nada a internet;
//   - una ronda completa con botones;
//   - el modo dibujo lee un número con la CNN (ONNX Runtime en el navegador);
//   - el modo manos cuenta dedos en fotos y con una cámara simulada.
//
// Uso:  npm run build && npm run e2e [-- --shots carpeta]
// Las fotos de manos se indican con HANDS_DIR (ver README); sin ellas, esa parte se omite.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const shotsArg = process.argv.indexOf('--shots');
const shots = shotsArg > 0 ? resolve(process.argv[shotsArg + 1]) : null;
const handsDir = process.env.HANDS_DIR ? resolve(process.env.HANDS_DIR) : null;
if (shots) mkdirSync(shots, { recursive: true });

const PREVIEW = 'http://localhost:4173';
const DEV = 'http://localhost:5199';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? '  ok ' : ' FALLA'}  ${name}${detail ? `  (${detail})` : ''}`);
};

function serve(args) {
  const child = spawn('npx', ['vite', ...args], { cwd: root, stdio: 'ignore' });
  return child;
}

async function waitFor(url) {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`El servidor ${url} no arrancó`);
}

/** Resuelve el ejercicio mostrado cuando es una operación o una comparación. */
function solve(prompt) {
  const js = (text) => text.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  const value = (text) => (/^[\d\s+\-*/()]+$/.test(js(text)) ? Function(`return (${js(text)})`)() : null);
  if (prompt.includes('▢')) {
    const [left, right] = prompt.split('▢').map(value);
    if (left === null || right === null) return null;
    return left < right ? '<' : left > right ? '>' : '=';
  }
  const result = value(prompt);
  return result === null ? null : String(result);
}

async function newPage(browser, { external }) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    permissions: ['camera', 'microphone'],
  });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Esperado: el navegador bloquea la telemetría que MediaPipe intenta enviar a Google.
    if (/Content Security Policy/.test(m.text()) && /odml\.pa\.googleapis\.com/.test(m.text())) {
      external.blocked.push(m.text());
      return;
    }
    external.errors.push(m.text());
  });
  page.on('pageerror', (e) => external.errors.push(String(e)));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('http://localhost') || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    external.requests.push(url);
    return route.abort();
  });
  return page;
}

const shot = async (page, name) => {
  if (!shots) return;
  await page.waitForTimeout(350); // deja terminar las animaciones de entrada
  await page.screenshot({ path: resolve(shots, `${name}.png`) });
};

/** Espera al siguiente ejercicio o al final de la ronda, cerrando las celebraciones. */
async function settle(page) {
  for (let i = 0; i < 100; i++) {
    if (await page.locator('.overlay.celebrate').count()) {
      await shotOnce(page, '05b-sube-de-nivel');
      await page.locator('.overlay.celebrate .btn').click();
    }
    if (await page.locator('.celebrate-screen').count()) return 'end';
    if ((await page.locator('.sheet').count()) === 0 && (await page.locator('.option:not([disabled])').count())) return 'next';
    await page.waitForTimeout(100);
  }
  throw new Error('La ronda no avanzó');
}

/** Pasa las pantallas de racha, meta e insignias hasta los botones finales. */
async function celebrations(page, prefix) {
  const seen = [];
  await page.waitForTimeout(900);
  await shot(page, `${prefix}-resumen`);
  while (await page.getByRole('button', { name: 'Continuar' }).count()) {
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.waitForTimeout(700);
    const title = (await page.locator('.celebrate-screen h1').innerText()).trim();
    seen.push(title);
    await shot(page, `${prefix}-celebra-${seen.length}`);
  }
  await page.getByRole('button', { name: 'Jugar otra vez' }).waitFor({ timeout: 8000 });
  return seen;
}

const taken = new Set();
async function shotOnce(page, name) {
  if (taken.has(name)) return;
  taken.add(name);
  await shot(page, name);
}

async function createProfile(page, name) {
  await page.goto(PREVIEW);
  await page.getByLabel('Tu nombre').fill(name);
  await shot(page, '01-bienvenida');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: '¡Jugar!' }).waitFor();
}

async function buttonsRound(page) {
  await shot(page, '02-inicio');
  await page.getByRole('button', { name: '¡Jugar!' }).click();
  let judged = 0;
  let judgedRight = 0;
  for (let i = 0; i < 10; i++) {
    await page.locator('.option:not([disabled])').first().waitFor();
    const prompt = (await page.locator('.prompt').innerText()).trim();
    const options = await page.locator('.option').evaluateAll((els) => els.map((el) => el.lastChild.textContent.trim()));
    const answer = solve(prompt);
    // Las dos últimas se fallan a propósito; el resto se acierta si se sabe la respuesta.
    const wantRight = i < 8;
    let pick = 0;
    if (answer !== null) pick = wantRight ? options.indexOf(answer) : options.findIndex((o) => o !== answer);
    if (i === 0) await shot(page, '03-juego');
    await page.locator('.option').nth(pick).click();
    await page.locator('.sheet').waitFor();
    const good = (await page.locator('.sheet.good').count()) === 1;
    if (answer !== null) {
      judged++;
      if (good === wantRight) judgedRight++;
    }
    if (good && !shotGood) {
      shotGood = true;
      await shot(page, '04-acierto');
    }
    if (!good) {
      await shotOnce(page, '05-fallo');
      await page.getByRole('button', { name: 'Continuar' }).click();
    }
    await settle(page);
  }
  const seen = await celebrations(page, '06');
  check('al terminar se celebra la racha y las insignias', seen.some((t) => /racha|seguidos/.test(t)) && seen.includes('Primera ronda'), seen.join(' → '));
  check('ronda completa de 10 ejercicios con botones', true);
  check('la app califica bien aciertos y fallos', judged > 0 && judged === judgedRight, `${judgedRight}/${judged} comprobados`);
  await page.getByRole('button', { name: 'Volver al inicio' }).click();
}

let shotGood = false;

/** Laptop: menú lateral, pregunta y respuesta lado a lado, y teclado. */
async function desktop(browser, external) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => external.errors.push(String(e)));
  await page.goto(PREVIEW);
  await page.getByLabel('Tu nombre').fill('Laptop');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByRole('button', { name: '¡Jugar!' }).waitFor();
  const nav = await page.locator('.tabs').boundingBox();
  const hero = await page.locator('.hero').boundingBox();
  const modes = await page.locator('.home-modes').boundingBox();
  check('escritorio: menú lateral y dos columnas en el inicio', nav.height > nav.width && nav.x < 200 && modes.x > hero.x + hero.width - 1, `menú ${Math.round(nav.width)}×${Math.round(nav.height)}`);
  await shot(page, '20-escritorio-inicio');

  await page.getByRole('button', { name: '¡Jugar!' }).click();
  await page.locator('.option:not([disabled])').first().waitFor();
  const q = await page.locator('.question').boundingBox();
  const a = await page.locator('.answer-zone').boundingBox();
  check('escritorio: pregunta a la izquierda y respuesta a la derecha', a.x >= q.x + q.width, `pregunta ${Math.round(q.width)} px, respuesta ${Math.round(a.width)} px`);
  await shot(page, '21-escritorio-juego');

  // Responder con el teclado: se busca la opción correcta y se pulsa su número.
  let keyed = 0;
  let keyedRight = 0;
  for (let i = 0; i < 10; i++) {
    await page.locator('.option:not([disabled])').first().waitFor();
    const prompt = (await page.locator('.prompt').innerText()).trim();
    const options = (await page.locator('.option').evaluateAll((els) => els.map((el) => el.lastChild.textContent.trim())));
    const answer = solve(prompt);
    const index = answer === null ? 0 : options.indexOf(answer);
    await page.keyboard.press(String(index + 1));
    await page.locator('.sheet').waitFor();
    const good = (await page.locator('.sheet.good').count()) === 1;
    if (answer !== null) {
      keyed++;
      if (good) keyedRight++;
    }
    if (!good) await page.keyboard.press('Enter');
    else if (i === 2) await shotOnce(page, '22-escritorio-acierto');
    await settle(page);
  }
  await celebrations(page, '23-escritorio');
  check('escritorio: ronda completa solo con el teclado', keyed > 0 && keyed === keyedRight, `${keyedRight}/${keyed} aciertos con teclas 1-4`);
  await page.getByRole('button', { name: 'Volver al inicio' }).click();
  await page.getByRole('button', { name: 'Progreso' }).click();
  await shot(page, '24-escritorio-progreso');
  await page.getByRole('button', { name: /Dibujar/ }).waitFor({ state: 'detached' }).catch(() => {});
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.getByRole('button', { name: /Dibujar/ }).click();
  await page.getByRole('button', { name: '¡Jugar!' }).click();
  await page.locator('.pad canvas').waitFor();
  await page.getByRole('button', { name: 'Listo' }).waitFor();
  await drawStrokes(page, GLYPHS[7]);
  await page.locator('.read b').waitFor({ timeout: 20000 });
  check('escritorio: dibujar con el ratón', (await page.locator('.read b').innerText()).trim() === '7');
  await shot(page, '25-escritorio-dibujo');
  await context.close();
}

/** Dibuja trazos en el lienzo con el ratón, como un dedo. */
async function drawStrokes(page, strokes) {
  const box = await page.locator('.pad canvas').boundingBox();
  for (const stroke of strokes) {
    const [first, ...rest] = stroke;
    await page.mouse.move(box.x + first[0] * box.width, box.y + first[1] * box.height);
    await page.mouse.down();
    for (const [x, y] of rest) await page.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 6 });
    await page.mouse.up();
  }
}

const GLYPHS = {
  1: [[[0.5, 0.2], [0.5, 0.8]]],
  7: [[[0.3, 0.22], [0.7, 0.22], [0.45, 0.8]]],
  4: [[[0.4, 0.2], [0.28, 0.55], [0.72, 0.55]], [[0.62, 0.2], [0.62, 0.82]]],
};

function shift(glyph, dx, scale) {
  return glyph.map((stroke) => stroke.map(([x, y]) => [(x - 0.5) * scale + 0.5 + dx, (y - 0.5) * scale + 0.5]));
}

async function drawMode(page) {
  await page.getByRole('button', { name: /Dibujar/ }).click();
  await page.getByRole('button', { name: '¡Jugar!' }).click();
  await page.locator('.pad canvas').waitFor();
  await page.getByRole('button', { name: 'Listo' }).waitFor();

  await drawStrokes(page, GLYPHS[7]);
  await page.locator('.read b').waitFor({ timeout: 20000 });
  const one = (await page.locator('.read b').innerText()).trim();
  await shot(page, '07-dibujo');
  check('la CNN lee un 7 dibujado en el navegador', one === '7', `leyó ${one}`);

  await page.getByRole('button', { name: 'Borrar todo' }).click();
  await drawStrokes(page, [...shift(GLYPHS[4], -0.22, 0.62), ...shift(GLYPHS[1], 0.2, 0.62)]);
  await page.waitForFunction(() => document.querySelector('.read b')?.textContent?.length === 2, null, { timeout: 8000 }).catch(() => {});
  const two = (await page.locator('.read b').innerText().catch(() => '')).trim();
  check('lee un número de dos cifras (41)', two === '41', `leyó ${two}`);

  await page.getByRole('button', { name: 'Listo' }).click();
  await page.locator('.sheet, .tools .btn.good:has-text("Sí")').first().waitFor({ timeout: 8000 });
  check('el dibujo se envía como respuesta', true);
  await page.getByRole('button', { name: 'Pausa' }).click();
  await shot(page, '08-pausa');
  await page.getByRole('button', { name: 'Salir al inicio' }).click();
}

async function otherScreens(page) {
  await page.getByRole('button', { name: 'Progreso' }).click();
  await page.getByRole('heading', { name: 'Tu progreso' }).waitFor();
  await shot(page, '09-progreso');
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('switch', { name: 'Modo investigador' }).click();
  await page.getByRole('button', { name: 'Comparar' }).click();
  await page.locator('.table tbody tr').nth(3).waitFor({ timeout: 20000 });
  const rows = await page.locator('.table tbody tr').allInnerTexts();
  const loaded = rows.filter((r) => !r.includes('no cargó')).length;
  check('los 4 modelos adaptativos responden en el navegador', loaded === 4, rows.map((r) => r.replace(/\s+/g, ' ')).join(' | '));
  await page.getByRole('button', { name: 'Medir' }).click();
  await page.locator('.table').nth(1).waitFor({ timeout: 30000 });
  const bench = await page.locator('.table').nth(1).locator('tbody tr').allInnerTexts();
  check('se mide la latencia de cada modelo', bench.length === 5, bench.map((r) => r.replace(/\s+/g, ' ')).join(' | '));
  await page.locator('.screen').evaluate((el) => el.scrollTo(0, 0));
  await shot(page, '10-ajustes');
  await page.locator('.card', { hasText: 'Comparar modelos' }).scrollIntoViewIfNeeded();
  await shot(page, '11-investigador');
}

async function handPhotos(browser, external) {
  const expected = { 'fist.jpg': 0, 'pointing_up.jpg': 1, 'thumb_up.jpg': 1, 'victory.jpg': 2, 'left_hands.jpg': 10, 'right_hands.jpg': 10 };
  // Servidor de desarrollo (para importar el módulo): aquí no aplica la política
  // de la app compilada, así que sus peticiones no cuentan para la prueba offline.
  const dev = { requests: [], errors: [], blocked: [] };
  const page = await newPage(browser, { external: dev });
  await page.route('**/hands-test/*', (route) =>
    route.fulfill({ path: resolve(handsDir, route.request().url().split('/').pop()) }),
  );
  await page.goto(DEV);
  const counts = await page.evaluate(async (files) => {
    const { HandTracker } = await import('/src/ml/hands.ts');
    const out = {};
    for (const file of files) {
      const img = new Image();
      img.src = `/hands-test/${file}`;
      await img.decode();
      const tracker = await HandTracker.create();
      let frame;
      // El modo vídeo necesita unos cuadros para fijar la mano.
      for (let i = 0; i < 6; i++) frame = tracker.detectImage(img, 1000 + i * 40);
      out[file] = { count: frame.count, hands: frame.hands.length, delegate: tracker.delegate };
      tracker.close();
    }
    return out;
  }, Object.keys(expected));
  for (const [file, want] of Object.entries(expected)) {
    const got = counts[file];
    check(`dedos en ${file}: se esperan ${want}`, got.count === want, `contó ${got.count} en ${got.hands} mano(s), ${got.delegate}`);
  }
  // Los 'ERR_FAILED' son las peticiones de telemetría que esta misma prueba corta.
  external.errors.push(...dev.errors.filter((e) => !/net::ERR_FAILED/.test(e)));
  await page.context().close();
}

async function cameraMode(external) {
  // Cámara simulada: Chromium reproduce un vídeo hecho con la foto de dos manos abiertas.
  const video = resolve(root, 'node_modules/.cache/e2e-hands.y4m');
  mkdirSync(resolve(root, 'node_modules/.cache'), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', resolve(handsDir, 'left_hands.jpg'), '-t', '2',
    '-vf', 'scale=640:480:force_original_aspect_ratio=decrease,pad=640:480:(ow-iw)/2:(oh-ih)/2:white', '-pix_fmt', 'yuv420p', video]);
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
  });
  const page = await newPage(browser, { external });
  await createProfile(page, 'Cámara');
  await page.getByRole('button', { name: /Manos/ }).click();
  await page.getByRole('button', { name: '¡Jugar!' }).click();
  await page.locator('.count b').waitFor({ timeout: 30000 });
  const seenAt = Date.now();
  const seen = (await page.locator('.count b').innerText()).trim();
  await page.locator('.sheet').waitFor({ timeout: 8000 });
  const took = Date.now() - seenAt;
  await shot(page, '12-manos');
  check('la cámara simulada muestra 10 dedos', seen === '10', `mostró ${seen}`);
  // Este navegador de pruebas no tiene GPU y analiza ~3 cuadros por segundo, así que el
  // tiempo aquí no es el de un dispositivo real; los tiempos se prueban en tests/fingers.test.ts.
  check('mantener los dedos quietos envía la respuesta', took < 4000, `${took} ms en este navegador sin GPU`);
  // Al salir se cierra el detector: es cuando MediaPipe intenta enviar su telemetría.
  await page.getByRole('button', { name: 'Pausa' }).click();
  await page.getByRole('button', { name: 'Salir al inicio' }).click();
  await page.waitForTimeout(800);
  await browser.close();
}

const servers = [serve(['preview', '--port', '4173', '--strictPort']), serve(['--port', '5199', '--strictPort'])];
let failed = false;
try {
  await Promise.all([waitFor(PREVIEW), waitFor(DEV)]);
  const external = { requests: [], errors: [], blocked: [] };
  const browser = await chromium.launch();
  const page = await newPage(browser, { external });

  await createProfile(page, 'Prueba');
  await buttonsRound(page);
  await drawMode(page);
  await otherScreens(page);

  await desktop(browser, external);

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('button', { name: 'Inicio' }).click();
  await shot(page, '13-inicio-oscuro');
  await page.context().close();

  if (handsDir && existsSync(resolve(handsDir, 'left_hands.jpg'))) {
    await handPhotos(browser, external);
    await browser.close();
    await cameraMode(external);
  } else {
    await browser.close();
    console.log('  --   modo manos omitido (define HANDS_DIR con las fotos de prueba)');
  }

  check('la app no hace ninguna petición a internet', external.requests.length === 0, external.requests.slice(0, 3).join(', '));
  if (external.blocked.length) console.log(`  --   telemetría de MediaPipe bloqueada por la política de la app (${external.blocked.length} intento/s)`);
  check('sin errores en la consola', external.errors.length === 0, external.errors.slice(0, 3).join(' | '));
  failed = results.some((r) => !r.ok);
} catch (err) {
  console.error(err);
  failed = true;
} finally {
  servers.forEach((s) => s.kill());
}
console.log(failed ? '\nHay fallos.' : `\nTodo bien: ${results.length} comprobaciones.`);
process.exit(failed ? 1 : 0);
