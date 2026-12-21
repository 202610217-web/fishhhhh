"""3D 탐험용 섬 배경 생성.
실행: python build_world3d.py   (bpy 모듈 필요: pip install bpy)
결과: art/blender/world3d.blend, art/export/world3d.fbx, art/export/world3d.glb, art/preview/world3d_preview.png
"""
import math, os, random, sys
import bpy, bmesh
from mathutils import noise, Vector

sys.path.insert(0, os.path.dirname(__file__))
from common import *

ART = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
random.seed(7)
reset_scene()

# ---------------- 머티리얼 ----------------
M = {
    'grass': make_mat('M_Grass', '#6dbb4a'),
    'grass2': make_mat('M_GrassDark', '#4f9a3a'),
    'sand': make_mat('M_Sand', '#e8d39a'),
    'seabed': make_mat('M_Seabed', '#b89f6a'),
    'rock': make_mat('M_Rock', '#8a8f96'),
    'wood': make_mat('M_Wood', '#9c6b3f'),
    'wood2': make_mat('M_WoodDark', '#6e4a2b'),
    'roof': make_mat('M_Roof', '#c0483a'),
    'wall': make_mat('M_Wall', '#f1e6cf'),
    'leaf': make_mat('M_Leaf', '#3f8f3a'),
    'leaf2': make_mat('M_LeafLight', '#5fae45'),
    'trunk': make_mat('M_Trunk', '#7a5232'),
    'water': make_mat('M_Water', '#3aa6d8', rough=0.05, alpha=0.75),
    'marker': make_mat('M_FishingMarker', '#ffd23f', rough=0.4),
}
M['water'].surface_render_method = 'BLENDED' if hasattr(M['water'], 'surface_render_method') else None

C_TERRAIN = new_coll('Terrain')
C_PROPS = new_coll('Props')
C_NATURE = new_coll('Nature')
C_GAME = new_coll('Gameplay')


# ---------------- 지형 높이 함수 ----------------
def height(x, y):
    ang = math.atan2(y, x)
    R = 30 + 3 * math.sin(ang * 3) + 2 * math.cos(ang * 5)  # 울퉁불퉁한 해안선
    d = math.hypot(x, y) / R
    h = 4.5 * (1 - d * d) - 1.2
    h += 3.5 * math.exp(-((x - 9) ** 2 + (y - 7) ** 2) / 90)  # 언덕
    h += noise.noise(Vector((x * 0.09, y * 0.09, 0.3))) * 0.9
    # 해변을 평평하게
    if -0.2 < h < 1.0:
        h = 0.4 + (h - 0.4) * 0.45
    return max(h, -6.0)


# ---------------- 지형 메시 ----------------
N, SIZE = 110, 100.0
verts = []
for j in range(N + 1):
    for i in range(N + 1):
        x = -SIZE / 2 + SIZE * i / N
        y = -SIZE / 2 + SIZE * j / N
        verts.append((x, y, height(x, y)))
faces = []
for j in range(N):
    for i in range(N):
        a = j * (N + 1) + i
        faces.append((a, a + 1, a + N + 2, a + N + 1))
terrain = mesh_obj('Terrain', verts, faces, coll=C_TERRAIN)
for key in ('seabed', 'sand', 'grass', 'grass2', 'rock'):
    terrain.data.materials.append(M[key])
order = ['seabed', 'sand', 'grass', 'grass2', 'rock']
for p in terrain.data.polygons:
    z = p.center.z
    if p.normal.z < 0.80 and z > 1.0:
        k = 'rock'
    elif z < -0.25:
        k = 'seabed'
    elif z < 0.95:
        k = 'sand'
    else:
        k = 'grass' if noise.noise(Vector((p.center.x * 0.15, p.center.y * 0.15, 5))) > -0.1 else 'grass2'
    p.material_index = order.index(k)

# 바다
water = box('Water', (260, 260, 0.02), (0, 0, 0), M['water'], C_TERRAIN)

# ---------------- 부두 ----------------
# -X 방향으로 해안선 찾기
xs = 0.0
while height(xs, 0) > 0.25:
    xs -= 0.25
DOCK_Z = 1.1
dock_start, dock_end = xs + 3.0, xs - 12.0
dock = bpy.data.objects.new('Dock', None)
C_PROPS.objects.link(dock)
n_planks = int((dock_start - dock_end) / 0.55)
for k in range(n_planks):
    x = dock_start - k * 0.55 - 0.25
    p = box(f'Dock_Plank_{k:02d}', (0.48, 3.0, 0.12), (x, 0, DOCK_Z),
            M['wood'] if k % 2 else M['wood2'], C_PROPS,
            rot=(0, 0, random.uniform(-0.02, 0.02)))
    p.parent = dock
for k, x in enumerate([dock_start - 0.2 - 2.5 * t for t in range(int((dock_start - dock_end) / 2.5) + 1)]):
    for s in (-1, 1):
        g = max(height(x, s * 1.4), -6)
        L = DOCK_Z - g + 0.4
        p = box(f'Dock_Post_{k:02d}_{s}', (0.28, 0.28, L), (x, s * 1.4, DOCK_Z + 0.4 - L / 2), M['wood2'], C_PROPS)
        p.parent = dock
box('Dock_Bucket', (0.5, 0.5, 0.5), (dock_end + 1.2, 0.9, DOCK_Z + 0.31), M['rock'], C_PROPS).parent = dock

# ---------------- 오두막 ----------------
hx, hy = xs + 9.0, -5.0
hz = height(hx, hy)
hut = bpy.data.objects.new('Hut', None)
hut.location = (hx, hy, hz)
C_PROPS.objects.link(hut)
box('Hut_Base', (5.4, 4.4, 0.6), (0, 0, 0), M['wood2'], C_PROPS).parent = hut
box('Hut_Walls', (5, 4, 2.6), (0, 0, 1.6), M['wall'], C_PROPS).parent = hut
box('Hut_Door', (0.06, 1.1, 1.8), (-2.52, 0, 1.2), M['wood'], C_PROPS).parent = hut
for s in (-1, 1):
    box(f'Hut_Window_{s}', (1.0, 0.06, 0.8), (0.8, s * 2.02, 1.9), M['water'], C_PROPS).parent = hut
# 지붕 (삼각기둥)
rv = [(-3, -2.6, 2.9), (3, -2.6, 2.9), (3, 0, 4.6), (-3, 0, 4.6), (-3, 2.6, 2.9), (3, 2.6, 2.9)]
rf = [(0, 1, 2, 3), (3, 2, 5, 4), (0, 3, 4), (1, 5, 2), (0, 4, 5, 1)]
mesh_obj('Hut_Roof', rv, rf, M['roof'], C_PROPS).parent = hut
# 굴뚝
box('Hut_Chimney', (0.6, 0.6, 1.4), (1.6, 1.0, 4.4), M['rock'], C_PROPS).parent = hut


# ---------------- 자연물 ----------------
def cone(name, r, h, z0, seg, mat, coll):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=0, depth=h)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, z0 + h / 2))
    return bm_obj(name, bm, mat, coll)


def ico(name, r, z0, mat, coll, sub=1, jitter=0.15):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in bm.verts:
        v.co *= 1 + random.uniform(-jitter, jitter)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, z0))
    return bm_obj(name, bm, mat, coll)


def tree(idx, x, y):
    z = height(x, y) - 0.1
    root = bpy.data.objects.new(f'Tree_{idx:02d}', None)
    root.location = (x, y, z)
    C_NATURE.objects.link(root)
    s = random.uniform(0.8, 1.3)
    cone(f'Tree_{idx:02d}_Trunk', 0.3 * s, 2.0 * s, 0, 6, M['trunk'], C_NATURE).parent = root
    if random.random() < 0.55:  # 소나무
        for k in range(3):
            cone(f'Tree_{idx:02d}_Leaf{k}', (1.6 - k * 0.4) * s, 2.0 * s, (1.4 + k * 1.1) * s, 7,
                 M['leaf'], C_NATURE).parent = root
    else:  # 활엽수
        ico(f'Tree_{idx:02d}_Leaf', 1.6 * s, 2.8 * s, M['leaf2'], C_NATURE).parent = root
    root.rotation_euler.z = random.uniform(0, math.tau)


def rock(idx, x, y, scale):
    z = height(x, y)
    r = ico(f'Rock_{idx:02d}', 1.0, 0, M['rock'], C_NATURE, sub=1, jitter=0.25)
    r.location = (x, y, z)
    r.scale = (scale * random.uniform(0.8, 1.4), scale * random.uniform(0.8, 1.4), scale * random.uniform(0.5, 0.9))
    r.rotation_euler = (0, 0, random.uniform(0, math.tau))


def clear_of_props(x, y):
    if dock_end - 2 < x < dock_start + 3 and abs(y) < 4:  # 부두
        return False
    if math.hypot(x - hx, y - hy) < 5:  # 오두막
        return False
    return True


placed = 0
tries = 0
while placed < 40 and tries < 5000:
    tries += 1
    x, y = random.uniform(-32, 32), random.uniform(-32, 32)
    if height(x, y) > 1.3 and clear_of_props(x, y):
        tree(placed, x, y)
        placed += 1

rk = 0
while rk < 22:
    x, y = random.uniform(-38, 38), random.uniform(-38, 38)
    h = height(x, y)
    if -2.5 < h < 3 and clear_of_props(x, y):
        rock(rk, x, y, random.uniform(0.5, 1.6))
        rk += 1
# 먼 바다의 작은 바위섬
for k, (x, y, s) in enumerate([(-55, 30, 4), (50, -45, 5), (60, 40, 3)]):
    r = ico(f'Islet_{k}', 1.0, 0, M['rock'], C_NATURE, sub=2, jitter=0.2)
    r.location = (x, y, -1)
    r.scale = (s, s * 0.8, s * 0.7)

# ---------------- 게임플레이 마커 (Unity에서 스크립트 연결용) ----------------
def marker(name, loc, show=True):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'ARROWS'
    e.location = loc
    C_GAME.objects.link(e)
    if show:
        m = ico(name + '_Visual', 0.25, 0, M['marker'], C_GAME, sub=1, jitter=0)
        m.parent = e
    return e

marker('FishingSpot_Dock', (dock_end + 0.6, 0, DOCK_Z + 0.1))
bx, by = 10.0, -24.0
while height(bx, by) > 0.6:
    by -= 0.25
marker('FishingSpot_Beach', (bx, by, height(bx, by) + 0.05))
marker('PlayerSpawn', (hx - 4, hy + 2, height(hx - 4, hy + 2) + 0.05), show=False)

# ---------------- 조명/월드/카메라 ----------------
world = bpy.data.worlds.new('Sky')
bpy.context.scene.world = world
if not world.node_tree:
    world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = hex_rgba('#9fd6f5')
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9

sun_d = bpy.data.lights.new('Sun', 'SUN')
sun_d.energy = 3.5
sun_d.angle = math.radians(3)
sun = bpy.data.objects.new('Sun', sun_d)
sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-40))
bpy.context.scene.collection.objects.link(sun)

cam_d = bpy.data.cameras.new('PreviewCam')
cam_d.lens = 32
cam = bpy.data.objects.new('PreviewCam', cam_d)
bpy.context.scene.collection.objects.link(cam)
cam.location = (-52, -42, 32)
target = Vector((-4, 0, 0))
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
bpy.context.scene.camera = cam

# ---------------- 저장 / 내보내기 / 렌더 ----------------
os.makedirs(os.path.join(ART, 'export'), exist_ok=True)
os.makedirs(os.path.join(ART, 'preview'), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ART, 'blender', 'world3d.blend'))

for o in bpy.context.scene.objects:
    o.select_set(o.type in {'MESH', 'EMPTY'})
bpy.ops.export_scene.fbx(filepath=os.path.join(ART, 'export', 'world3d.fbx'),
                         use_selection=True, apply_scale_options='FBX_SCALE_ALL',
                         axis_forward='-Z', axis_up='Y', bake_space_transform=True,
                         object_types={'MESH', 'EMPTY'}, mesh_smooth_type='FACE')

bpy.ops.export_scene.gltf(filepath=os.path.join(ART, 'export', 'world3d.glb'), export_format='GLB',
                          export_cameras=False, export_lights=False, export_apply=True, export_yup=True)

setup_cycles(samples=int(os.environ.get('SAMPLES', 48)))
for name, loc, tgt, lens in [
    ('world3d_preview', (-52, -42, 32), (-4, 0, 0), 32),
    ('world3d_dock', (dock_end - 9, -9, 6), (dock_end + 6, 1, 1.5), 28),
]:
    cam.location = loc
    cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_d.lens = lens
    bpy.context.scene.render.filepath = os.path.join(ART, 'preview', name + '.png')
    bpy.ops.render.render(write_still=True)
print('DONE world3d')
