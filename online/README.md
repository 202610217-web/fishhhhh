# fishhhhh 온라인

최대 5명이 한 바다에서 만나는 낚시 게임. 로그인하면 자기 섬에서 태어나고, 배로 친구 섬에 놀러 갈 수 있다. 혼자 하는 게임(`../web`)과는 기록이 따로다.

**서버** (Cloudflare 무료 플랜)
- `src/index.js` Worker: 가입·로그인·로그아웃, 요청 출처와 방 코드 확인
- `src/room.js` Durable Object: 방 하나. 웹소켓, 위치, 채팅, 낚시, 집과 구매
- `src/guard.js` Durable Object: 횟수 제한, 비밀번호 해시 계산 (무료 플랜의 Worker CPU 10ms 로는 해시를 계산할 수 없다)
- `src/password.js` PBKDF2-SHA256 60만 회 + 계정마다 다른 솔트
- `migrations/` D1 표

**화면**
- `client/` 온라인 전용 코드. 그림·소리·연출은 `../web/src` 를 그대로 가져다 쓴다. 그래서 `web/src` 를 고치면 온라인 게임도 다시 배포된다.
- `build.mjs` 가 `client/` 와 `public/` 을 묶어 `dist/` 를 만든다 (`dist/` 는 올리지 않는다).

**둘이 같이 쓰는 규칙** `shared/`
- 화면은 입력만 보낸다. 서버가 같은 계산(1/60초 한 칸)을 다시 해서 위치와 줄감기 결과를 정하고, 물고기 종류·크기·변이·골드도 서버가 정한다.
- `sim.js` 움직임과 배 · `reel.js` 줄감기 · `school.js` 물고기 떼 · `progress.js` 골드와 어항 · `chat.js` 채팅 거르기 · `island.json` 섬의 높이와 부딪히는 곳 (`web` 의 섬 모양을 바꾸면 이것도 다시 만들어야 한다)

GitHub 에 올리면 `.github/workflows/online.yml` 이 테스트하고, 통과하면 배포한다. 필요한 비밀: `CLOUDFLARE_API_TOKEN` (Workers Scripts 편집, D1 편집, Account Settings 읽기).

| 제한 | 값 |
|---|---|
| 같은 곳에서 로그인 | 15분에 30번 |
| 같은 곳에서 같은 아이디 | 15분에 5번 |
| 같은 아이디 전체 | 15분에 50번 |
| 같은 곳에서 가입 | 1시간에 5번 |
