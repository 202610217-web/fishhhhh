# fishhhhh

평소에는 **3D 섬을 돌아다니고**, 낚시를 시작하면 **물속 2D 화면**으로 바뀌어 낚시 미니게임을 하는 게임.

## 바로 플레이
- 온라인: **https://202610217-web.github.io/fishhhhh/** (GitHub Pages)
- 오프라인: `web/index.html`을 브라우저로 열면 된다 (파일 하나에 모델·이미지가 모두 들어 있어 서버 불필요).

| 조작 | |
|---|---|
| WASD / Shift | 이동 / 달리기 |
| 마우스 드래그, ←→↑↓, 휠 | 시점 회전, 줌 |
| E | 노란 표시(부두 끝, 남쪽 해변)에서 낚시 시작 |
| Space | 던질 힘 결정 (노란 구간 = 희귀 어종 확률↑) |
| ←→↑↓ 또는 마우스 | (2D) 찌 위치·수심 조절 — 천천히 움직여야 물고기가 다가온다 |
| Space / 클릭 | 찌가 쑥 들어가면 챔질 → 꾹 눌러 릴 감기 (장력을 초록 구간에 유지) |
| B | 물고기 도감 · M 소리 켜기/끄기 · Esc 취소 |

## 구조
- `docs/PLAN.md` — 기획/개발 계획
- `art/` — 블렌더 스크립트로 만든 배경 (3D 섬 `world3d.glb`, 2D 물속 레이어 PNG 3장). 자세한 건 `art/README.md`
- `web/src/` — 게임 소스 (Three.js)
  - `main.js` 상태 머신(탐험 → 조준 → 전환 → 2D 낚시 → 결과 → 복귀), UI
  - `world3d.js` 3D 섬 로드, 캐릭터 이동/충돌, 캐스팅, 카메라 줌 전환
  - `fishing2d.js` 2D 낚시 미니게임 (입질, 챔질, 장력 싸움)
  - `fish.js` 물고기 10종 데이터와 그리기 · `save.js` 도감 저장(localStorage) · `audio.js` 효과음

## 다시 빌드
```bash
cd web && npm install && npm run build   # → web/index.html
```
