"""Blender 공용 헬퍼 (Blender 5.x / bpy 모듈)."""
import bpy, bmesh


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hex_rgba(h, a=1.0):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, a)


def make_mat(name, color, rough=0.8, alpha=1.0, emission=False):
    """평면 색상 머티리얼. emission=True면 조명과 무관하게 색이 그대로 나옴(2D 렌더용)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    rgba = hex_rgba(color, alpha) if isinstance(color, str) else color
    if emission:
        em = nt.nodes.new('ShaderNodeEmission')
        em.inputs['Color'].default_value = rgba
        if alpha < 1.0:
            tr = nt.nodes.new('ShaderNodeBsdfTransparent')
            mix = nt.nodes.new('ShaderNodeMixShader')
            mix.inputs['Fac'].default_value = alpha
            nt.links.new(tr.outputs[0], mix.inputs[1])
            nt.links.new(em.outputs[0], mix.inputs[2])
            nt.links.new(mix.outputs[0], out.inputs['Surface'])
        else:
            nt.links.new(em.outputs[0], out.inputs['Surface'])
    else:
        bs = nt.nodes.new('ShaderNodeBsdfPrincipled')
        bs.inputs['Base Color'].default_value = rgba
        bs.inputs['Roughness'].default_value = rough
        bs.inputs['Alpha'].default_value = alpha
        nt.links.new(bs.outputs[0], out.inputs['Surface'])
    m.diffuse_color = rgba  # 뷰포트/FBX 기본색
    return m


def mesh_obj(name, verts, faces, mat=None, coll=None, location=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    ob.location = location
    (coll or bpy.context.scene.collection).objects.link(ob)
    if mat:
        me.materials.append(mat)
    return ob


def box(name, size, location, mat=None, coll=None, rot=(0, 0, 0)):
    sx, sy, sz = (s / 2 for s in size)
    v = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
         (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = mesh_obj(name, v, f, mat, coll, location)
    ob.rotation_euler = rot
    return ob


def bm_obj(name, bm, mat=None, coll=None, location=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.location = location
    (coll or bpy.context.scene.collection).objects.link(ob)
    if mat:
        me.materials.append(mat)
    return ob


def new_coll(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def setup_cycles(samples=32, res=(1600, 900), transparent=False, standard=False):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = samples > 8
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    if standard:
        sc.view_settings.view_transform = 'Standard'
