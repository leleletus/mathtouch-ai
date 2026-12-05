// Copia a public/ el runtime de MediaPipe que vive en node_modules, para que la
// app funcione sin internet y la versión coincida siempre con package.json.
// (El .wasm de ONNX Runtime lo empaqueta Vite por su cuenta.)
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  ['node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js', 'public/mediapipe/vision_wasm_internal.js'],
  ['node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm', 'public/mediapipe/vision_wasm_internal.wasm'],
];

for (const [from, to] of files) {
  const src = resolve(root, from);
  const dst = resolve(root, to);
  mkdirSync(dirname(dst), { recursive: true });
  if (!existsSync(dst) || statSync(dst).size !== statSync(src).size) copyFileSync(src, dst);
}

const required = [
  'public/models/digits_cnn.onnx',
  'public/models/adapt_rf.onnx',
  'public/models/adapt_mlp.onnx',
  'public/models/hand_landmarker.task',
];
const missing = required.filter((f) => !existsSync(resolve(root, f)));
if (missing.length) {
  console.error('Faltan modelos:\n  ' + missing.join('\n  ') + '\nEjecuta `make models` (ver README).');
  process.exit(1);
}
console.log('Recursos de inferencia listos en public/.');
