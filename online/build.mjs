// 화면 만들기: client/ 와 기존 게임(web/src)을 묶어 dist/ 에 넣는다. 그림과 소리 그대로, 파일만 나눠 담아 다시 열 때 빨리 뜬다.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist', { recursive: true });
cpSync('public', 'dist', { recursive: true });
const res = await build({
  entryPoints: ['client/main.js'], bundle: true, minify: true, format: 'esm', target: 'es2020', outdir: 'dist/game', entryNames: '[name]-[hash]', assetNames: '[name]-[hash]', publicPath: '/game',
  loader: { '.glb': 'file', '.png': 'file', '.woff2': 'file' }, nodePaths: ['node_modules'], metafile: true, logLevel: 'warning',
});
const js = Object.entries(res.metafile.outputs).find(([, o]) => o.entryPoint)[0].replace('dist', '');
// 기존 게임 화면(template.html)에 로그인·채팅·방 메뉴를 더한다
let html = readFileSync('../web/src/template.html', 'utf8');
const put = (a, b) => { if (!html.includes(a)) throw new Error('template.html 에서 찾지 못함: ' + a); html = html.replace(a, () => b); };
put('</style>', readFileSync('client/extra.css', 'utf8') + '</style>\n<link rel="icon" href="/icon.png">');
put('<title>fishhhhh</title>', '<title>fishhhhh 온라인</title>');
put('<!--SCRIPT-->', readFileSync('client/extra.html', 'utf8') + `<script type="module" src="${js}"></script>`);
html = html.replace(/\s*<div class="keys panel">[\s\S]*?<\/div>/, '');
writeFileSync('dist/index.html', html);
console.log('dist/ 완성', Object.entries(res.metafile.outputs).map(([k, o]) => `${k.split('/').pop()} ${(o.bytes / 1024).toFixed(0)}KB`).join(', '));
