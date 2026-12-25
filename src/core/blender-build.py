# Talby's own fixed Blender script (CAT-A549). It reads numbers from a JSON file and builds shapes; nothing from the AI is ever run as code.
import json, math, sys
import bpy, bmesh
from mathutils import Vector

def outline(w, d, r, steps=16):
    r = max(0.0, min(r, w / 2 - 0.01, d / 2 - 0.01))
    if r <= 0.01:
        return [(-w/2, -d/2), (w/2, -d/2), (w/2, d/2), (-w/2, d/2)]
    pts = []
    for cx, cy, a0 in ((w/2-r, -d/2+r, -90), (w/2-r, d/2-r, 0), (-w/2+r, d/2-r, 90), (-w/2+r, -d/2+r, 180)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def mesh_of(part):
    w, d, h = part['size']
    bm = bmesh.new()
    if part['shape'] == 'sphere':
        bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=0.5)
        bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    else:
        if part['shape'] == 'cylinder':
            pts = [(w/2*math.cos(2*math.pi*i/64), d/2*math.sin(2*math.pi*i/64)) for i in range(64)]
        else:
            pts = outline(w, d, part.get('corner', 0))
        low = [bm.verts.new((x, y, -h/2)) for x, y in pts]
        high = [bm.verts.new((x, y, h/2)) for x, y in pts]
        bm.faces.new(low[::-1]); bm.faces.new(high)
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            bm.faces.new((low[i], low[j], high[j], high[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new('part'); bm.to_mesh(mesh); bm.free()
    return mesh

def build(spec):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 0.001
    scene.unit_settings.length_unit = 'MILLIMETERS'
    body = None
    for n, part in enumerate(spec['parts']):
        o = bpy.data.objects.new(spec['name'] if body is None else 'part%d' % n, mesh_of(part))
        o.location = part['at']
        scene.collection.objects.link(o)
        if body is None:
            body = o
            continue
        m = body.modifiers.new('join', 'BOOLEAN')
        m.operation = 'DIFFERENCE' if part['op'] == 'cut' else 'UNION'
        m.solver = 'EXACT'; m.object = o
        bpy.context.view_layer.objects.active = body
        with bpy.context.temp_override(object=body, active_object=body):
            bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.data.objects.remove(o, do_unlink=True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    return body

def frame():
    for window in bpy.context.window_manager.windows:
        for area in window.screen.areas:
            if area.type != 'VIEW_3D':
                continue
            area.spaces.active.clip_end = 100000
            region = next(r for r in area.regions if r.type == 'WINDOW')
            with bpy.context.temp_override(window=window, area=area, region=region):
                bpy.ops.view3d.view_selected()
    return None

with open(sys.argv[sys.argv.index('--') + 1], encoding='utf-8') as f:
    build(json.load(f))
if not bpy.app.background:
    bpy.app.timers.register(frame, first_interval=0.5)
