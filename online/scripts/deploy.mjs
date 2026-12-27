// GitHub Actions 에서 Cloudflare 로 배포한다. 처음이면 D1 데이터베이스도 만든다. 필요한 비밀: CLOUDFLARE_API_TOKEN
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const token = process.env.CLOUDFLARE_API_TOKEN, NAME = 'fishhhhh';
const stop = (msg) => { console.log(`::error title=배포 멈춤::${msg}`); process.exit(1); };
const cf = async (path, body) => {
  const r = await fetch('https://api.cloudflare.com/client/v4' + path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return r.json();
};

const acc = await cf('/accounts');
if (!acc.success || !acc.result.length) stop('Cloudflare 키가 맞지 않아요. 키를 다시 만들어 GitHub 비밀 설정의 CLOUDFLARE_API_TOKEN 에 넣어 주세요.');
if (acc.result.length > 1) stop('키가 계정 여러 개에 연결돼 있어요. 키를 만들 때 계정 하나만 골라 주세요.');
const id = acc.result[0].id;
console.log(`::add-mask::${id}`);

const sub = await cf(`/accounts/${id}/workers/subdomain`);
if (!sub.success || !sub.result?.subdomain) stop('Cloudflare 화면에서 Workers & Pages 를 한 번 열어 workers.dev 주소를 정해 주세요. 이미 했다면 키에 Workers Scripts 편집 권한이 있는지 봐 주세요.');

const list = await cf(`/accounts/${id}/d1/database?name=${NAME}`);
if (!list.success) stop('키에 D1 편집 권한이 없어요. 키를 만들 때 D1 - Edit 를 추가해 주세요.');
let db = list.result.find((d) => d.name === NAME);
if (!db) { const r = await cf(`/accounts/${id}/d1/database`, { name: NAME }); if (!r.success) stop('데이터베이스를 만들지 못했어요. 키의 D1 권한이 Edit 인지 봐 주세요.'); db = r.result; console.log('데이터베이스를 새로 만들었어요.'); }

const conf = readFileSync('wrangler.jsonc', 'utf8');
if (!conf.includes('"database_id": "local"')) stop('wrangler.jsonc 의 database_id 자리를 찾지 못했어요.');
writeFileSync('wrangler.deploy.jsonc', conf.replace('"database_id": "local"', `"database_id": "${db.uuid}"`));
const run = (...a) => execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...a, '--config', 'wrangler.deploy.jsonc'], { stdio: 'inherit', env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: id, CI: '1' } });
run('d1', 'migrations', 'apply', 'DB', '--remote');
run('deploy');

// 배포한 곳에서 비밀번호 해시가 무료 한도 안에서 실제로 되는지 시험한다 (없는 아이디로 로그인 → 해시를 끝까지 계산하고 401)
const url = `https://${NAME}.${sub.result.subdomain}.workers.dev`, times = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let up = false;
for (let i = 0; i < 24 && !up; i++) { up = await fetch(url + '/api/me').then((r) => r.ok, () => false); if (!up) await sleep(5000); }
if (!up) stop(`배포했지만 ${url} 이 아직 열리지 않아요. 몇 분 뒤 다시 실행해 주세요.`);
for (let i = 0; i < 6; i++) {
  const t = Date.now(), r = await fetch(url + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ name: `t_${Date.now() % 1e8}`, password: 'hash-self-test' }) });
  times.push(Date.now() - t);
  if (r.status === 429) { console.log('::warning::시험 횟수가 제한에 걸려 여기서 멈춰요.'); break; }
  if (r.status !== 401) stop(`비밀번호 해시 시험 실패 (응답 ${r.status}). 무료 한도에서 안 되는 것일 수 있어요. ${(await r.text()).slice(0, 200)}`);
}
const msg = `### 배포 완료 🎣\n\n주소: ${url}\n\n비밀번호 해시 시험 통과: ${times.join(', ')} ms (인터넷 왕복 포함)\n`;
console.log(msg);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, msg);
