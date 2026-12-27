// 로그인 화면
const $ = (id) => document.getElementById(id);
let signup = false;

async function api(path, body) {
  let r;
  try {
    r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {});
  } catch { throw new Error('인터넷 연결을 확인해 주세요.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.');
  return d;
}
function show(user) {
  $('loading').hidden = true;
  $('auth').hidden = !!user;
  $('home').hidden = !user;
  if (user) $('who').textContent = user.name;
}
function setTab(on) {
  signup = on;
  $('auth').classList.toggle('is-signup', on);
  $('tabLogin').setAttribute('aria-selected', !on);
  $('tabSignup').setAttribute('aria-selected', on);
  $('submit').textContent = on ? '가입하기' : '로그인';
  $('password').autocomplete = on ? 'new-password' : 'current-password';
  $('error').textContent = '';
}
$('tabLogin').onclick = () => setTab(false);
$('tabSignup').onclick = () => setTab(true);
$('show').onchange = (e) => { for (const id of ['password', 'password2']) $(id).type = e.target.checked ? 'text' : 'password'; };

$('auth').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('name').value.trim(), password = $('password').value, err = $('error'), b = $('submit');
  err.textContent = '';
  if (!name || !password) return (err.textContent = '아이디와 비밀번호를 입력해 주세요.');
  if (signup && password !== $('password2').value) return (err.textContent = '두 비밀번호가 서로 달라요.');
  b.disabled = true;
  try {
    const { user } = await api(signup ? 'signup' : 'login', { name, password });
    $('auth').reset(); $('show').onchange({ target: $('show') });
    show(user);
  } catch (x) { err.textContent = x.message; }
  b.disabled = false;
};
$('logout').onclick = async () => {
  $('logout').disabled = true;
  try { await api('logout', {}); setTab(false); show(null); } catch (x) { alert(x.message); }
  $('logout').disabled = false;
};
api('me').then((d) => show(d.user)).catch((x) => { $('loading').textContent = x.message; });
