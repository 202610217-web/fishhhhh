# fishhhhh 온라인

최대 5명이 함께 하는 낚시 게임의 서버와 화면. 지금은 **1단계(로그인)** 까지 있다.

- `src/index.js` Worker: 가입·로그인·로그아웃, 요청 출처 확인
- `src/guard.js` Durable Object: 횟수 제한, 비밀번호 해시 계산 (무료 플랜의 Worker CPU 10ms 로는 해시를 계산할 수 없다)
- `src/password.js` PBKDF2-SHA256 60만 회 + 계정마다 다른 솔트
- `migrations/` D1 표 · `public/` 로그인 화면 · `test/` 자동 테스트 · `scripts/deploy.mjs` 배포

GitHub 에 올리면 `.github/workflows/online.yml` 이 테스트하고, 통과하면 배포한다. 필요한 비밀: `CLOUDFLARE_API_TOKEN` (Workers Scripts 편집, D1 편집, Account Settings 읽기).

| 제한 | 값 |
|---|---|
| 같은 곳에서 로그인 | 15분에 30번 |
| 같은 곳에서 같은 아이디 | 15분에 5번 |
| 같은 아이디 전체 | 15분에 50번 |
| 같은 곳에서 가입 | 1시간에 5번 |
