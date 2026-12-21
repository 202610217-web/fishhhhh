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
