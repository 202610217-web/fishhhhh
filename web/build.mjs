// src/ 를 하나의 HTML(index.html)로 묶는다. 모델·이미지는 data URL로 들어가 파일 하나만으로 실행된다.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const res = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  loader: { '.glb': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl' },
  logLevel: 'warning',
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/template.html', 'utf8').replace('<!--SCRIPT-->', () => `<script>${js}</script>`);
writeFileSync('index.html', html);
console.log(`index.html ${(html.length / 1024 / 1024).toFixed(2)} MB`);
