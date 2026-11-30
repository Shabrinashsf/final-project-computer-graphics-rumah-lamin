#!/usr/bin/env python3
"""Generate a 3x3 shingle prototype with non-overlapping visible solid geometry.

The prototype does NOT regenerate the production roof. It clips the covered part of
lower courses against the footprints of upper courses, leaves small controlled seams,
adds a dark continuous backing board, and exports 9 independently selectable watertight
shingle meshes in a GLB. Requires: Pillow, Shapely.
"""
from __future__ import annotations
import json, math, struct
from pathlib import Path
from typing import Iterable

from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon, MultiPolygon, GeometryCollection, Point, box
from shapely import constrained_delaunay_triangles
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
TEX_DIR = ROOT / 'resource' / 'roof' / 'sirap_ulin_sample_textures'
OUT_DIR = ROOT / 'resource' / 'roof'
GLB_OUT = OUT_DIR / 'sirap_overlap_safe_3x3_18mm.glb'
PREVIEW_OUT = ROOT / 'docs' / 'design' / 'images' / 'sirap_overlap_safe_3x3_18mm.png'
REPORT_OUT = ROOT / 'docs' / 'design' / 'sirap_overlap_safe_test_18mm.md'

TILE_W = 0.76
TILE_L = 0.62
SCALLOP_DEPTH = 0.105
SCALLOP_SHOULDER = 0.075
ROW_STEP = 0.36
COLUMN_PITCH = 0.765          # tile width + 5 mm controlled backing reveal
ROW_NORMAL_STEP = 0.0015      # 1.5 mm course reveal; no stacked 45 mm solids
TILE_THICKNESS = 0.018        # 18 mm prototype thickness (0.018 m)
BEVEL_WIDTH = 0.0018          # 1.8 mm physical chamfer at exposed edges
BACKING_THICKNESS = 0.010
BACKING_GAP = 0.002
COVER_CLEARANCE = 0.0015      # 1.5 mm gap between clipped lower course and upper course
WOOD_MATERIALS = [
    ('Ulin_Cokelat_Natural', TEX_DIR / 'sirap_ulin_sample_01.png'),
    ('Ulin_Cokelat_Hangat', TEX_DIR / 'sirap_ulin_sample_02.png'),
    ('Ulin_Cokelat_Tua', TEX_DIR / 'sirap_ulin_sample_03.png'),
    ('Ulin_Cokelat_Madu', TEX_DIR / 'sirap_ulin_sample_04.png'),
]
BACKING_COLOR = [0.075, 0.038, 0.021, 1.0]

# Roof plane: local X runs along the eave; local Y runs upslope; local Z is the normal.
U = (1.0, 0.0, 0.0)
V = (0.0, 0.866025403784, 0.5)
N = (0.0, -0.5, 0.866025403784)


def add(a, b): return tuple(a[i] + b[i] for i in range(3))
def mul(a, s): return tuple(a[i] * s for i in range(3))
def dot(a, b): return sum(a[i] * b[i] for i in range(3))
def cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def norm(a):
    l = math.sqrt(dot(a, a))
    return tuple(x/l for x in a) if l else (0.0, 0.0, 0.0)


class Mesh:
    def __init__(self, name: str, material: int):
        self.name, self.material = name, material
        self.p: list[float] = []
        self.n: list[float] = []
        self.uv: list[float] = []
        self.idx: list[int] = []

    def tri(self, points, normals, uvs):
        base = len(self.p) // 3
        for p, n, uv in zip(points, normals, uvs):
            self.p.extend(p); self.n.extend(n); self.uv.extend(uv)
        self.idx.extend((base, base+1, base+2))

    def quad(self, points, normal, uvs):
        self.tri((points[0], points[1], points[2]), (normal,)*3, (uvs[0], uvs[1], uvs[2]))
        self.tri((points[0], points[2], points[3]), (normal,)*3, (uvs[0], uvs[2], uvs[3]))


def world_point(x: float, y: float, z: float):
    return add(add(mul(U, x), mul(V, y)), mul(N, z))


def catmull_rom(p0, p1, p2, p3, t):
    t2, t3 = t*t, t*t*t
    return tuple(0.5*((2*p1[k]) + (-p0[k]+p2[k])*t + (2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2 + (-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3) for k in range(2))


def tile_polygon(cx=0.0, cy=0.0):
    """Full shingle planform with a smooth, convex scallop on its exposed lower edge."""
    w = TILE_W
    anchors = [
        (-w/2, SCALLOP_SHOULDER),
        (-w*0.42, -0.005),
        (-w*0.24, -SCALLOP_DEPTH*0.72),
        (0.0, -SCALLOP_DEPTH),
        (w*0.24, -SCALLOP_DEPTH*0.72),
        (w*0.42, -0.005),
        (w/2, SCALLOP_SHOULDER),
    ]
    lower = []
    ext = [anchors[0], *anchors, anchors[-1]]
    for i in range(1, len(ext)-2):
        for j in range(5):
            lower.append(catmull_rom(ext[i-1], ext[i], ext[i+1], ext[i+2], j/5))
    lower.append(anchors[-1])
    # Close the scallop with vertical sides and a straight hidden top edge.
    pts = [(cx+x, cy+y) for x, y in lower]
    pts += [(cx+w/2, cy+TILE_L), (cx-w/2, cy+TILE_L)]
    poly = Polygon(pts)
    if not poly.is_valid:
        poly = poly.buffer(0)
    return poly


def iter_polygons(geom):
    if geom.is_empty:
        return
    if isinstance(geom, Polygon):
        yield geom
    elif isinstance(geom, (MultiPolygon, GeometryCollection)):
        for g in geom.geoms:
            yield from iter_polygons(g)


def uv_for(x, y, cx, cy):
    u = (x - cx) / TILE_W + 0.5
    v = (y - cy + SCALLOP_DEPTH) / (TILE_L + SCALLOP_DEPTH)
    return (max(0.005, min(0.995, u)), max(0.005, min(0.995, v)))


def append_solid_polygon(mesh: Mesh, poly: Polygon, zbase: float, thickness: float, uv_origin=(0.0, 0.0), use_tile_uv=True):
    """Closed extrusion with a small physical chamfer around the visible upper perimeter."""
    cx, cy = uv_origin
    top_z = zbase + thickness
    bevel = min(BEVEL_WIDTH, thickness * 0.25)
    eps_area = 1e-10

    def uv(p):
        return uv_for(p[0], p[1], cx, cy) if use_tile_uv else (0.5, 0.5)

    def triangles_inside(geom):
        for sub in iter_polygons(geom):
            for tri in constrained_delaunay_triangles(sub).geoms:
                if tri.area >= eps_area and sub.covers(tri):
                    coords = list(tri.exterior.coords)[:3]
                    signed = sum(coords[i][0]*coords[(i+1)%3][1] - coords[(i+1)%3][0]*coords[i][1] for i in range(3))
                    if signed < 0:
                        coords[1], coords[2] = coords[2], coords[1]
                    yield coords

    # Back cap: complete underside of this individually closed solid.
    for coords in triangles_inside(poly):
        rev = (coords[0], coords[2], coords[1])
        pts = [world_point(x, y, zbase) for x, y in rev]
        mesh.tri(pts, (mul(N, -1),)*3, [uv((x, y)) for x, y in rev])

    # The upper face is inset by the bevel width; the ring between the full outline and
    # this inset is triangulated into a true angled chamfer rather than a shading-only edge.
    inset = poly.buffer(-bevel, join_style='round') if bevel > 0 else poly
    if inset.is_empty:
        bevel = 0.0
        inset = poly
    wall_top_z = top_z - bevel

    # Vertical side walls connect the underside to the outside edge of the chamfer.
    rings = [(poly.exterior, False)] + [(r, True) for r in poly.interiors]
    for ring, is_hole in rings:
        coords = list(ring.coords)
        signed = sum(coords[i][0]*coords[i+1][1] - coords[i+1][0]*coords[i][1] for i in range(len(coords)-1))
        orient = 1.0 if signed > 0 else -1.0
        for i in range(len(coords)-1):
            a, b = coords[i], coords[i+1]
            dx, dy = b[0]-a[0], b[1]-a[1]
            if math.hypot(dx, dy) < 1e-8:
                continue
            side_local = norm((orient*dy, -orient*dx, 0.0))
            side_n = norm(add(add(mul(U, side_local[0]), mul(V, side_local[1])), mul(N, side_local[2])))
            a_back, b_back = world_point(a[0], a[1], zbase), world_point(b[0], b[1], zbase)
            a_top, b_top = world_point(a[0], a[1], wall_top_z), world_point(b[0], b[1], wall_top_z)
            uva, uvb = uv(a), uv(b)
            if orient > 0:
                pts = [a_back, b_back, b_top, a_top]
                side_uv = (uva, uvb, (uvb[0], uvb[1]+0.02), (uva[0], uva[1]+0.02))
            else:
                pts = [b_back, a_back, a_top, b_top]
                side_uv = (uvb, uva, (uva[0], uva[1]+0.02), (uvb[0], uvb[1]+0.02))
            mesh.quad(pts, side_n, side_uv)

    # Bevel ring: height rises smoothly from the original outline to the inset top face.
    if bevel > 0:
        bevel_ring = poly.difference(inset)
        for coords in triangles_inside(bevel_ring):
            pts = []
            for x, y in coords:
                dist = min(bevel, poly.boundary.distance(Point(x, y)))
                z = wall_top_z + dist
                pts.append(world_point(x, y, z))
            raw_n = cross(tuple(pts[1][k]-pts[0][k] for k in range(3)),
                          tuple(pts[2][k]-pts[0][k] for k in range(3)))
            face_n = norm(raw_n)
            # Top bevel normals must face outward from the wood surface.
            if dot(face_n, N) < 0:
                pts[1], pts[2] = pts[2], pts[1]
                coords[1], coords[2] = coords[2], coords[1]
                face_n = mul(face_n, -1)
            mesh.tri(pts, (face_n,)*3, [uv((x, y)) for x, y in coords])

    # Flat top cap inside the bevel.
    for coords in triangles_inside(inset):
        pts = [world_point(x, y, top_z) for x, y in coords]
        mesh.tri(pts, (N,)*3, [uv((x, y)) for x, y in coords])


def build_patch():
    # Three courses, three shingles each. Alternate courses shift half a pitch.
    base_rows = []
    centre_shift = 0.19125
    rows = [
        [-COLUMN_PITCH, 0.0, COLUMN_PITCH],
        [-COLUMN_PITCH + TILE_W*0.25, TILE_W*0.25, COLUMN_PITCH + TILE_W*0.25],
        [-COLUMN_PITCH, 0.0, COLUMN_PITCH],
    ]
    # Centre the combined patch after applying the quarter-width stagger.
    all_x = [x + centre_shift for row in rows for x in row]
    min_x = min(all_x) - TILE_W/2
    max_x = max(all_x) + TILE_W/2
    row_polys = []
    for r, xs in enumerate(rows):
        row = []
        y = r * ROW_STEP
        for c, x in enumerate(xs):
            xc = x + centre_shift
            row.append((r, c, xc, y, tile_polygon(xc, y)))
        row_polys.append(row)

    # A tile only retains the part visible below the next courses. Upper course footprints
    # are subtracted with a small clearance; they never share projected area with a lower tile.
    tiles = []
    for r, row in enumerate(row_polys):
        next_course = [item[4] for item in row_polys[r+1]] if r+1 < len(row_polys) else []
        cover = unary_union(next_course) if next_course else None
        for rr, c, xc, y, full in row:
            visible = full
            if cover is not None:
                visible = full.difference(cover.buffer(COVER_CLEARANCE, join_style='round'))
            # Slightly keep the footprint away from same-course neighbours to ensure a
            # controlled dark reveal rather than touching or intersecting solid edges.
            same_row = [item[4] for item in row if item[1] != c]
            if same_row:
                visible = visible.difference(unary_union(same_row).buffer(0.001, join_style='round'))
            parts = [p for p in iter_polygons(visible) if p.area > 0.0005]
            if not parts:
                raise RuntimeError(f'No visible area for tile row={r}, col={c}')
            tiles.append({'row': r, 'col': c, 'cx': xc, 'cy': y, 'full': full, 'visible': parts})

    # Backing board is below the shingle backs and visible only through deliberate seams.
    all_shapes = [p for tile in tiles for p in tile['visible']]
    min_y = -SCALLOP_DEPTH - 0.02
    max_y = 2*ROW_STEP + TILE_L + 0.02
    board = box(min_x-0.025, min_y, max_x+0.025, max_y)
    return tiles, board, (min_x, max_x, min_y, max_y)


def mesh_bounds(mesh):
    p = mesh.p
    return ([min(p[0::3]), min(p[1::3]), min(p[2::3])],
            [max(p[0::3]), max(p[1::3]), max(p[2::3])])


def write_glb(path: Path, meshes: list[Mesh]):
    blob = bytearray(); views=[]; accessors=[]; gltf_meshes=[]; nodes=[]
    def add_blob(data: bytes, target=None):
        while len(blob)%4: blob.append(0)
        off=len(blob); blob.extend(data)
        v={'buffer':0,'byteOffset':off,'byteLength':len(data)}
        if target: v['target']=target
        views.append(v); return len(views)-1
    def accessor(data, fmt, typ, count, target=None, bounds=None):
        raw=struct.pack('<'+fmt*len(data), *data)
        vi=add_blob(raw,target)
        a={'bufferView':vi,'componentType':5126 if fmt=='f' else 5125,'count':count,'type':typ}
        if bounds: a['min'],a['max']=bounds
        accessors.append(a); return len(accessors)-1

    texture_paths=[p for _,p in WOOD_MATERIALS]
    images=[]
    for i,p in enumerate(texture_paths):
        if not p.exists(): raise FileNotFoundError(p)
        iv=add_blob(p.read_bytes())
        images.append({'name':f'Ulin wood grain {i+1}','bufferView':iv,'mimeType':'image/png'})

    for mesh in meshes:
        if not mesh.idx: continue
        pos=accessor(mesh.p,'f','VEC3',len(mesh.p)//3,34962,mesh_bounds(mesh))
        nor=accessor(mesh.n,'f','VEC3',len(mesh.n)//3,34962)
        uv=accessor(mesh.uv,'f','VEC2',len(mesh.uv)//2,34962)
        ind=accessor(mesh.idx,'I','SCALAR',len(mesh.idx),34963)
        mi=mesh.material
        gltf_meshes.append({'name':mesh.name,'primitives':[{'attributes':{'POSITION':pos,'NORMAL':nor,'TEXCOORD_0':uv},'indices':ind,'material':mi}]})
        nodes.append({'name':mesh.name,'mesh':len(gltf_meshes)-1})

    materials=[]
    for i,(name,_) in enumerate(WOOD_MATERIALS):
        materials.append({'name':name,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],
                          'baseColorTexture':{'index':i},'metallicFactor':0.0,'roughnessFactor':0.87}})
    materials.append({'name':'Dark timber backing','pbrMetallicRoughness':{'baseColorFactor':BACKING_COLOR,
                      'metallicFactor':0.0,'roughnessFactor':0.92}})
    gltf={'asset':{'version':'2.0','generator':'Rumah Lamin overlap-safe 3x3 shingle prototype — 18 mm'},
          'scene':0,'scenes':[{'name':'Overlap-safe 3x3 shingle patch','nodes':list(range(len(nodes)))}],
          'nodes':nodes,'meshes':gltf_meshes,'materials':materials,'images':images,
          'textures':[{'sampler':0,'source':i} for i in range(len(images))],
          'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],
          'accessors':accessors,'bufferViews':views,'buffers':[{'byteLength':len(blob)}]}
    jb=json.dumps(gltf,separators=(',',':')).encode('utf8')
    while len(jb)%4: jb+=b' '
    while len(blob)%4: blob.append(0)
    total=12+8+len(jb)+8+len(blob)
    out=bytearray(struct.pack('<III',0x46546C67,2,total))
    out.extend(struct.pack('<II',len(jb),0x4E4F534A)); out.extend(jb)
    out.extend(struct.pack('<II',len(blob),0x004E4942)); out.extend(blob)
    path.parent.mkdir(parents=True,exist_ok=True); path.write_bytes(out)
    return len(out)


def project(x,y,z,cx,cy,scale):
    return (cx+scale*(x+0.42*y), cy+scale*(0.18*x-0.68*y-0.70*z))


def make_preview(tiles, board_bounds, meshes):
    W,H=1700,1320
    canvas=Image.new('RGB',(W,H),(35,25,19))
    draw=ImageDraw.Draw(canvas)
    try:
        title=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',38)
        sub=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',21)
        label=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',18)
    except OSError:
        title=sub=label=ImageFont.load_default()
    draw.text((62,42),'SIRAP ULIN 3D — PROTOTIPE 18 mm (3 × 3)',font=title,fill=(246,232,211))
    draw.text((64,98),'Area tertutup dipotong dari sirap bawah • celah terkontrol • backing kayu gelap',font=sub,fill=(207,183,154))

    scale=470.0; cx=850.0; cy=1040.0
    minx,maxx,miny,maxy=board_bounds
    board_corners=[(minx,miny),(maxx,miny),(maxx,maxy),(minx,maxy)]
    bp=[project(x,y,-0.004,cx,cy,scale) for x,y in board_corners]
    draw.polygon(bp,fill=(66,43,29),outline=(116,81,52),width=4)

    for tile in tiles:
        r,c,xc,y=tile['row'],tile['col'],tile['cx'],tile['cy']
        tex_path=WOOD_MATERIALS[(r*2+c)%4][1]
        tex=Image.open(tex_path).convert('RGB')
        ztop=r*ROW_NORMAL_STEP+TILE_THICKNESS
        origin=project(xc,y,ztop,cx,cy,scale)
        # Affine inverse from screen space to the local tile UV coordinates.
        # screen dx/s = u + .42v; dy/s = .18u - .68v
        # inverse: u=.8994dx+.5559dy; v=.2382dx-1.3235dy
        det=(1*(-0.68)-0.42*0.18)
        inv00=(-0.68)/det; inv01=(-0.42)/det
        inv10=(-0.18)/det; inv11=(1.0)/det
        a=512*inv00/(scale*TILE_W)
        b=512*inv01/(scale*TILE_W)
        cc=512*(0.5-(inv00*origin[0]+inv01*origin[1])/(scale*TILE_W))
        d=512*inv10/(scale*(TILE_L+SCALLOP_DEPTH))
        e=512*inv11/(scale*(TILE_L+SCALLOP_DEPTH))
        f=512*(SCALLOP_DEPTH/(TILE_L+SCALLOP_DEPTH)-(inv10*origin[0]+inv11*origin[1])/(scale*(TILE_L+SCALLOP_DEPTH)))
        transformed=tex.transform((W,H),Image.Transform.AFFINE,(a,b,cc,d,e,f),resample=Image.Resampling.BICUBIC)
        mask=Image.new('L',(W,H),0); md=ImageDraw.Draw(mask)
        for poly in tile['visible']:
            ext=list(poly.exterior.coords)
            scr=[project(x,yy,r*ROW_NORMAL_STEP+TILE_THICKNESS,cx,cy,scale) for x,yy in ext]
            md.polygon(scr,fill=255)
        canvas.paste(transformed,(0,0),mask)
        # Outline visible cut edges and scallop edge to show actual physical separation.
        for poly in tile['visible']:
            ext=list(poly.exterior.coords)
            scr=[project(x,yy,r*ROW_NORMAL_STEP+TILE_THICKNESS,cx,cy,scale) for x,yy in ext]
            draw.line(scr+[scr[0]],fill=(75,47,29),width=3,joint='curve')
            # brighter exposed lower scallop edge
            lower=[p for p in ext if p[1] < y+0.10]
            if len(lower)>=2:
                lower_scr=[project(x,yy,r*ROW_NORMAL_STEP+TILE_THICKNESS,cx,cy,scale) for x,yy in lower]
                draw.line(lower_scr,fill=(180,126,81),width=3,joint='curve')
    draw.text((64,1240),'9 keping solid • tebal 18 mm • bevel 1,8 mm • backing menutup celah',font=label,fill=(203,178,147))
    PREVIEW_OUT.parent.mkdir(parents=True,exist_ok=True)
    canvas.save(PREVIEW_OUT,optimize=True)


def main():
    tiles, board, bounds = build_patch()
    meshes=[]
    # Build nine independent tile meshes. The lower courses are clipped to the immediately following course's
    # projected footprints, so the solids do not interpenetrate.
    for t in tiles:
        r,c,xc,y=t['row'],t['col'],t['cx'],t['cy']
        mat=(r*2+c)%4
        m=Mesh(f'SIRAP_R{r+1}_C{c+1}_ULIN_{mat+1}',mat)
        for poly in t['visible']:
            append_solid_polygon(m,poly,r*ROW_NORMAL_STEP,TILE_THICKNESS,(xc,y),True)
        meshes.append(m)

    backing=Mesh('BACKING_PAPAN_DASAR',4)
    # Board extruded as a single closed piece below the roof plane.
    append_solid_polygon(backing,board,-BACKING_GAP-BACKING_THICKNESS,BACKING_THICKNESS,(0,0),False)
    meshes.append(backing)

    # Geometric no-overlap assertion on all visible planforms.
    visible_records=[]
    for t in tiles:
        for p in t['visible']:
            visible_records.append((t['row'],t['col'],p))
    max_intersection=0.0; worst=None
    for i in range(len(visible_records)):
        for j in range(i+1,len(visible_records)):
            ra,ca,a=visible_records[i]; rb,cb,b=visible_records[j]
            inter=a.intersection(b).area
            if inter>max_intersection:
                max_intersection=inter; worst=((ra,ca),(rb,cb))
    if max_intersection>1e-9:
        raise RuntimeError(f'Visible tile footprints overlap: {max_intersection} m² between {worst}')

    size=write_glb(GLB_OUT,meshes)
    make_preview(tiles,bounds,meshes)

    # Mesh-level validation through trimesh (optional dependency for the report only).
    # GLTF splits vertices at hard-normal/UV seams; weld positions only for topology checks.
    watertight='not_checked'
    try:
        import trimesh
        scene=trimesh.load(GLB_OUT,force='scene',process=False)
        vals=[]
        for name,geom in scene.geometry.items():
            position_to_index={}; welded_vertices=[]; remap=[]
            for vertex in geom.vertices:
                key=tuple(round(float(v),7) for v in vertex)
                if key not in position_to_index:
                    position_to_index[key]=len(welded_vertices)
                    welded_vertices.append(key)
                remap.append(position_to_index[key])
            welded_faces=[[remap[int(i)] for i in face] for face in geom.faces]
            welded=trimesh.Trimesh(vertices=welded_vertices,faces=welded_faces,process=False)
            vals.append((name,bool(welded.is_watertight),bool(welded.is_winding_consistent),int(len(welded.faces))))
        watertight=vals
        if not all(v[1] and v[2] for v in vals):
            raise RuntimeError('At least one mesh is not watertight or has inconsistent winding after positional welding.')
    except Exception as exc:
        watertight=f'FAILED or not_checked ({type(exc).__name__}: {exc})'

    report=(
        '# Prototipe Sirap 3D — susunan 3 × 3\n\n'
        '## Model\n'
        f'- File GLB: `{GLB_OUT.relative_to(ROOT)}` ({size:,} bytes)\n'
        '- 9 keping sirap solid yang dapat dipilih terpisah; 1 mesh backing di bawahnya.\n'
        '- Geometri atap miring 30° untuk uji susunan.\n'
        f'- Ukuran nominal keping: {TILE_W:.3f} × {TILE_L:.3f} m.\n'
        f'- Tebal sirap: {TILE_THICKNESS*1000:.0f} mm ({TILE_THICKNESS:.3f} m); jarak kursus: {ROW_STEP:.3f} m.\n'
        f'- Jarak antar-kolom: {COLUMN_PITCH:.3f} m; reveal samping nominal {COLUMN_PITCH-TILE_W:.3f} m.\n'
        f'- Clearance potongan antar-kursus: {COVER_CLEARANCE*1000:.1f} mm.\n'
        f'- Pergeseran normal per kursus: {ROW_NORMAL_STEP*1000:.1f} mm.\n\n'
        '## Pemeriksaan interseksi footprint\n'
        f'- Luas interseksi maksimum pasangan area sirap terlihat: {max_intersection:.12f} m².\n'
        '- Status: **PASS** jika nilai maksimum ≤ 1e-9 m².\n'
        '- Bagian sirap bawah yang tertutup kursus berikutnya dipotong, bukan dibiarkan berada di dalam volume sirap atas.\n'
        '- Sambungan dan celah kecil ditutup secara visual oleh backing kayu gelap yang terletak di bawah sirap.\n\n'
        '## Pemeriksaan mesh\n'
        f'- Trimesh watertight / winding (vertex posisi disatukan untuk validasi topologi, UV/normal tetap terpisah di GLB): `{watertight}`\n\n'
        '## Batas prototipe\n'
        '- Ini hanya patch uji 3 × 3, bukan regenerasi atap penuh.\n'
        f'- Bevel fisik: {BEVEL_WIDTH*1000:.1f} mm pada perimeter atas tiap sirap.\n'
        '- Tidak mengubah tekstur yang disetujui; memakai empat tekstur Ulin yang sama.\n'
        '- Jika visualnya disetujui, metode clipping ini dapat dipindahkan ke generator produksi dan diterapkan ke seluruh roof slope.\n'
    )
    REPORT_OUT.parent.mkdir(parents=True,exist_ok=True); REPORT_OUT.write_text(report,encoding='utf8')
    print(f'Created GLB: {GLB_OUT} ({size:,} bytes)')
    print(f'Created preview: {PREVIEW_OUT}')
    print(f'Max visible plan overlap: {max_intersection:.12f} m²')
    print(f'Watertight report: {watertight}')

if __name__=='__main__':
    main()
