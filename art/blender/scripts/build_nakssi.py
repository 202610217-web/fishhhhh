"""마스코트 '낙씨' 게임용 로우폴리 모델 (리깅 포함).

토폴로지 규칙
- 전부 쿼드. 극점(삼각형 부채꼴) 대신 링 끝을 n/4 x n/4 격자로 막는다.
- 후드/얼굴은 입구를 감싸는 동심원 루프, 팔꿈치/무릎은 접히는 자리에 루프 3줄.
- 파츠 분리: 후드, 머리, 머리카락, 판초, 팔, 다리(장화), 가방, 찌 장식, 낚싯대.
실행: python build_nakssi.py   (치수 단위 m, 앞 = -Y, 캐릭터의 왼쪽 = +X)
"""
import os, sys, math, json
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import reset_scene, setup_cycles, hex_rgba

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.normpath(os.path.join(HERE, '..', '..'))
TEX = os.path.join(ART, 'export', 'nakssi_atlas.png')
FACE = os.path.join(ART, 'export', 'nakssi_face.png')
reset_scene()
sin, cos, pi = math.sin, math.cos, math.pi

# ================= 색 (시트의 컬러 팔레트) =================
COL = dict(white='#f7f7f8', cloth='#f4e4d1', blue='#4f8ccb', sub='#2f5597', yellow='#fed150', orange='#fd9653',
           red='#e04d4e', skin='#ffd9bd', hair='#5d484c', metal='#636779', liner='#b7b0b6', dark='#2b2a33',
           wood='#7a4e3a', gold='#f2a92c', fish='#3f86dc')
rgb = lambda h: tuple(int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4))
AT = 512
atlas = np.zeros((AT, AT, 3), np.uint8)
SW = {}
for i, (k, c) in enumerate(COL.items()):
    x, y = (i % 16) * 32, 480
    atlas[y:y + 32, x:x + 32] = rgb(c)
    SW[k] = (x + 16, y + 16)
RECT = dict(hood=(2, 2, 316, 156), hoodcap=(324, 2, 120, 120), poncho=(2, 164, 380, 150),
            pouch=(2, 320, 150, 90), boot=(160, 320, 220, 90), eye=(400, 164, 96, 96))

# ================= 메시 도우미 =================
class Part:
    def __init__(s, name):
        s.name, s.v, s.w, s.f, s.uv, s.mat, s.bake = name, [], [], [], [], [], []
    def vert(s, p, w):
        s.v.append(Vector(p)); s.w.append(w); return len(s.v) - 1
    def quad(s, idx, uv, mat=0, bake=None):
        """uv: 색 이름이면 단색, 아니면 꼭짓점별 아틀라스 px 좌표 4개"""
        s.f.append(idx); s.mat.append(mat)
        s.uv.append([SW[uv]] * 4 if isinstance(uv, str) else uv)
        if bake: s.bake.append((len(s.f) - 1, bake))

def in_rect(name, a, b):
    x, y, w, h = RECT[name]
    return (x + a * w, y + b * h)

def loft(P, rings, colors, weight, cap0=None, cap1=None, rect=None, bake=None, rect_rows=None, caprect=None, capproj=None):
    """rings: 같은 개수(4의 배수) 점을 가진 링 목록. colors[i] = i~i+1 띠의 색 (rect를 쓰면 'bake')."""
    n = len(rings[0])
    W = weight if callable(weight) else (lambda p, r: weight)
    ids = [[P.vert(p, W(Vector(p), r)) for p in ring] for r, ring in enumerate(rings)]
    r0, r1 = rect_rows or (0, len(rings) - 1)
    for r in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            q = [ids[r][i], ids[r][j], ids[r + 1][j], ids[r + 1][i]]
            if colors[r] == 'bake':
                va, vb = (r - r0) / (r1 - r0), (r + 1 - r0) / (r1 - r0)
                P.quad(q, [in_rect(rect, i / n, va), in_rect(rect, (i + 1) / n, va),
                           in_rect(rect, (i + 1) / n, vb), in_rect(rect, i / n, vb)], bake=bake)
            else:
                P.quad(q, colors[r])
    for cap, ring, wr in ((cap0, 0, 0), (cap1, -1, len(rings) - 1)):
        if cap: grid_cap(P, ids[ring], cap, W, wr, bulge=None, bake=bake, rect=caprect, proj=capproj)
    return ids

def grid_cap(P, loop, col, W, wr, bulge=None, bake=None, rect=None, proj=None, uvfn=None):
    """링을 m x m 쿼드 격자로 막는다 (쿤스 패치)."""
    n = len(loop); m = n // 4
    g = [[None] * (m + 1) for _ in range(m + 1)]
    for k in range(m):
        g[0][k] = loop[k]; g[k][m] = loop[m + k]; g[m][m - k] = loop[2 * m + k]; g[m - k][0] = loop[3 * m + k]
    c = lambda a, b: P.v[g[a][b]]
    for a in range(1, m):
        for b in range(1, m):
            s, t = b / m, a / m
            p = (c(0, b) * (1 - t) + c(m, b) * t + c(a, 0) * (1 - s) + c(a, m) * s
                 - (c(0, 0) * (1 - s) * (1 - t) + c(0, m) * s * (1 - t) + c(m, 0) * (1 - s) * t + c(m, m) * s * t))
            if proj: p = proj(p)
            g[a][b] = P.vert(p, W(p, wr))
    for a in range(m):
        for b in range(m):
            q = [g[a][b], g[a][b + 1], g[a + 1][b + 1], g[a + 1][b]]
            st = [(b, a), (b + 1, a), (b + 1, a + 1), (b, a + 1)]
            if uvfn: P.quad(q, [uvfn(P.v[i]) for i in q])
            elif rect and col == 'bake': P.quad(q, [in_rect(rect, x / m, y / m) for x, y in st], bake=bake)
            else: P.quad(q, col)

def frame(d, up=Vector((0, 0, 1))):
    d = Vector(d).normalized()
    if abs(d.dot(up)) > .95: up = Vector((0, 1, 0))
    a = up.cross(d).normalized()
    return a, d.cross(a).normalized()

def tube(path, radii, n, up=Vector((0, 0, 1))):
    """경로를 따라가는 링들. radii 항목은 r 또는 (ra, rb)"""
    path = [Vector(p) for p in path]; out = []
    for i, p in enumerate(path):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        a, b = frame(d, up)
        r = radii[i]; ra, rb = r if isinstance(r, tuple) else (r, r)
        out.append([p + a * ra * cos(2 * pi * k / n + pi / n) + b * rb * sin(2 * pi * k / n + pi / n) for k in range(n)])
    return out

def fin(P, base, outer, normal, thick, col, weight, rows):
    """앞뒤 두 장을 가장자리에서 용접한 지느러미. base/outer: 같은 길이의 점 목록"""
    n = len(base); nrm = Vector(normal).normalized(); g = [[], []]
    for side in (0, 1):
        for r in range(rows + 1):
            row = []
            for i in range(n):
                edge = i in (0, n - 1) or r == rows
                if side and edge: row.append(g[0][r][i]); continue
                p = base[i].lerp(outer[i], r / rows)
                th = 0 if edge else thick * (1 - .45 * r / rows)
                row.append(P.vert(p + nrm * th * (1 if side == 0 else -1), weight))
            g[side].append(row)
    for side in (0, 1):
        for r in range(rows):
            for i in range(n - 1):
                q = [g[side][r][i], g[side][r][i + 1], g[side][r + 1][i + 1], g[side][r + 1][i]]
                P.quad(q if side == 0 else q[::-1], col)

lerp = lambda a, b, t: a + (b - a) * t
def smooth(a, b, x):
    t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t)
PARTS = []
def part(name):
    p = Part(name); PARTS.append(p); return p
HEAD = {'Head': 1}; BODY = {'Body': 1}

# ================= 후드 =================
HC, HR = Vector((0, 0, 1.45)), Vector((.595, .56, .50))
def on_hood(d, off=0):
    d = Vector(d).normalized(); p = Vector((d.x * HR.x, d.y * HR.y, d.z * HR.z))
    if d.z < 0: p.z *= 1 - .10 * smooth(0, -1, d.z) * smooth(-.1, .6, d.y)  # 뒤통수 아래를 살짝 눌러 준다
    nrm = Vector((d.x / HR.x, d.y / HR.y, d.z / HR.z)).normalized()
    return HC + p + nrm * off
def hood_dir(p):
    q = Vector(p) - HC; return Vector((q.x / HR.x, q.y / HR.y, q.z / HR.z)).normalized()
def slerp(a, b, t):
    w = math.acos(max(-1, min(1, a.dot(b))))
    return (a * sin((1 - t) * w) + b * sin(t * w)) / sin(w)
NH = 24
BACK = Vector((0, 1, .02)).normalized()
def opening(phi):
    """입구 곡선: 위는 앞으로 튀어나오고 옆은 귀 앞까지, 아래는 턱 밑으로 말려 들어간다"""
    c, c2 = cos(phi), cos(2 * phi)
    return Vector((sin(phi) * .99, -.35 - .23 * c - .26 * c2, -.26 + .74 * c + .06 * c2)).normalized()
# 링 시작을 45도 돌려 뒤통수 격자 모서리가 대각선에 오게 한다
PH = [2 * pi * (k - NH / 8) / NH for k in range(NH)]
def hood_ring(t, off=0): return [on_hood(slerp(opening(p), BACK, t), off) for p in PH]
def rim_ring(toward, off):
    out = []
    for p in PH:
        d = opening(p); a = on_hood(d); T = (a - on_hood(slerp(d, BACK, .02))).normalized()
        nrm = (on_hood(d, 1) - a).normalized()
        q = a + T * toward + nrm * off
        if toward > .05: q.z += .035 * max(0, -cos(p)) ** 24  # 턱 아래 뾰족한 이음매
        out.append(q)
    return out
def hood_color(p):
    # 물고기 배: 뒤쪽 아래는 흰색
    line = lerp(.93, 1.115, smooth(-.02, .16, p.y)) + .06 * smooth(.2, .55, abs(p.x))
    return COL['white'] if p.z < max(line, .995) and p.y > -.12 else COL['blue']
H = part('Hood')
rings = [on for on in (
    [HC + (q - HC) * .80 for q in hood_ring(.10)], rim_ring(.05, -.09), rim_ring(.125, -.050), rim_ring(.152, .005),
    rim_ring(.125, .055), rim_ring(.060, .074), rim_ring(.004, .045), rim_ring(-.004, .002),
    hood_ring(.13), hood_ring(.25), hood_ring(.37), hood_ring(.49), hood_ring(.61))]
loft(H, rings, ['liner', 'liner'] + ['white'] * 5 + ['bake'] * 5, HEAD, cap1='bake', rect='hood', rect_rows=(7, 12),
     bake=hood_color, caprect='hoodcap', capproj=lambda p: on_hood(hood_dir(p)))

# 후드 눈 (살짝 볼록한 판, 동공은 텍스처)
for sx in (1, -1):
    c = on_hood(hood_dir((sx * .40, -.20, 1.76))); nrm = (on_hood(hood_dir(c), 1) - on_hood(hood_dir(c))).normalized()
    a, b = frame(nrm)
    P = part('HoodEye.' + ('L' if sx > 0 else 'R'))
    def ring(r, off): return [on_hood(hood_dir(c + (a * cos(t) + b * sin(t)) * r), off)
                              for t in [2 * pi * k / 12 + pi / 4 for k in range(12)]]
    def euv(p, c=c, a=a, b=b, sx=sx):
        x, y, w, h = RECT['eye']; q = p - c
        return (x + w * (.5 - sx * q.dot(a) / .262), y + h * (.5 - q.dot(b) / .262))
    r0, r1 = ring(.128, -.012), ring(.118, .016)
    i0 = [P.vert(p, HEAD) for p in r0]; i1 = [P.vert(p, HEAD) for p in r1]
    for k in range(12):
        j = (k + 1) % 12; q = [i0[k], i0[j], i1[j], i1[k]]; P.quad(q, 'white')
    grid_cap(P, i1, None, lambda p, r: HEAD, 0, proj=lambda p: on_hood(hood_dir(p), .024), uvfn=euv)

# 옆 지느러미
for sx in (1, -1):
    s = 'L' if sx > 0 else 'R'; P = part('EarFin.' + s)
    out = Vector((sx * .80, .60, 0)).normalized(); zz = Vector((0, 0, 1)); o = Vector((sx * .545, .10, 1.335)); n = 9
    base = [o + zz * lerp(.095, -.085, i / 8) for i in range(n)]
    ang = [lerp(66, -70, i / 8) for i in range(n)]; R = [.170, .300, .335, .272, .322, .300, .215, .228, .140]
    outer = [o + out * (R[i] * cos(math.radians(ang[i])) + .045) + zz * R[i] * sin(math.radians(ang[i])) * .95 for i in range(n)]
    fin(P, base, outer, out.cross(zz), .030, 'yellow', {'Fin.' + s: 1}, 2)
# 등지느러미 (큰 잎 + 작은 잎)
P = part('DorsalFin'); n = 9
el = [math.radians(lerp(50, -24, i / 8)) for i in range(n)]
prot = [.03, .15, .20, .205, .17, .075, .115, .11, .03]
dirs = [Vector((0, cos(e), sin(e))) for e in el]
fin(P, [on_hood(d, -.02) for d in dirs], [on_hood(d, h) for d, h in zip(dirs, prot)], (1, 0, 0), .034, 'yellow', HEAD, 2)

# ================= 찌 장식 =================
def bobber(P, c, r, axis, weight, stem, n=12, ring_r=.048):
    ax = Vector(axis).normalized(); a, b = frame(ax, Vector((0, 1, 0)))
    circ = lambda h, rr, m=n: [c + ax * h + (a * cos(2 * pi * k / m + pi / 4) + b * sin(2 * pi * k / m + pi / 4)) * rr for k in range(m)]
    lat = [-58, -32, 0, 32, 58] if n == 12 else [-50, 0, 50]
    rg = [circ(r * sin(math.radians(t)), r * cos(math.radians(t))) for t in lat]
    half = len(lat) // 2
    proj = lambda p: c + (p - c).normalized() * r
    loft(P, rg, ['white'] * half + ['red'] * half, weight, cap0='white', cap1='red', capproj=proj)
    if stem:
        loft(P, [circ(-r - stem, r * .20, 8), circ(-r * .93, r * .24, 8)], ['dark'], weight)
        # 고리: 12 x 4 토러스
        cc = c + ax * (r + ring_r * 1.05); M, m = 12, 4; ids = []
        for i in range(M):
            t = 2 * pi * i / M; rad = a * cos(t) + ax * sin(t)
            ids.append([P.vert(cc + rad * (ring_r + ring_r * .36 * cos(2 * pi * j / m)) + b * ring_r * .40 * sin(2 * pi * j / m), weight) for j in range(m)])
        for i in range(M):
            for j in range(m):
                P.quad([ids[i][j], ids[(i + 1) % M][j], ids[(i + 1) % M][(j + 1) % m], ids[i][(j + 1) % m]], 'gold')
BOB_C = Vector((0, .115, 2.085)); BOB_AX = Vector((0, .30, 1))
bobber(part('BobberOrnament'), BOB_C, .152, BOB_AX, {'Bobber': 1}, .05)

# ================= 얼굴 =================
FC, FR = Vector((0, -.075, 1.325)), Vector((.415, .425, .375))
def on_face(th, ph, off=0):
    d = Vector((sin(th) * sin(ph), -cos(th), sin(th) * cos(ph)))
    p = Vector((d.x * FR.x, d.y * FR.y, d.z * FR.z))
    p.x *= 1 + .07 * smooth(.15, -.55, d.z)      # 볼살
    if d.z < 0: p.z *= .93                       # 둥근 턱
    return FC + p + Vector((d.x / FR.x, d.y / FR.y, d.z / FR.z)).normalized() * off
def face_uv(p):  # 정면 투영, 표정 시트의 첫 칸 (3x2)
    return ('face', .5 + p.x / .92, .5 - (p.z - 1.32) / .92)
P = part('Head'); n = 20; phs = [2 * pi * (k - n / 8) / n for k in range(n)]
ths = [math.radians(t) for t in (34, 50, 65, 78, 92, 108)]
ids = [[P.vert(on_face(t, p), HEAD) for p in phs] for t in ths]
for r in range(5):
    for i in range(n):
        j = (i + 1) % n; q = [ids[r][i], ids[r][j], ids[r + 1][j], ids[r + 1][i]]
        if r < 3 or cos((phs[i] + phs[j]) / 2 if j else phs[i]) < -.62: P.quad(q, [face_uv(P.v[k]) for k in q], 1)
        else: P.quad(q, 'hair')
def face_proj(p):
    q = p - FC; d = Vector((q.x / FR.x, 0, q.z / FR.z)); th = math.asin(min(1, d.length)); return on_face(th, math.atan2(d.x, d.z))
grid_cap(P, ids[0], None, lambda p, r: HEAD, 0, proj=face_proj, uvfn=face_uv)
for k in range(len(P.f)):
    if P.uv[k][0][0] == 'face': P.mat[k] = 1

# ================= 머리카락: 가장자리가 피부 밑으로 파고드는 잎 모양 판 =================
P = part('Hair')
def lock(root, tip, w, h, bend=0, lift=0, cols=4, rows=4):
    root, tip = Vector((*root, 0)), Vector((*tip, 0)); d = (tip - root); s = Vector((d.y, -d.x, 0)).normalized(); g = []
    for r in range(rows + 1):
        t = r / rows; c = root.lerp(tip, t) + s * bend * sin(pi * t); ww = w * [1, 1.04, .98, .70, .08][r]; row = []
        for k in range(cols + 1):
            u = 2 * k / cols - 1; q = c + s * u * ww - d * .10 * (1 - u * u) * (0 if r == rows else 0)
            hh = lift + h * (1 - abs(u) ** 2.2) * (1 - .55 * t ** 2) - (.022 if abs(u) == 1 else 0)
            if r == rows: hh = -.004
            row.append(P.vert(on_face(q.length * pi / 2, math.atan2(q.x, q.y), hh), HEAD))
        g.append(row)
    for r in range(rows):
        for k in range(cols): P.quad([g[r][k], g[r][k + 1], g[r + 1][k + 1], g[r + 1][k]], 'hair')
lock((-.95, .34), (-.84, -.46), .18, .045, .05)
lock((.95, .34), (.84, -.46), .18, .045, -.05)
lock((-.72, .74), (-.74, -.06), .30, .050, .08)
lock((.72, .74), (.76, -.04), .29, .050, -.08)
lock((.34, .98), (.52, .16), .33, .056, -.08, .004)
lock((-.36, .98), (-.42, .13), .36, .056, .08, .004)
lock((-.04, 1.0), (.20, .10), .34, .064, .07, .012)

# ================= 판초 =================
PZ = [(.985, .15), (.93, .215), (.86, .268), (.74, .311), (.58, .368), (.455, .418), (.418, .425)]
def pon_r(z):
    for (z0, r0), (z1, r1) in zip(PZ, PZ[1:]):
        if z >= z1: return lerp(r1, r0, min(1, (z - z1) / (z0 - z1)))
    return PZ[-1][1]
def pon(z, a, off=0): r = pon_r(z) + off; return Vector((r * sin(a), -r * .92 * cos(a), z))
def pon_color(p):
    a = math.atan2(p.x, -p.y / .92); cusp = 1 - abs(sin(a * 5.5 + .4)); line = .515 + .04 * cusp
    if abs(p.z - (line - .042)) < .017: return COL['white']
    if p.z < line: return COL['blue']
    if p.z > .885 + .03 * abs(cos(a)) and abs(sin(a)) > .5: return COL['sub']
    return COL['cloth']
def pon_w(p, r):  # 밑단은 다리를 조금 따라간다
    k = .28 * smooth(.62, .42, p.z) * smooth(.04, .2, abs(p.x))
    return {'Body': 1 - k, ('Leg.L' if p.x > 0 else 'Leg.R'): k} if k > .001 else BODY
P = part('Poncho'); n = 24; A = [2 * pi * k / n for k in range(n)]
loft(P, [[pon(z, a) for a in A] for z, _ in PZ] + [[pon(.43, a, -.022) for a in A], [pon(.52, a, -.05) for a in A]],
     ['bake'] * 6 + ['blue', 'sub'], pon_w, rect='poncho', rect_rows=(0, 6), bake=pon_color)

# ================= 팔 =================
for sx in (1, -1):
    s = 'L' if sx > 0 else 'R'; P = part('Arm.' + s)
    pt = lambda t: Vector((sx * lerp(.185, .495, t), lerp(0, -.02, t), lerp(.875, .655, t) + .012 * sin(pi * t)))
    ELB = .52
    def arm_w(p, r, sx=sx, s=s):
        t = (abs(p.x) - .185) / .31; k = smooth(ELB - .2, ELB + .2, t)
        return {'UpperArm.' + s: 1 - k, 'LowerArm.' + s: k}
    ts, rs = [0, .2, .36, .52, .68, .84], [.085, .100, .102, .104, .110, .117]
    rg = tube([pt(t) for t in ts] + [pt(1.0)], rs + [.122], 8)
    cuff = tube([pt(.80), pt(.84), pt(1.0), pt(1.03), pt(1.0), pt(.9)], [.117, .130, .137, .125, .100, .080], 8)[1:]
    # tube()의 방향은 이웃 점에서 구하므로 되접히는 소매 끝은 팔 방향으로 고정한다
    dr = (pt(1) - pt(.8)).normalized(); fa, fb = frame(dr)
    rr = lambda t, r: [pt(t) + (fa * cos(2 * pi * k / 8 + pi / 8) + fb * sin(2 * pi * k / 8 + pi / 8)) * r for k in range(8)]
    rg = rg[:5] + [rr(.80, .114), rr(.82, .130), rr(1.0, .138), rr(1.02, .125), rr(.96, .088)]
    loft(P, rg, ['cloth'] * 5 + ['blue'] * 3 + ['sub'], arm_w)
    # 손: 벙어리장갑 + 엄지
    hd = lambda t, r: [pt(1) + dr * t + (fa * cos(2 * pi * k / 8 + pi / 8) + fb * sin(2 * pi * k / 8 + pi / 8)) * r for k in range(8)]
    low = {'LowerArm.' + s: 1}
    loft(P, [hd(-.03, .068), hd(.03, .084), hd(.085, .090), hd(.135, .072)], ['skin'] * 3, low, cap1='skin',
         capproj=lambda p: p + dr * .022)
    th = pt(1) + dr * .055
    loft(P, tube([th + Vector((-sx * .02, -.05, .02)), th + Vector((-sx * .035, -.092, .012)), th + Vector((-sx * .04, -.115, -.012))],
                 [.034, .033, .020], 4), ['skin'] * 2, low, cap1='skin')

# ================= 다리 + 장화 =================
def boot_color(p):
    y, z = (p.y + .015) / .088, (p.z - .165) / .052       # 바깥쪽 물고기 무늬
    if abs(p.x) > .245:
        if (y + .15) ** 2 / .60 + z * z < .85: return COL['white'] if (y + .55) ** 2 + (z - .2) ** 2 > .028 else COL['blue']
        if .45 < y < 1.05 and abs(z) < (y - .35) * 1.25: return COL['white']
    return COL['blue']
for sx in (1, -1):
    s = 'L' if sx > 0 else 'R'; cx = sx * .205
    def leg_w(p, r, s=s):
        k = smooth(.42, .33, p.z); return {'Leg.' + s: 1 - k, 'Foot.' + s: k}
    circ = lambda z, rx, ry, cy, n: [Vector((cx + rx * sin(a) * sx, cy - ry * cos(a), z)) for a in [2 * pi * (k + .5) / n for k in range(n)]]
    P = part('Leg.' + s)
    loft(P, [circ(.50, .118, .118, 0, 8), circ(.408, .128, .128, 0, 8), circ(.400, .106, .106, 0, 8), circ(.365, .104, .104, 0, 8),
             circ(.335, .103, .103, 0, 8), circ(.285, .103, .103, 0, 8)], ['dark', 'dark', 'skin', 'skin', 'skin'], leg_w)
    P = part('Boot.' + s); F = {'Foot.' + s: 1}
    c12 = lambda z, rx, ry, cy: [Vector((cx + rx * sin(a) * sx, cy - ry * cos(a), z)) for a in [2 * pi * k / 12 + pi / 4 for k in range(12)]]
    rg = [c12(0, .150, .232, -.050), c12(.006, .168, .252, -.050), c12(.042, .168, .252, -.050), c12(.046, .156, .240, -.050),
          c12(.120, .164, .238, -.050), c12(.176, .158, .212, -.034), c12(.214, .150, .166, -.002), c12(.262, .152, .156, .004),
          c12(.262, .172, .176, .004), c12(.298, .180, .184, .004), c12(.326, .168, .172, .004), c12(.300, .112, .116, .004)]
    loft(P, rg, ['white'] * 3 + ['bake'] * 4 + ['white'] * 3 + ['sub'], F, cap0='white', rect='boot', rect_rows=(3, 7), bake=boot_color)

# ================= 가방 끈 / 물고기 가방 / 후드 끈 =================
P = part('Strap'); n = 20; g = []
for i in range(n):
    a = 2 * pi * i / n; z = .755 - .175 * sin(a); up = .026
    e = [pon(z + up, a, -.012), pon(z + up, a, .014), pon(z, a, .016), pon(z - up, a, .014), pon(z - up, a, -.012)]
    g.append([P.vert(p, BODY) for p in e])
for i in range(n):
    for k, c in enumerate(['gold', 'gold', 'sub', 'sub']):
        j = (i + 1) % n; P.quad([g[i][k], g[j][k], g[j][k + 1], g[i][k + 1]], c)

P = part('FishPouch')
Mx = Matrix.Translation((.245, -.385, .615)) @ Matrix.Rotation(math.radians(22), 4, 'Z') @ Matrix.Rotation(math.radians(8), 4, 'Y')
IM = Mx.inverted()
def pouch_color(p):
    q = IM @ p; ex, ez = q.x + .085, q.z - .030
    if q.y < 0:
        d = math.hypot(ex, ez)
        if d < .020: return COL['dark']
        if d < .040: return COL['white']
        if abs(q.x - .035 - abs(q.z + .012) * .8) < .008 and abs(q.z + .012) < .036: return COL['sub']   # 아가미 선
        if abs(q.z + .045) < .006 and q.x < -.12: return COL['sub']     # 입
    return COL['fish']
xs, rz = [-.150, -.110, -.040, .040, .110, .152], [.062, .100, .128, .120, .078, .038]
rg = [[Mx @ Vector((x, -r * .68 * cos(a), r * sin(a))) for a in [2 * pi * k / 12 + pi / 4 for k in range(12)]] for x, r in zip(xs, rz)]
loft(P, rg, ['bake'] * 5, {'Pouch': 1}, cap0='fish', cap1='fish', rect='pouch', bake=pouch_color, capproj=None)
tz = [.075, .035, 0, -.035, -.075]; tx = [.232, .222, .196, .222, .232]
fin(P, [Mx @ Vector((.140, 0, z * .42)) for z in tz], [Mx @ Vector((x, 0, z)) for x, z in zip(tx, tz)], Mx.to_3x3() @ Vector((0, 1, 0)), .020, 'fish', {'Pouch': 1}, 2)
tx = [-.075, -.02, .04, .075]
fin(P, [Mx @ Vector((x, 0, .100)) for x in tx], [Mx @ Vector((x + .02, 0, z)) for x, z in zip(tx, (.135, .162, .150, .118))], Mx.to_3x3() @ Vector((0, 1, 0)), .016, 'sub', {'Pouch': 1}, 1)

P = part('Drawstrings')
for sx in (1, -1):
    top, mid, low = Vector((sx * .105, -.255, .975)), Vector((sx * .125, -.300, .90)), Vector((sx * .130, -.318, .835))
    loft(P, tube([top, mid, low], [.014] * 3, 4), ['white'] * 2, BODY)
    d = Vector((0, -.012, -1)).normalized()
    loft(P, tube([low + Vector((0, 0, .018)), low - Vector((0, 0, .035)), low - Vector((0, 0, .075))], [.026, .040, .034], 8), ['yellow'] * 2, BODY,
         cap0='yellow', cap1='yellow')

# ================= 낚싯대 (오른손) =================
P = part('FishingRod'); G = {'Rod': 1}
GRIP = Vector((-.575, -.055, .555)); RD = Vector((-.30, -.52, .80)).normalized()   # 손 위치, 대 방향
curve = lambda t: GRIP + RD * t + Vector((0, -.30, -.10)) * max(0, t - .45) ** 2
loft(P, tube([curve(t) for t in (-.20, -.17, .10, .14, .45, .80, 1.12)], [.022, .032, .030, .022, .018, .013, .008], 8),
     ['dark', 'dark', 'metal', 'wood', 'wood', 'wood'], G, cap0='dark', cap1='gold')
ra, rb = frame(RD, Vector((1, 0, 0))); hub = curve(.20) + rb * .0 - Vector((0, 0, .055)) + Vector((0, -.015, 0)); side = Vector((1, 0, 0))
disc = lambda x, r, n=8: [hub + side * x + (Vector((0, 1, 0)) * cos(2 * pi * k / n) + Vector((0, 0, 1)) * sin(2 * pi * k / n)) * r for k in range(n)]
loft(P, [disc(-.045, .058), disc(-.012, .062), disc(.012, .046), disc(.045, .046)], ['metal', 'gold', 'yellow'], G, cap0='metal', cap1='yellow')
TIP = curve(1.12); BC = TIP - Vector((0, 0, .50))
P = part('FishingLine')   # 던질 때는 숨기고 게임의 찌·줄로 바꾼다
loft(P, tube([TIP, BC + Vector((0, 0, .05))], [.004, .004], 4), ['white'], G)
bobber(P, BC, .056, (0, 0, 1), G, 0, n=8)
hk = [BC + Vector((x, 0, z)) for x, z in ((0, -.045), (0, -.12), (.012, -.150), (.040, -.155), (.055, -.125))]
loft(P, tube(hk, [.008, .008, .008, .008, .003], 4, Vector((0, 1, 0))), ['metal'] * 4, G, cap1='metal')

# ================= 텍스처 굽기: 각 면의 3D 위치로 색을 계산 =================
filled = np.zeros((AT, AT), bool)
for P in PARTS:
    for fi, fn in P.bake:
        p = [P.v[i] for i in P.f[fi]]; uv = [Vector(u) for u in P.uv[fi]]
        nu = int(max((uv[1] - uv[0]).length, (uv[2] - uv[3]).length) * 1.6) + 2; nv = int(max((uv[3] - uv[0]).length, (uv[2] - uv[1]).length) * 1.6) + 2
        for a in range(nu + 1):
            for b in range(nv + 1):
                s, t = a / nu, b / nv
                bl = lambda q: (q[0] * (1 - s) + q[1] * s) * (1 - t) + (q[3] * (1 - s) + q[2] * s) * t
                u = bl(uv); x, y = min(AT - 1, int(u.x)), min(AT - 1, int(u.y))
                atlas[y, x] = rgb(fn(bl(p))); filled[y, x] = True
for _ in range(4):  # 섬 가장자리 여백
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        src = np.roll(filled, (dy, dx), (0, 1)); m = src & ~filled; m[476:] = False
        atlas[m] = np.roll(atlas, (dy, dx), (0, 1))[m]; filled |= m
img = Image.fromarray(atlas)
x, y, w, h = RECT['eye']; K = 4
e = Image.new('RGB', (w * K, h * K), COL['white']); d = ImageDraw.Draw(e)
el = lambda d, cx, cy, rx, ry, c: d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=c)
el(d, 210, 200, 84, 98, '#2c3550'); el(d, 236, 152, 26, 30, '#ffffff')
img.paste(e.resize((w, h), Image.LANCZOS), (x, y)); img.save(TEX, optimize=True)

# 표정 시트: 기본 행복 놀람 / 결의 졸림 깜빡임
CELL = 256; S = 4; sheet = Image.new('RGB', (CELL * 3, CELL * 2), COL['skin'])
def face_cell(kind):
    im = Image.new('RGB', (CELL * S, CELL * S), COL['skin']); d = ImageDraw.Draw(im); u = CELL * S / .92
    X = lambda x: (.5 + x / .92) * CELL * S
    Z = lambda z: (.5 - (z - 1.32) / .92) * CELL * S
    ink, W = '#33262b', int(.017 * u)
    for sx in (1, -1):
        el(d, X(sx * .275), Z(1.225), .056 * u, .036 * u, '#ffb3ae')
        ex, ez = X(sx * .180), Z(1.315)
        arc = lambda cx, cy, rx, ry, a, b, w=W: d.arc([cx - rx, cy - ry, cx + rx, cy + ry], a, b, ink, w)
        if kind in ('default', 'surprised', 'determined'):
            ry = .078 if kind != 'determined' else .066
            el(d, ex, ez, .040 * u, ry * u, ink); el(d, ex - .010 * u, ez - .036 * u, .013 * u, .018 * u, '#ffffff')
        if kind == 'determined': d.line([X(sx * .115), Z(1.385), X(sx * .245), Z(1.425)], ink, int(.022 * u))
        if kind == 'happy': arc(ex, ez + .02 * u, .052 * u, .050 * u, 180, 360)
        if kind == 'sleepy': arc(ex, ez - .02 * u, .052 * u, .030 * u, 10, 170)
        if kind == 'blink': arc(ex, ez - .012 * u, .046 * u, .022 * u, 10, 170)
    mx, mz = X(0), Z(1.195)
    if kind in ('default', 'blink'): d.arc([mx - .042 * u, mz - .035 * u, mx + .042 * u, mz + .028 * u], 15, 165, ink, int(.012 * u))
    if kind == 'determined': d.arc([mx - .05 * u, mz - .025 * u, mx + .05 * u, mz + .025 * u], 20, 150, ink, int(.013 * u))
    if kind == 'happy':
        d.pieslice([mx - .062 * u, mz - .075 * u, mx + .062 * u, mz + .068 * u], 0, 180, '#8a3036'); el(d, mx, mz + .040 * u, .032 * u, .020 * u, '#f0787a')
    if kind == 'surprised': el(d, mx, mz + .005 * u, .026 * u, .036 * u, '#8a3036')
    if kind == 'sleepy':
        el(d, mx, mz, .020 * u, .014 * u, '#8a3036'); el(d, mx + .045 * u, mz + .030 * u, .016 * u, .024 * u, '#8fd0f5')
    return im.resize((CELL, CELL), Image.LANCZOS)
for i, k in enumerate(['default', 'happy', 'surprised', 'determined', 'sleepy', 'blink']):
    sheet.paste(face_cell(k), ((i % 3) * CELL, (i // 3) * CELL))
sheet.save(FACE, optimize=True)

# ================= 재질 / 뼈대 / 오브젝트 =================
def tex_mat(name, path):
    m = bpy.data.materials.new(name); m.use_backface_culling = True
    nt = m.node_tree; b = nt.nodes.get('Principled BSDF'); t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(path); t.image.pack(); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .75; return m
MATS = [tex_mat('M_Nakssi', TEX), tex_mat('M_NakssiFace', FACE)]

arm = bpy.data.armatures.new('NakssiRig'); rig = bpy.data.objects.new('NakssiRig', arm)
bpy.context.scene.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
def bone(name, head, tail, parent=None):
    b = arm.edit_bones.new(name); b.head, b.tail = head, tail
    if parent: b.parent = arm.edit_bones[parent]
bone('Root', (0, 0, 0), (0, 0, .2)); bone('Body', (0, 0, .46), (0, 0, .96), 'Root'); bone('Head', (0, 0, .97), (0, 0, 1.9), 'Body')
bone('Bobber', on_hood(BOB_AX) - Vector((0, .02, .02)), BOB_C, 'Head'); bone('Pouch', (.30, -.30, .74), (.275, -.35, .55), 'Body')
for sx, s in ((1, 'L'), (-1, 'R')):
    bone('UpperArm.' + s, (sx * .185, 0, .875), (sx * .346, -.010, .772), 'Body')
    bone('LowerArm.' + s, (sx * .346, -.010, .772), (sx * .57, -.03, .60), 'UpperArm.' + s)
    bone('Leg.' + s, (sx * .205, 0, .47), (sx * .205, 0, .365), 'Root'); bone('Foot.' + s, (sx * .205, 0, .365), (sx * .205, 0, .05), 'Leg.' + s)
    bone('Fin.' + s, (sx * .545, .10, 1.335), (sx * .78, .27, 1.335), 'Head')
bone('Rod', GRIP, GRIP + RD * .3, 'LowerArm.R')
bpy.ops.object.mode_set(mode='OBJECT')

OBJ = []; report = {}; OPEN_OK = {'Hood', 'Head', 'Hair', 'HoodEye.L', 'HoodEye.R', 'Poncho', 'Arm.L', 'Arm.R', 'Leg.L', 'Leg.R', 'Boot.L', 'Boot.R',
                                 'Strap', 'Drawstrings', 'BobberOrnament', 'FishingRod', 'FishingLine', 'EarFin.L', 'EarFin.R', 'DorsalFin', 'FishPouch'}
for P in PARTS:
    me = bpy.data.meshes.new(P.name); me.from_pydata(P.v, [], P.f)
    uvl = me.uv_layers.new(name='UVMap')
    for poly, uvs, mt in zip(me.polygons, P.uv, P.mat):
        poly.use_smooth = True; poly.material_index = mt
        for li, u in zip(poly.loop_indices, uvs):
            uvl.data[li].uv = (u[1] / 3, .5 + (1 - u[2]) / 2) if u[0] == 'face' else (u[0] / AT, 1 - u[1] / AT)
    for m in (MATS if P.name == 'Head' else MATS[:1]): me.materials.append(m)
    ob = bpy.data.objects.new(P.name, me); bpy.context.scene.collection.objects.link(ob); OBJ.append(ob)
    # 법선: 덩어리(섬)마다 바깥을 향하게. 열린 판은 기준점 반대쪽을 향하게.
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ref = {'Hair': FC, 'Head': FC, 'Strap': Vector((0, 0, .755)), 'Poncho': Vector((0, 0, .7)), 'HoodEye.L': HC, 'HoodEye.R': HC}.get(P.name)
    if ref is not None:
        seen = set()
        for f0 in bm.faces:
            if f0 in seen: continue
            isl, st = [], [f0]; seen.add(f0)
            while st:
                f = st.pop(); isl.append(f)
                for e in f.edges:
                    for g in e.link_faces:
                        if g not in seen: seen.add(g); st.append(g)
            if sum((f.calc_center_median() - ref).dot(f.normal) * f.calc_area() for f in isl) < 0: bmesh.ops.reverse_faces(bm, faces=isl)
    elif P.name == 'Hood' or P.name[:3] in ('Arm', 'Leg'):
        pass
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    report[P.name] = dict(quads=sum(len(f.verts) == 4 for f in bm.faces), non_quads=sum(len(f.verts) != 4 for f in bm.faces), tris=tris,
        bad_edges=sum(len(e.link_faces) > 2 or not e.link_faces for e in bm.edges), open_edges=sum(len(e.link_faces) == 1 for e in bm.edges),
        flipped=sum(len(e.link_faces) == 2 and not e.is_contiguous for e in bm.edges), zero_area=sum(f.calc_area() < 1e-7 for f in bm.faces),
        max_valence=max(len(v.link_edges) for v in bm.verts))
    bm.to_mesh(me); bm.free()
    for i, w in enumerate(P.w):
        for k, x in w.items():
            (ob.vertex_groups.get(k) or ob.vertex_groups.new(name=k)).add([i], x, 'REPLACE')
    ob.parent = rig; md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = rig
tot = dict(quads=sum(r['quads'] for r in report.values()), tris=sum(r['tris'] for r in report.values()), verts=sum(len(P.v) for P in PARTS))
for k, r in report.items(): print(f'{k:15}', r)
print('TOTAL', tot)
json.dump(dict(total=tot, parts=report), open(os.path.join(ART, 'export', 'nakssi_topology.json'), 'w'), indent=1)
assert all(r['non_quads'] == r['bad_edges'] == r['flipped'] == r['zero_area'] == 0 for r in report.values()), '토폴로지 오류'
assert 2000 <= tot['tris'] <= 4000, tot

# ================= 저장 / 내보내기 =================
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.object.select_all(action='DESELECT')
for o in OBJ + [rig]: o.select_set(True)
E = os.path.join(ART, 'export')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ART, 'blender', 'nakssi.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(E, 'nakssi.glb'), export_format='GLB', use_selection=True, export_yup=True, export_animations=False)
bpy.ops.export_scene.fbx(filepath=os.path.join(E, 'nakssi.fbx'), use_selection=True, apply_scale_options='FBX_SCALE_ALL', axis_forward='-Z', axis_up='Y',
                         object_types={'MESH', 'ARMATURE'}, add_leaf_bones=False, path_mode='COPY', embed_textures=True, bake_anim=False)

# ================= 미리보기: 4면도 + 와이어프레임 =================
if '--no-render' in sys.argv: sys.exit()
sc = bpy.context.scene
w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (.86, .88, .95, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = .75
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); sc.collection.objects.link(cam); sc.camera = cam
sl = bpy.data.objects.new('Key', bpy.data.lights.new('Key', 'SUN')); sl.data.energy = 2.6; sl.data.angle = .3; sc.collection.objects.link(sl)
setup_cycles(samples=int(os.environ.get('SAMPLES', 12)), res=(520, 640), standard=True)
def shot(name, az, el=6, ortho=2.75, tgt=(0, 0, 1.12)):
    a, e = math.radians(az), math.radians(el); d = Vector((sin(a) * cos(e), -cos(a) * cos(e), sin(e))); t = Vector(tgt)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = ortho; cam.location = t + d * 8; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    a += -.6; k = Vector((sin(a) * .8, -cos(a) * .8, .75)); sl.rotation_euler = (-k).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(TMP, name + '.png'); bpy.ops.render.render(write_still=True); return Image.open(sc.render.filepath).convert('RGB')
TMP = os.environ.get('TMP_RENDER', '/tmp/nakssi'); os.makedirs(TMP, exist_ok=True)
AZ = [(-28, 8), (0, 3), (-90, 3), (180, 3), (90, 3)]
row1 = [shot(f'c{i}', a, e) for i, (a, e) in enumerate(AZ)]
grey = bpy.data.materials.new('Grey'); grey.use_nodes = True; grey.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.72, .74, .78, 1)
ink = bpy.data.materials.new('Ink'); ink.use_nodes = True; ink.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.02, .04, .10, 1)
for o in OBJ:
    c = o.copy(); c.data = o.data.copy(); sc.collection.objects.link(c); c.modifiers.clear()
    for dd in (c.data, o.data):
        dd.materials.clear()
    c.data.materials.append(ink); o.data.materials.append(grey)
    for f in c.data.polygons: f.material_index = 0
    for f in o.data.polygons: f.material_index = 0
    wm = c.modifiers.new('W', 'WIREFRAME'); wm.thickness = .0055; wm.use_even_offset = False; wm.use_boundary = True; wm.offset = 0
row2 = [shot(f'w{i}', a, e) for i, (a, e) in enumerate(AZ)]
W, Hh = row1[0].size; out = Image.new('RGB', (W * 5, Hh * 2))
for i, (a, b) in enumerate(zip(row1, row2)): out.paste(a, (W * i, 0)); out.paste(b, (W * i, Hh))
os.makedirs(os.path.join(ART, 'preview'), exist_ok=True); out.save(os.path.join(ART, 'preview', 'nakssi_preview.png'), optimize=True)
print('DONE nakssi')
