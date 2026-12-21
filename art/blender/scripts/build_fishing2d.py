"""2D 낚시 미니게임용 물속 단면(사이드뷰) 배경 생성.
직교 카메라로 레이어별 PNG를 렌더해 Unity에서 패럴랙스 스프라이트로 쓴다.
실행: python build_fishing2d.py
결과: art/blender/fishing2d.blend,
      art/export/fishing2d_layer0_background.png / _layer1_midground.png / _layer2_foreground.png,
      art/preview/fishing2d_preview.png (합성본)
"""
import math, os, random, sys
import bpy
from mathutils import noise, Vector

sys.path.insert(0, os.path.dirname(__file__))
from common import *

ART = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
random.seed(3)
reset_scene()

W, H = 20.0, 11.25            # 화면 크기(월드 단위) = 16:9
Z_TOP, Z_BOT = 2.75, -8.5     # 수면 z=0, 하늘 2.75, 바닥 -8.5
XL, XR = -W / 2 - 0.5, W / 2 + 0.5

L0 = new_coll('L0_Background')
L1 = new_coll('L1_Midground')
L2 = new_coll('L2_Foreground')
Y = {L0: 10, L1: 5, L2: 0}

# 정점 색상 머티리얼 (그라디언트/반투명 효과용)
vcol_mat = bpy.data.materials.new('M_VertexColor')
vcol_mat.use_nodes = True
nt = vcol_mat.node_tree
nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputMaterial')
attr = nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name = 'Col'
em = nt.nodes.new('ShaderNodeEmission')
tr = nt.nodes.new('ShaderNodeBsdfTransparent')
mix = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(attr.outputs['Color'], em.inputs['Color'])
nt.links.new(attr.outputs['Alpha'], mix.inputs['Fac'])
nt.links.new(tr.outputs[0], mix.inputs[1])
nt.links.new(em.outputs[0], mix.inputs[2])
nt.links.new(mix.outputs[0], out.inputs['Surface'])

_mats = {}
def flat(color, alpha=1.0):
    key = (color, alpha)
    if key not in _mats:
        _mats[key] = make_mat(f'M2D_{color.strip("#")}_{int(alpha*100)}', color, alpha=alpha, emission=True)
    return _mats[key]


def poly(name, pts, coll, color=None, alpha=1.0, colors=None, dy=0.0):
    """XZ 평면의 다각형 (pts=[(x,z)...], 볼록 또는 별모양 기준점 기준 팬)."""
    y = Y[coll] - dy
    cx = sum(p[0] for p in pts) / len(pts)
    cz = sum(p[1] for p in pts) / len(pts)
    verts = [(cx, y, cz)] + [(x, y, z) for x, z in pts]
    n = len(pts)
    faces = [(0, i + 1, (i + 1) % n + 1) for i in range(n)]
    return mesh_obj(name, verts, faces, flat(color, alpha), coll)


def strip(name, xs_top, xs_bot, coll, color, alpha=1.0, dy=0.0):
    """위/아래 경계선 [(x,z)...] 두 개(같은 개수) 사이를 채우는 띠."""
    y = Y[coll] - dy
    n = len(xs_top)
    verts = [(x, y, z) for x, z in xs_top] + [(x, y, z) for x, z in xs_bot]
    faces = [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
    return mesh_obj(name, verts, faces, flat(color, alpha), coll)


def gradient(name, x0, x1, stops, coll, dy=0.0, top_wave=None):
    """세로 그라디언트 사각형. stops=[(z, '#hex', alpha)...] 위→아래."""
    y = Y[coll] - dy
    cols = 40
    verts, vc, faces = [], [], []
    for r, (z, c, a) in enumerate(stops):
        for i in range(cols + 1):
            x = x0 + (x1 - x0) * i / cols
            zz = z + (top_wave(x) if (r == 0 and top_wave) else 0)
            verts.append((x, y, zz)); vc.append(hex_rgba(c, a))
    for r in range(len(stops) - 1):
        for i in range(cols):
            a = r * (cols + 1) + i
            faces.append((a, a + 1, a + cols + 2, a + cols + 1))
    ob = mesh_obj(name, verts, faces, vcol_mat, coll)
    ca = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(vc):
        ca.data[i].color = c
    return ob


def blob(name, cx, cz, r, coll, color, alpha=1.0, n=9, jitter=0.25, squash=0.7, dy=0.0):
    pts = []
    for i in range(n):
        a = math.tau * i / n
        rr = r * (1 + random.uniform(-jitter, jitter))
        pts.append((cx + math.cos(a) * rr, cz + math.sin(a) * rr * squash))
    return poly(name, pts, coll, color, alpha, dy=dy)


def seaweed(name, x, z0, h, coll, color, width=0.35, sway=0.4, phase=0.0, dy=0.0):
    seg = 14
    left, right = [], []
    for k in range(seg + 1):
        t = k / seg
        cx = x + math.sin(t * 5 + phase) * sway * t
        w = width * (1 - t * 0.85)
        left.append((cx - w / 2, z0 + h * t))
        right.append((cx + w / 2, z0 + h * t))
    return strip(name, right, left, coll, color, dy=dy)


def seabed(x):
    z = -7.0 + 0.5 * math.sin(x * 0.45) + noise.noise(Vector((x * 0.3, 0.5, 0))) * 0.5
    z += max(0.0, -x - 3.0) * 0.55   # 왼쪽(부두/해안) 쪽으로 경사
    return z


# ================= L0: 배경 =================
wave = lambda x: 0.06 * math.sin(x * 2.2)
gradient('Sky', XL, XR, [(Z_TOP + 0.5, '#7cc4f0', 1), (0.6, '#bfe6fb', 1), (-0.4, '#e4f6ff', 1)], L0, dy=-0.2)
# 수평선의 먼 섬
poly('FarIsland', [(3.5, 0), (4.6, 0.55), (5.6, 0.8), (6.8, 0.6), (8.0, 0.25), (8.8, 0)], L0, '#8fbf9a', dy=-0.1)
poly('FarIsland2', [(-3.0, 0), (-2.4, 0.25), (-1.6, 0.3), (-1.0, 0)], L0, '#a9cdb5', dy=-0.1)
gradient('Water', XL, XR, [
    (0.0, '#5ec8ee', 1), (-0.25, '#3fb0e0', 1), (-2.5, '#2685bd', 1),
    (-5.5, '#185d93', 1), (Z_BOT - 0.5, '#0d3a66', 1)], L0, top_wave=wave)
# 수면 하이라이트 띠
gradient('SurfaceGlow', XL, XR, [(0.0, '#ffffff', 0.55), (-0.12, '#ffffff', 0.0)], L0, dy=0.05, top_wave=wave)
# 빛줄기
for i, (x, w, a) in enumerate([(-6, 1.2, .14), (-2.5, 0.8, .10), (1.5, 1.6, .12), (5.5, 1.0, .10), (8.5, 0.7, .08)]):
    ob = gradient(f'LightRay_{i}', 0, 1, [(0, '#ffffff', a), (-7.5, '#ffffff', 0)], L0, dy=0.1)
    for v in ob.data.vertices:  # 아래로 갈수록 넓어지고 기울어진 사다리꼴로 변형
        t = -v.co.z / 7.5
        ww = w * (1 + t * 1.2)
        v.co.x = x + (v.co.x - 0.5) * ww + t * 1.8
# 먼 바위 실루엣
far = [(x, seabed(x) + 1.6 + 1.2 * math.sin(x * 0.8 + 1) + noise.noise(Vector((x * 0.5, 3, 0))))
       for x in [XL + i * (XR - XL) / 40 for i in range(41)]]
strip('FarRocks', far, [(x, Z_BOT - 0.6) for x, _ in far], L0, '#1f5a87', dy=0.15)
# 먼 물고기 떼 실루엣
for s, (fx, fz) in enumerate([(3.5, -3.2), (-1.0, -5.0)]):
    for k in range(7):
        x, z = fx + random.uniform(-1.2, 1.2), fz + random.uniform(-0.5, 0.5)
        sc = random.uniform(0.12, 0.2)
        poly(f'FarFish_{s}_{k}', [(x - sc * 1.6, z), (x, z + sc * 0.6), (x + sc, z), (x + sc * 1.5, z + sc * 0.5),
                                  (x + sc * 1.5, z - sc * 0.5), (x + sc, z), (x, z - sc * 0.6)],
             L0, '#1d5f8f', 0.6, dy=0.2)

# ================= L1: 중경 (해저, 바위, 해초, 부두) =================
xs = [XL + i * (XR - XL) / 80 for i in range(81)]
top = [(x, seabed(x)) for x in xs]
strip('Seabed_Sand', top, [(x, z - 0.45) for x, z in top], L1, '#e2c98a')
strip('Seabed_Deep', [(x, z - 0.45) for x, z in top], [(x, Z_BOT - 1) for x, _ in top], L1, '#c2a56b')
# 모래 위 자갈
for k in range(25):
    x = random.uniform(XL, XR)
    blob(f'Pebble_{k}', x, seabed(x) - random.uniform(0.6, 1.8), random.uniform(0.08, 0.18), L1, '#a88d58', dy=0.02)
# 바위
for k, (x, r) in enumerate([(-3.5, 0.9), (2.8, 1.3), (3.9, 0.7), (8.2, 1.0), (-7.0, 0.6)]):
    blob(f'Rock_{k}', x, seabed(x) + r * 0.1, r, L1, '#6f7f8f', n=8, jitter=0.18, squash=0.75, dy=0.05)
    blob(f'Rock_{k}_Light', x - r * 0.2, seabed(x) + r * 0.45, r * 0.45, L1, '#8a9aaa', n=7, squash=0.6, dy=0.06)
# 산호
for k, (x, c) in enumerate([(-1.5, '#ff7a7a'), (5.6, '#ff9f5a'), (6.3, '#f26fae'), (0.6, '#ffb347')]):
    for j in range(4):
        blob(f'Coral_{k}_{j}', x + random.uniform(-0.35, 0.35), seabed(x) + 0.15 + j * 0.18,
             random.uniform(0.15, 0.25), L1, c, n=7, squash=1.0, dy=0.07)
# 해초
for k in range(16):
    x = random.uniform(-8, 9.5)
    g = random.choice(['#3f9b4f', '#2f7f44', '#58b05a'])
    seaweed(f'Seaweed_{k}', x, seabed(x) - 0.3, random.uniform(1.2, 3.2), L1, g,
            width=random.uniform(0.18, 0.32), phase=random.uniform(0, 6), dy=0.04)
# 부두 (왼쪽 위 — 플레이어가 서 있는 곳)
DOCK_Z = 0.9
poly('Dock_Deck', [(XL, DOCK_Z), (-5.8, DOCK_Z), (-5.8, DOCK_Z - 0.28), (XL, DOCK_Z - 0.28)], L1, '#9c6b3f', dy=0.1)
poly('Dock_DeckEdge', [(XL, DOCK_Z - 0.28), (-5.8, DOCK_Z - 0.28), (-5.8, DOCK_Z - 0.36), (XL, DOCK_Z - 0.36)], L1, '#6e4a2b', dy=0.1)
for k, x in enumerate([-9.8, -8.0, -6.2]):
    poly(f'Dock_Post_{k}', [(x - 0.18, DOCK_Z), (x + 0.18, DOCK_Z), (x + 0.18, seabed(x) - 0.3), (x - 0.18, seabed(x) - 0.3)],
         L1, '#6e4a2b', dy=0.08)
    # 물에 잠긴 부분 어둡게
    poly(f'Dock_PostShade_{k}', [(x - 0.18, 0), (x + 0.18, 0), (x + 0.18, seabed(x) - 0.3), (x - 0.18, seabed(x) - 0.3)],
         L1, '#123a5c', 0.35, dy=0.11)

# ================= L2: 전경 =================
for k, (x, h, ph) in enumerate([(-9.7, 4.0, 0.3), (-9.2, 2.6, 2.0), (9.4, 4.6, 1.0), (9.9, 3.0, 4.0), (8.8, 2.2, 5.5)]):
    seaweed(f'FG_Seaweed_{k}', x, Z_BOT - 0.4, h, L2, '#1f5e3a', width=0.5, sway=0.6, phase=ph)
for k in range(5):
    x = random.uniform(-8.5, 8.5)
    blob(f'FG_Rock_{k}', x, Z_BOT - 0.2, random.uniform(0.5, 1.0), L2, '#2c3e50', n=8, squash=0.6)
# 거품
for k in range(18):
    x = random.choice([-6.8, 4.4, 7.6]) + random.uniform(-0.4, 0.4)
    z = random.uniform(-6.5, -0.4)
    r = random.uniform(0.05, 0.14)
    blob(f'Bubble_{k}', x, z, r, L2, '#d9f4ff', 0.45, n=10, jitter=0.0, squash=1.0)
    blob(f'Bubble_{k}_Hi', x - r * 0.3, z + r * 0.3, r * 0.3, L2, '#ffffff', 0.8, n=6, jitter=0.0, squash=1.0, dy=0.01)

# ================= 카메라 =================
cam_d = bpy.data.cameras.new('Ortho2D')
cam_d.type = 'ORTHO'
cam_d.ortho_scale = W
cam = bpy.data.objects.new('Ortho2D', cam_d)
cam.location = (0, -30, (Z_TOP + Z_BOT) / 2)
cam.rotation_euler = (math.radians(90), 0, 0)
bpy.context.scene.collection.objects.link(cam)
bpy.context.scene.camera = cam
cam_d.clip_end = 100

# 월드: 검정(발광 머티리얼만 사용)
world = bpy.data.worlds.new('Black')
bpy.context.scene.world = world
world.color = (0, 0, 0)

os.makedirs(os.path.join(ART, 'export'), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ART, 'blender', 'fishing2d.blend'))

sc = bpy.context.scene
setup_cycles(samples=16, res=(1920, 1080), transparent=True, standard=True)
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 0
sc.cycles.transparent_max_bounces = 32

def render(path, visible):
    for c in (L0, L1, L2):
        c.hide_render = c not in visible
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

render(os.path.join(ART, 'export', 'fishing2d_layer0_background.png'), [L0])
render(os.path.join(ART, 'export', 'fishing2d_layer1_midground.png'), [L1])
render(os.path.join(ART, 'export', 'fishing2d_layer2_foreground.png'), [L2])
render(os.path.join(ART, 'preview', 'fishing2d_preview.png'), [L0, L1, L2])
print('DONE fishing2d')
