# 배경 에셋 (Blender)

모든 에셋은 `blender/scripts/`의 파이썬 스크립트로 **생성**된다. 수정하려면 스크립트를 고친 뒤 다시 실행.

```bash
pip install bpy            # Blender 5.x 파이썬 모듈 (Python 3.13)
cd art/blender/scripts
python build_world3d.py    # 3D 섬
python build_fishing2d.py  # 2D 물속 단면
```
(Blender 앱에서 열고 Scripting 탭에서 실행해도 됨)

## 3D 탐험 맵 — `world3d`
| 파일 | 설명 |
|---|---|
| `blender/world3d.blend` | 원본 씬 |
| `export/world3d.fbx` | Unity용 (Y-up, 스케일 적용) |
| `preview/world3d_preview.png`, `world3d_dock.png` | 미리보기 |

- 로우폴리 섬: 지형(모래/풀/바위/해저), 바다, 부두, 오두막, 나무 40그루, 바위
- **게임플레이 마커 (Empty)** — Unity에서 이름으로 찾아 스크립트 연결
  - `FishingSpot_Dock` : 부두 끝 낚시 포인트
  - `FishingSpot_Beach` : 남쪽 해변 낚시 포인트
  - `PlayerSpawn` : 오두막 앞 시작 위치
  - `*_Visual`(노란 구)은 위치 확인용이므로 게임에서는 꺼도 됨
- 바다(`Water`)는 반투명 머티리얼이 FBX로 완벽히 넘어가지 않으므로 Unity에서 물 셰이더로 교체 권장

## 주인공 — `nakssi`
`python build_nakssi.py` (`pip install bpy pillow` 필요, `--no-render`를 붙이면 미리보기 생략)

| 파일 | 설명 |
|---|---|
| `blender/nakssi.blend` | 원본 (쿼드 메시 + 뼈대) |
| `export/nakssi.glb` / `nakssi.fbx` | 게임용 / Unity용 (텍스처 포함) |
| `export/nakssi_atlas.png`, `nakssi_face.png` | 색·무늬 아틀라스(512), 표정 6칸(기본·행복·놀람 / 결의·졸림·깜빡임) |
| `export/nakssi_topology.json` | 파츠별 쿼드/삼각형/오류 검사 결과 |
| `preview/nakssi_preview.png` | 4면도 + 와이어프레임 |

- 1,970 쿼드 = 3,940 tris (낚싯대 포함), 삼각형·N각형 0, 꼭짓점당 엣지 최대 4
- 후드 입구와 얼굴은 동심원 루프, 팔꿈치·무릎은 접히는 자리에 루프 추가, 둥근 끝은 극점 대신 격자로 마감
- 후드에 가려지는 뒤통수 등 안 보이는 면은 만들지 않음 (후드를 벗기려면 머리 뒤를 채워야 함)
- 스크립트가 쿼드가 아닌 면, 뒤집힌 면, 겹친 엣지, 4,000 tris 초과를 발견하면 멈춘다

## 2D 낚시 화면 — `fishing2d`
| 파일 | 설명 |
|---|---|
| `blender/fishing2d.blend` | 원본 씬 (직교 카메라, 화면 = 20×11.25 유닛) |
| `export/fishing2d_layer0_background.png` | 하늘·물 그라디언트·빛줄기·먼 바위·물고기 떼 (불투명) |
| `export/fishing2d_layer1_midground.png` | 해저·바위·산호·해초·부두 기둥 (투명 PNG) |
| `export/fishing2d_layer2_foreground.png` | 전경 해초·바위·거품 (투명 PNG) |
| `preview/fishing2d_preview.png` | 합성 미리보기 |

- 1920×1080, 레이어 순서대로 쌓으면 미리보기와 동일
- Unity: Sprite로 임포트 → Sorting Order 0/1/2 → 레이어별 이동 속도를 다르게 하면 패럴랙스
- 수면 = 화면 위에서 약 24% 지점, 부두 끝 = 왼쪽 위 (낚싯줄 시작점)
