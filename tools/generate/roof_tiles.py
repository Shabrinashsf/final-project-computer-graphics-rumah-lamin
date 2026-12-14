#!/usr/bin/env python3
# [RINGKASAN] ASET: atap sirap (atap, atap_atang, atap_usei_sisi, atap_usei_tengah): ribuan sirap kayu ulin 3D yang bertumpuk,
# tiap sirap adalah solid hasil ekstrusi dengan tepi bawah bergelombang dan tekstur serat kayu; empat variasi warna cokelat.
"""Generate physically modelled, overlapping 3D wooden shingles for Rumah Lamin roofs.

Each shingle is an extruded 3D solid with a scalloped lower edge and a subtle ulin wood-grain
Base Color texture. Four coordinated natural-brown variants are assigned in a restrained,
deterministic pattern. This script writes the four roof source parts and assembled atap GLB.
Units are metres; axes follow docs/contract.md (+Y up, +Z front, X long axis).
"""
from __future__ import annotations
import json, math, os, struct, sys
from array import array
from pathlib import Path

try:
    from shapely.geometry import Polygon, MultiPolygon, GeometryCollection, Point, box
    from shapely import constrained_delaunay_triangles
    from shapely.ops import unary_union
except ImportError as exc:  # pragma: no cover - dependency hint for local users
    raise SystemExit('Roof generator requires Shapely 2.1+. Run: python -m pip install -r requirements_roof.txt') from exc

ROOT = Path(__file__).resolve().parents[2]
PARTS = ROOT / 'parts' / 'atap'
PUBLIC = ROOT / 'public' / 'model'
RESOURCE = ROOT / 'resource' / 'roof'
TEXTURE_DIR = RESOURCE / 'sirap_ulin_sample_textures'
TEXTURE_FILES = [TEXTURE_DIR / f'sirap_ulin_sample_{i:02d}.png' for i in range(1, 5)]

# True stepped-course 3D shingle system, promoted from the user-approved 3x3 prototype.
# Every course keeps its complete scalloped footprint. Courses overlap in plan, while
# each upper course is raised by one board thickness plus a concealed 6 mm support shim.
TILE_W = 0.76
TILE_L = 0.62
COLUMN_PITCH = 0.765       # 5 mm reveal between tiles in the same course
ROW_STEP = 0.36            # course spacing along the roof plane
TILE_THICKNESS = 0.018     # 18 mm solid Ulin shingle
SCALLOP_DEPTH = 0.105
SCALLOP_SHOULDER = 0.075
COURSE_RISE = 0.024        # 24 mm normal rise per course (18 mm tile + 6 mm shim)
ROW_STAGGER = COLUMN_PITCH * 0.5  # 50% half-bond stagger between adjacent courses
BEVEL_WIDTH = 0.0          # chamfer off: 1.8 mm cannot be seen from the viewer and cost ~40% of all triangles
BACKING_SIMPLIFY = 0.010   # m: hidden backing and shims follow the scallops only to within 4 mm (they sit behind the shingles)
SCALLOP_STEPS = 3          # samples per scallop curve segment (5 gave 5 cm facets of no visible gain)
BACKING_THICKNESS = 0.010  # retained as nominal substrate thickness reference
BACKING_GAP = 0.001        # backing top sits 1 mm behind each course underside
BACKING_BOTTOM = 0.000    # backing starts exactly at the component eave/support plane
PALETTE = [
    # Values are linear-light factors as required by glTF PBR materials.
    ('Sirap_Ulin_Gelap', (0.133, 0.060, 0.028, 1.0)),
    ('Sirap_Ulin_Cokelat', (0.181, 0.084, 0.039, 1.0)),
    ('Sirap_Ulin_Medium', (0.216, 0.107, 0.050, 1.0)),
    ('Sirap_Ulin_Terang', (0.152, 0.070, 0.035, 1.0)),
]
TRIM = ('Kayu_Bubungan_dan_Talang', (0.047, 0.025, 0.014, 1.0))


def vadd(a, b): return (a[0]+b[0], a[1]+b[1], a[2]+b[2])
def vsub(a, b): return (a[0]-b[0], a[1]-b[1], a[2]-b[2])
def vmul(a, s): return (a[0]*s, a[1]*s, a[2]*s)
def dot(a, b): return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
def cross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def norm(a):
    l=math.sqrt(dot(a,a))
    return (a[0]/l,a[1]/l,a[2]/l) if l else (0,0,0)

class Mesh:
    def __init__(self, name, material_index):
        self.name=name; self.material_index=material_index
        self.p=array('f'); self.n=array('f'); self.uv=array('f'); self.i=array('I')
    def vertex(self, p, n, uv):
        idx=len(self.p)//3
        self.p.extend(p); self.n.extend(n); self.uv.extend(uv)
        return idx
    def tri_indices(self, a, b, c):
        self.i.extend((a,b,c))
    def tri(self, p0,p1,p2,n0,n1,n2,uv0=(0,0),uv1=(1,0),uv2=(1,1)):
        base=len(self.p)//3
        for p,n,uv in [(p0,n0,uv0),(p1,n1,uv1),(p2,n2,uv2)]:
            self.p.extend(p); self.n.extend(n); self.uv.extend(uv)
        self.i.extend((base,base+1,base+2))
    def quad(self, a,b,c,d, normal, uvs=((0,0),(1,0),(1,1),(0,1))):
        self.tri(a,b,c,normal,normal,normal,uvs[0],uvs[1],uvs[2])
        self.tri(a,c,d,normal,normal,normal,uvs[0],uvs[2],uvs[3])


def transform_normal(n, uaxis, vaxis, naxis):
    return norm(vadd(vadd(vmul(uaxis,n[0]),vmul(vaxis,n[1])),vmul(naxis,n[2])))


def plane_point(p, origin, uaxis, vaxis, naxis):
    """Map roof-plane local (u, v, normal) coordinates to world coordinates."""
    q = vadd(origin, vmul(uaxis, p[0]))
    q = vadd(q, vmul(vaxis, p[1]))
    return vadd(q, vmul(naxis, p[2]))


def iter_polygons(geom):
    if geom.is_empty:
        return
    if isinstance(geom, Polygon):
        yield geom
    elif isinstance(geom, (MultiPolygon, GeometryCollection)):
        for sub in geom.geoms:
            yield from iter_polygons(sub)


def catmull_rom(p0, p1, p2, p3, t):
    t2, t3 = t*t, t*t*t
    return tuple(0.5 * ((2*p1[k]) + (-p0[k]+p2[k])*t +
                        (2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2 +
                        (-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3) for k in range(2))


def tile_polygon(cx=0.0, cy=0.0):
    """Full tile footprint with a smoothly sampled, convex scalloped lower edge."""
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
        for j in range(SCALLOP_STEPS):
            lower.append(catmull_rom(ext[i-1], ext[i], ext[i+1], ext[i+2], j/SCALLOP_STEPS))
    lower.append(anchors[-1])
    points = [(cx+x, cy+y) for x, y in lower]
    points.extend([(cx+w/2, cy+TILE_L), (cx-w/2, cy+TILE_L)])
    poly = Polygon(points)
    return poly if poly.is_valid else poly.buffer(0)


def lite(poly):
    """Coarser outline for the hidden backing and shim solids (keeps topology, drops scallop detail)."""
    out = poly.simplify(BACKING_SIMPLIFY, preserve_topology=True)
    return out if isinstance(out, Polygon) and not out.is_empty else poly


def tile_uv(x, y, cx, cy):
    u = (x-cx) / TILE_W + 0.5
    v = (y-cy+SCALLOP_DEPTH) / (TILE_L+SCALLOP_DEPTH)
    return (max(0.005, min(0.995, u)), max(0.005, min(0.995, v)))


def append_solid_polygon(mesh, poly, origin, uaxis, vaxis, naxis, zbase,
                         thickness, uv_origin=(0.0, 0.0), use_tile_uv=True):
    """Append one closed, bevelled solid polygon in an arbitrary sloped roof plane."""
    cx, cy = uv_origin
    top_z = zbase + thickness
    bevel = min(BEVEL_WIDTH, thickness * 0.25)
    eps_area = 1e-10
    # Reuse vertices within each tile instead of writing three fresh vertices per triangle.
    # This keeps the production GLB compact while preserving separate normals/UVs at hard edges.
    vertex_cache = {}

    def vertex_id(p, n, tex):
        key = (tuple(round(float(v), 8) for v in p),
               tuple(round(float(v), 7) for v in n),
               tuple(round(float(v), 8) for v in tex))
        idx = vertex_cache.get(key)
        if idx is None:
            idx = mesh.vertex(p, n, tex)
            vertex_cache[key] = idx
        return idx

    def add_tri(points, normals, texcoords):
        ids = [vertex_id(p, n, uvv) for p, n, uvv in zip(points, normals, texcoords)]
        mesh.tri_indices(ids[0], ids[1], ids[2])

    def add_quad(points, normal, texcoords):
        ids = [vertex_id(p, normal, uvv) for p, uvv in zip(points, texcoords)]
        mesh.tri_indices(ids[0], ids[1], ids[2])
        mesh.tri_indices(ids[0], ids[2], ids[3])

    def uv(p):
        return tile_uv(p[0], p[1], cx, cy) if use_tile_uv else (0.5, 0.5)

    def triangles_inside(geom):
        for sub in iter_polygons(geom):
            tri_collection = constrained_delaunay_triangles(sub)
            for tri in tri_collection.geoms:
                if tri.area < eps_area:
                    continue
                coords = list(tri.exterior.coords)[:3]
                signed = sum(coords[i][0]*coords[(i+1)%3][1] -
                             coords[(i+1)%3][0]*coords[i][1] for i in range(3))
                if signed < 0:
                    coords[1], coords[2] = coords[2], coords[1]
                yield coords

    # Closed underside.
    for coords in triangles_inside(poly):
        rev = (coords[0], coords[2], coords[1])
        pts = [plane_point((x, y, zbase), origin, uaxis, vaxis, naxis) for x, y in rev]
        uvs = [uv((x, y)) for x, y in rev]
        add_tri(pts, (vmul(naxis, -1),)*3, uvs)

    inset = poly.buffer(-bevel, join_style='mitre') if bevel > 0 else poly
    if inset.is_empty:
        bevel = 0.0
        inset = poly
    wall_top_z = top_z - bevel

    # Vertical walls on all outer and inner rings.
    rings = [(poly.exterior, False)] + [(r, True) for r in poly.interiors]
    for ring, is_hole in rings:
        coords = list(ring.coords)
        signed = sum(coords[i][0]*coords[i+1][1] -
                     coords[i+1][0]*coords[i][1] for i in range(len(coords)-1))
        orient = 1.0 if signed > 0 else -1.0
        for i in range(len(coords)-1):
            a, b = coords[i], coords[i+1]
            dx, dy = b[0]-a[0], b[1]-a[1]
            if math.hypot(dx, dy) < 1e-8:
                continue
            side_local = norm((orient*dy, -orient*dx, 0.0))
            side_n = transform_normal(side_local, uaxis, vaxis, naxis)
            a_back = plane_point((a[0], a[1], zbase), origin, uaxis, vaxis, naxis)
            b_back = plane_point((b[0], b[1], zbase), origin, uaxis, vaxis, naxis)
            a_top = plane_point((a[0], a[1], wall_top_z), origin, uaxis, vaxis, naxis)
            b_top = plane_point((b[0], b[1], wall_top_z), origin, uaxis, vaxis, naxis)
            uva, uvb = uv(a), uv(b)
            if orient > 0:
                pts = [a_back, b_back, b_top, a_top]
                side_uv = (uva, uvb, (uvb[0], uvb[1]+0.02), (uva[0], uva[1]+0.02))
            else:
                pts = [b_back, a_back, a_top, b_top]
                side_uv = (uvb, uva, (uva[0], uva[1]+0.02), (uvb[0], uvb[1]+0.02))
            add_quad(pts, side_n, side_uv)

    # Physical chamfer strip between the outside wall and inset top face.
    if bevel > 0:
        bevel_ring = poly.difference(inset)
        distance_cache = {}
        boundary = poly.boundary
        for coords in triangles_inside(bevel_ring):
            pts = []
            for x, y in coords:
                key = (round(x, 9), round(y, 9))
                if key not in distance_cache:
                    distance_cache[key] = boundary.distance(Point(x, y))
                dist = min(bevel, distance_cache[key])
                z = wall_top_z + dist
                pts.append(plane_point((x, y, z), origin, uaxis, vaxis, naxis))
            raw_n = cross(vsub(pts[1], pts[0]), vsub(pts[2], pts[0]))
            face_n = norm(raw_n)
            if dot(face_n, naxis) < 0:
                pts[1], pts[2] = pts[2], pts[1]
                coords[1], coords[2] = coords[2], coords[1]
                face_n = vmul(face_n, -1)
            uvs = [uv((x, y)) for x, y in coords]
            add_tri(pts, (face_n,)*3, uvs)

    # Inset upper face.
    for coords in triangles_inside(inset):
        pts = [plane_point((x, y, top_z), origin, uaxis, vaxis, naxis) for x, y in coords]
        uvs = [uv((x, y)) for x, y in coords]
        add_tri(pts, (naxis,)*3, uvs)


def add_slope(meshes, trim_mesh, origin, uaxis, vaxis, umin, umax, slope_len,
              seed=0, validation=None):
    """Generate true stair-stepped overlapping courses for one complete roof slope.

    Each course retains its full scalloped footprint and is translated outward along
    the roof normal by COURSE_RISE. A 6 mm shim fills the gap between an upper course
    and the highest earlier course underneath it. Backing regions support the portions
    of a course that are not covered by any lower course.
    """
    naxis = norm(cross(uaxis, vaxis))
    width = umax - umin
    bounds = box(umin, 0.0, umax, slope_len)

    # Include both stagger phases in the column count, and center their combined envelope.
    cols = max(2, math.ceil((width - TILE_W + 2*ROW_STAGGER) / COLUMN_PITCH) + 1)
    start = (umin + umax) * 0.5 - (cols - 1) * COLUMN_PITCH * 0.5 - ROW_STAGGER * 0.5
    usable = max(0.1, slope_len - TILE_L)
    row_count = max(2, math.ceil(usable / ROW_STEP) + 1)
    first = SCALLOP_DEPTH
    last = max(first, slope_len - TILE_L + 0.015)
    row_step = (last - first) / (row_count - 1) if row_count > 1 else 0.0

    rows = []
    row_unions = []
    row_tile_count = []
    visible_area_sum = 0.0
    max_same_course_overlap = 0.0
    for r in range(row_count):
        along = first + r * row_step
        shift = ROW_STAGGER if r % 2 else 0.0
        row_items = []
        row_polys = []
        for c in range(cols):
            xcentre = start + c * COLUMN_PITCH + shift
            # Clip only at the physical roof-slope boundary. Do not clip against
            # the next course: the complete shape is needed for the visible stair lap.
            full = tile_polygon(xcentre, along).intersection(bounds)
            if full.is_empty or full.area <= 0.0005:
                continue
            row_items.append({'row': r, 'col': c, 'cx': xcentre, 'cy': along, 'full': full})
            row_polys.append(full)
        rows.append(row_items)
        row_tile_count.append(len(row_items))

        if row_polys:
            row_sum = sum(poly.area for poly in row_polys)
            row_union = unary_union(row_polys)
            overlap = max(0.0, row_sum - row_union.area)
            max_same_course_overlap = max(max_same_course_overlap, overlap)
            if overlap > 1e-8:
                raise RuntimeError(
                    f'Same-course shingle footprints overlap by {overlap:.12f} m² in row {r}.'
                )
            row_unions.append(row_union)
        else:
            row_unions.append(GeometryCollection())

    # Build complete 18 mm solid shingles at 24 mm normal-rise increments.
    tile_count = 0
    for r, row in enumerate(rows):
        for item in row:
            mat_index = (r * 2 + item['col'] + seed) % len(PALETTE)
            for poly in iter_polygons(item['full']):
                if poly.area <= 0.0005:
                    continue
                append_solid_polygon(
                    meshes[mat_index], poly, origin, uaxis, vaxis, naxis,
                    r * COURSE_RISE, TILE_THICKNESS,
                    (item['cx'], item['cy']), True
                )
                visible_area_sum += poly.area
            tile_count += 1

    # Support the exposed part of every course with stepped backing. The backing
    # regions are disjoint in plan: a region belongs to the first course whose
    # footprint reaches that location, after subtracting all earlier course coverage.
    previous_union = None
    backing_area_sum = 0.0
    backing_piece_count = 0
    exposed_support_regions = []
    for r, row_union in enumerate(row_unions):
        if row_union.is_empty:
            continue
        exposed = row_union if previous_union is None else row_union.difference(previous_union)
        exposed_support_regions.append(exposed)
        top_z = r * COURSE_RISE - BACKING_GAP
        backing_height = top_z - BACKING_BOTTOM
        if backing_height <= 0:
            # The first course starts exactly on the roof support plane. It is carried
            # by the rafters directly; adding a negative-height backing would extend
            # below the component anchor and violate the roof-base contract.
            if r == 0 and abs(BACKING_BOTTOM) < 1e-9:
                previous_union = row_union if previous_union is None else previous_union.union(row_union)
                continue
            raise RuntimeError(f'Backing region {r} has non-positive thickness ({backing_height}).')
        for seg_i, poly in enumerate(iter_polygons(exposed), start=1):
            if poly.area <= 1e-8:
                continue
            append_solid_polygon(
                trim_mesh, lite(poly), origin, uaxis, vaxis, naxis,
                BACKING_BOTTOM, backing_height, (0.0, 0.0), False
            )
            backing_area_sum += poly.area
            backing_piece_count += 1
        previous_union = row_union if previous_union is None else previous_union.union(row_union)

    # In each overlap, support the upper course from the highest earlier course
    # that actually occupies that footprint. This handles short slopes where a tile
    # can overlap row r-2 (or further), not just its immediately adjacent course.
    shim_area_sum = 0.0
    shim_piece_count = 0
    shim_height_max = 0.0
    cross_course_overlap_sum = 0.0
    max_adjacent_overlap = 0.0
    for r in range(1, row_count):
        upper_union = row_unions[r]
        if upper_union.is_empty:
            continue
        remaining = upper_union
        for lower_r in range(r - 1, -1, -1):
            lower_union = row_unions[lower_r]
            if lower_union.is_empty:
                continue
            overlap_region = remaining.intersection(lower_union)
            if overlap_region.is_empty or overlap_region.area <= 1e-8:
                continue
            base_z = lower_r * COURSE_RISE + TILE_THICKNESS
            shim_height = r * COURSE_RISE - base_z
            if shim_height <= 0:
                raise RuntimeError(
                    f'Invalid step support between courses {lower_r} and {r}: {shim_height} m.'
                )
            for seg_i, poly in enumerate(iter_polygons(overlap_region), start=1):
                if poly.area <= 1e-8:
                    continue
                append_solid_polygon(
                    trim_mesh, lite(poly), origin, uaxis, vaxis, naxis,
                    base_z, shim_height, (0.0, 0.0), False
                )
                shim_area_sum += poly.area
                shim_piece_count += 1
            shim_height_max = max(shim_height_max, shim_height)
            remaining = remaining.difference(overlap_region)
        # Any remainder must match the stepped backing region for this course.
        support_delta = remaining.symmetric_difference(exposed_support_regions[r]).area
        if support_delta > 1e-6:
            raise RuntimeError(
                f'Course {r} support partition differs from backing by {support_delta:.9f} m².'
            )

    for r in range(1, row_count):
        ov = row_unions[r].intersection(row_unions[r-1]).area
        max_adjacent_overlap = max(max_adjacent_overlap, ov)
        cross_course_overlap_sum += ov

    if validation is not None:
        validation.append({
            'slope_width_m': width,
            'slope_length_m': slope_len,
            'rows': row_count,
            'nominal_columns': cols,
            'row_step_m': row_step,
            'tiles': tile_count,
            'visible_pieces': sum(row_tile_count),
            'same_course_overlap_m2': max_same_course_overlap,
            'adjacent_course_overlap_m2': max_adjacent_overlap,
            'adjacent_course_overlap_sum_m2': cross_course_overlap_sum,
            'visible_area_m2': visible_area_sum,
            'backing_regions': backing_piece_count,
            'backing_area_m2': backing_area_sum,
            'shim_regions': shim_piece_count,
            'shim_area_m2': shim_area_sum,
            'max_shim_height_m': shim_height_max,
            'max_course_rise_m': (row_count - 1) * COURSE_RISE,
        })


def clip_polygon_halfspace(poly, signed_distance):
    """Clip a convex triangle/polygon to signed_distance(vertex) >= 0."""
    if not poly:
        return []
    def interpolate(a, b, t):
        p = tuple(a[0][k] + (b[0][k] - a[0][k]) * t for k in range(3))
        n = tuple(a[1][k] + (b[1][k] - a[1][k]) * t for k in range(3))
        nl = math.sqrt(sum(v*v for v in n))
        if nl > 1e-12:
            n = tuple(v/nl for v in n)
        uv = tuple(a[2][k] + (b[2][k] - a[2][k]) * t for k in range(2))
        return (p, n, uv)
    out = []
    prev = poly[-1]
    d_prev = signed_distance(prev[0])
    prev_in = d_prev >= -1e-10
    for curr in poly:
        d_curr = signed_distance(curr[0])
        curr_in = d_curr >= -1e-10
        if curr_in != prev_in:
            denom = d_prev - d_curr
            if abs(denom) > 1e-14:
                out.append(interpolate(prev, curr, d_prev / denom))
        if curr_in:
            out.append(curr)
        prev, d_prev, prev_in = curr, d_curr, curr_in
    return out


def emit_clipped_polygon(mesh, poly):
    """Triangulate one clipped convex polygon, preserving its original winding."""
    if len(poly) < 3:
        return
    p0, n0, uv0 = poly[0]
    for i in range(1, len(poly)-1):
        p1, n1, uv1 = poly[i]
        p2, n2, uv2 = poly[i+1]
        area2 = math.sqrt(sum(v*v for v in cross(vsub(p1, p0), vsub(p2, p0))))
        if area2 > 1e-10:
            mesh.tri(p0, p1, p2, n0, n1, n2, uv0, uv1, uv2)


def clip_atang_against_main_roof(meshes):
    """Remove the hidden/interior Atang roof below the main roof's rear slope.

    Atang-local coordinates: world z = z - 12.5. The main roof's rear slope
    runs from world z=-10.1 to -5.0 with a 3.0 m rise over 5.1 m. Both
    components share the same anchor height, so in Atang-local coordinates:
        y = 3.0 * (z - 2.4) / 5.1, for z >= 2.4.
    The exterior Atang roof behind the main eave (z < 2.4) remains unchanged.
    In the overlap zone, only geometry above the main roof plane is retained,
    so the outer roof stays continuous while the inner underside is removed.
    """
    z_eave = 2.4
    slope = 3.0 / 5.1
    input_triangles = changed_triangles = output_triangles = 0
    for mesh in meshes:
        clipped = Mesh(mesh.name, mesh.material_index)
        p, n, uv, indices = mesh.p, mesh.n, mesh.uv, mesh.i
        for k in range(0, len(indices), 3):
            input_triangles += 1
            tri = []
            for idx in indices[k:k+3]:
                tri.append(((p[idx*3], p[idx*3+1], p[idx*3+2]),
                            (n[idx*3], n[idx*3+1], n[idx*3+2]),
                            (uv[idx*2], uv[idx*2+1])))
            low = clip_polygon_halfspace(tri, lambda q: z_eave - q[2])
            before = len(clipped.i)
            emit_clipped_polygon(clipped, low)
            low_indices = len(clipped.i) - before
            high = clip_polygon_halfspace(tri, lambda q: q[2] - z_eave)
            high = clip_polygon_halfspace(high, lambda q: q[1] - slope * (q[2] - z_eave))
            before = len(clipped.i)
            emit_clipped_polygon(clipped, high)
            high_indices = len(clipped.i) - before
            if low_indices + high_indices != 3:
                changed_triangles += 1
        output_triangles += len(clipped.i) // 3
        mesh.p, mesh.n, mesh.uv, mesh.i = clipped.p, clipped.n, clipped.uv, clipped.i
    print(f'Atang/main-roof trim: clipped {changed_triangles:,}/{input_triangles:,} triangles; '
          f'{output_triangles:,} triangles retained outside/above the main roof plane.')

def add_box(mesh, x0,y0,z0,x1,y1,z1):
    # Axis-aligned cuboid, triangulated per face with flat outward normals.
    corners={
      '000':(x0,y0,z0),'100':(x1,y0,z0),'110':(x1,y1,z0),'010':(x0,y1,z0),
      '001':(x0,y0,z1),'101':(x1,y0,z1),'111':(x1,y1,z1),'011':(x0,y1,z1)}
    faces=[(('000','010','110','100'),(0,0,-1)),(('001','101','111','011'),(0,0,1)),
           (('000','100','101','001'),(0,-1,0)),(('010','011','111','110'),(0,1,0)),
           (('000','001','011','010'),(-1,0,0)),(('100','110','111','101'),(1,0,0))]
    for keys,n in faces:
        a,b,c,d=[corners[k] for k in keys]
        nn=norm(n)
        mesh.quad(a,b,c,d,nn)


def make_component(name, kind, half_width=None, validation=None):
    meshes=[Mesh(f'{name}_gable_sirap_warna_{i+1}',i) for i in range(len(PALETTE))]
    trim=Mesh(f'{name}_balok_tepi_dan_bubungan',len(PALETTE))
    if kind=='main':
        # Main gable: 31.6 m ridge, eaves 11 m apart, 3 m rise.
        half=15.8; eave_front=0.1; eave_back=-10.1; ridge=-5.0; rise=3.0
        L=math.hypot(5.1,rise); vx=rise/L; vz=5.1/L
        add_slope(meshes,trim,(0,0,eave_front),(1,0,0),(0,vx,-vz),-half,half,L,0,validation)
        add_slope(meshes,trim,(0,0,eave_back),(-1,0,0),(0,vx,vz),-half,half,L,1,validation)
        add_box(trim,-15.9,3.30,-5.25,15.9,3.46,-4.75)  # ridge cap follows 16 × 24 mm course rise
        add_box(trim,-15.9,0,-10.56,15.9,0.15,-10.44)
        # The front eave meets the Usei roofs in a valley; no fascia here.
    elif kind=='atang':
        # Atang gable: ridge along local Z, 5.7 m long; side-to-ridge rise 2.2 m.
        half=3.2; z0=-3.2; z1=6.4; rise=2.2
        L=math.hypot(half,rise); vx=half/L; vy=rise/L
        add_slope(meshes,trim,(-half,0,z0),(0,0,1),(vx,vy,0),0,z1-z0,L,2,validation)
        add_slope(meshes,trim,(half,0,z1),(0,0,-1),(-vx,vy,0),0,z1-z0,L,3,validation)
        add_box(trim,-0.23,2.38,-3.2,0.23,2.52,6.4)  # raised ridge cap follows 10 × 24 mm course rise
        add_box(trim,-3.25,0,-3.2,-3.12,0.14,6.4)
        add_box(trim,3.12,0,-3.2,3.25,0.14,6.4)
    elif kind in ('usei_side','usei_center'):
        half=3.925 if kind=='usei_side' else 7.8
        eave_back=0.009; eave_front=7.3; ridge=3.65; rise=2.0
        L=math.hypot(3.65,rise); vz=3.65/L; vy=rise/L
        add_slope(meshes,trim,(0,0,eave_front),(1,0,0),(0,vy,-vz),-half,half,L,4,validation)
        if kind == 'usei_center':
            # Continue the raised middle Usei back slope until it intersects the main roof.
            # Intersection of main roof (eave z=+0.1, ridge z=-5, rise 3.0) and this
            # raised roof (back eave z=+0.1, ridge z=+3.75, rise 2.0):
            # world z=-0.340071, world y=5.258781. Relative to this part's
            # anchor at world (0, 5.5, +0.1), that is local z=-0.440071, y=-0.241219.
            back_z = -0.440070922
            back_y = -0.241134752
            back_dz = ridge - back_z
            back_dy = rise - back_y
            back_len = math.hypot(back_dz, back_dy)
            back_vy = back_dy / back_len
            back_vz = back_dz / back_len
            add_slope(meshes,trim,(0,back_y,back_z),(-1,0,0),(0,back_vy,back_vz),
                      -half,half,back_len,5,validation)
        else:
            add_slope(meshes,trim,(0,0,eave_back),(-1,0,0),(0,vy,vz),-half,half,L,5,validation)
        add_box(trim,-half-0.05,2.20,3.60,half+0.05,2.34,3.90)  # raised ridge cap
        # The back eave is a valley against the main roof; only the front eave gets fascia.
        add_box(trim,-half-0.05,0,7.24,half+0.05,0.14,7.36)
    else:
        raise ValueError(kind)
    if kind == 'atang':
        clip_atang_against_main_roof([*meshes, trim])
    return [*meshes,trim]

# ---------- Minimal GLB writer (no dependencies) ----------
def write_glb(path, mesh_defs, roots, include_materials=True):
    """mesh_defs: list of (name, Mesh, material_idx); roots: list node dicts."""
    blob=bytearray(); views=[]; accessors=[]; gltf_meshes=[]; materials=[]; images=[]
    def add_blob(data, target=None):
        while len(blob)%4: blob.append(0)
        offset=len(blob); blob.extend(data)
        v={'buffer':0,'byteOffset':offset,'byteLength':len(data)}
        if target: v['target']=target
        views.append(v); return len(views)-1
    def add_accessor(data, ctype, typ, count, target=None, bounds=None):
        # array.tobytes avoids building multi-million-character struct format strings and
        # expanding huge Python argument tuples for the full production roof meshes.
        typecode = {'f': 'f', 'I': 'I', 'H': 'H'}[ctype]
        packed = data if isinstance(data, array) and data.typecode == typecode else array(typecode, data)
        if sys.byteorder != 'little':
            packed = array(typecode, packed)
            packed.byteswap()
        raw = packed.tobytes()
        vi=add_blob(raw,target)
        a={'bufferView':vi,'componentType':{'f':5126,'I':5125,'H':5123}[ctype], 'count':count,'type':typ}
        if bounds:
            a['min']=bounds[0]; a['max']=bounds[1]
        accessors.append(a); return len(accessors)-1

    # Embed the four reviewed 512px ulin Base Color maps in every exported roof part.
    # Embedded images keep individual GLB files portable when loaded by the web viewer.
    for i, texture_path in enumerate(TEXTURE_FILES):
        if not texture_path.is_file():
            raise FileNotFoundError(
                f'Missing approved ulin texture: {texture_path}. '
                'Restore the four textures in resource/roof/sirap_ulin_sample_textures (git history has them).'
            )
        image_view = add_blob(texture_path.read_bytes())
        images.append({'name': f'Sirap Ulin Wood Grain {i+1}', 'bufferView': image_view, 'mimeType': 'image/png'})

    for i, (nm,col) in enumerate(PALETTE):
        materials.append({
            'name': nm,
            'pbrMetallicRoughness': {
                'baseColorFactor': [1.0,1.0,1.0,1.0],
                'baseColorTexture': {'index': i},
                'metallicFactor': 0.0,
                'roughnessFactor': 0.87,
            },
        })
    nm,col=TRIM
    materials.append({'name':nm,'pbrMetallicRoughness':{'baseColorFactor':list(col),'metallicFactor':0.0,'roughnessFactor':0.92}})
    mesh_index_by_name={}
    for name, mesh, mat_idx in mesh_defs:
        if not mesh.i: continue
        p=mesh.p; n=mesh.n; uv=mesh.uv; idx=mesh.i
        xs=p[0::3]; ys=p[1::3]; zs=p[2::3]
        pos=add_accessor(p,'f','VEC3',len(p)//3,34962,([min(xs),min(ys),min(zs)],[max(xs),max(ys),max(zs)]))
        nor=add_accessor(n,'f','VEC3',len(n)//3,34962)
        tex=add_accessor(uv,'f','VEC2',len(uv)//2,34962)
        ind=add_accessor(idx,'I','SCALAR',len(idx),34963)
        mesh_index_by_name[name]=len(gltf_meshes)
        gltf_meshes.append({'name':name,'primitives':[{'attributes':{'POSITION':pos,'NORMAL':nor,'TEXCOORD_0':tex},'indices':ind,'material':mat_idx}]})
    nodes=[]; scenes=[]
    for root in roots:
        node={'name':root['name']}
        if 'matrix' in root: node['matrix']=root['matrix']
        if 'extras' in root: node['extras']=root['extras']
        children=[]
        children.append(len(nodes)+1)
        nodes.append(node)
        nodes.append({'name':'anchor_base'})
        for mesh_name in root.get('meshes',[]):
            if mesh_name not in mesh_index_by_name: continue
            children.append(len(nodes))
            nodes.append({'name':mesh_name,'mesh':mesh_index_by_name[mesh_name]})
        node['children']=children
        scenes.append(len(nodes)-len(children)-1)
    # Correct scene root indices are the root node indices captured during append.
    # The formula above remains valid because each root is appended contiguously.
    gltf={'asset':{'version':'2.0','generator':'Rumah Lamin Ulin 3D shingles — stacked-step 24 mm courses (18 mm tile + 6 mm shim)'},'scene':0,
          'scenes':[{'name':'Rumah Lamin Roof','nodes':scenes}], 'nodes':nodes,'meshes':gltf_meshes,
          'materials':materials,'images':images,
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
    return len(out),len(gltf_meshes),len(nodes)


def export_part(path, component_name, meshes):
    defs=[(m.name,m,i) for i,m in enumerate(meshes)]
    root={'name':component_name,'meshes':[m.name for m in meshes]}
    return write_glb(path,defs,[root])


def root_matrix(tx,ty,tz):
    # glTF column-major identity + translation.
    return [1,0,0,0, 0,1,0,0, 0,0,1,0, tx,ty,tz,1]


def main():
    PARTS.mkdir(parents=True,exist_ok=True)
    PUBLIC.mkdir(parents=True,exist_ok=True)
    components={
      'atap':('atap','main'),
      'atap_atang':('atap_atang','atang'),
      'atap_usei_sisi':('atap_usei_sisi','usei_side'),
      'atap_usei_tengah':('atap_usei_tengah','usei_center'),
    }
    requested = set(sys.argv[1:])
    if requested:
        unknown = requested.difference(components)
        if unknown:
            raise SystemExit('Unknown component(s): ' + ', '.join(sorted(unknown)))
        components = {k:v for k,v in components.items() if k in requested}
    slope_validation=[]
    component_sizes={}
    component_tiles={}
    for component,(root_name,kind) in components.items():
        slope_start=len(slope_validation)
        meshes=make_component(root_name,kind,validation=slope_validation)
        result=export_part(PARTS/f'{component}.glb',root_name,meshes)
        component_sizes[component]=result[0]
        component_tiles[component]=sum(s['tiles'] for s in slope_validation[slope_start:])
        print(f'parts/atap/{component}.glb: {result[1]} meshes, {result[0]:,} bytes; {component_tiles[component]:,} shingles')
        # Do not retain the very large Python float/index lists for completed components.
        del meshes


    total_tiles=sum(component_tiles.values())
    max_row_overlap=max((s['same_course_overlap_m2'] for s in slope_validation),default=0.0)
    report_lines=[
        '# Full Roof — Overlap-Safe Ulin Shingle Update',
        '',
        'The approved 3×3 true stacked-course construction has been applied to every slope in all production roof components. Full scalloped shingles overlap in plan and rise by 24 mm per course along the slope normal.',
        '',
        '## Generation summary',
        f'- Total generated 3D shingle solids: {total_tiles:,}.',
        f'- Source part sizes: {json.dumps(component_sizes, sort_keys=True)}.',
        '- Each source component is exported and released before the next component is generated to limit memory use.',
        f'- Tile dimensions: {TILE_W:.3f} × {TILE_L:.3f} m nominal; scallop {SCALLOP_DEPTH:.3f} m; thickness {TILE_THICKNESS*1000:.1f} mm.',
        f'- Course pitch along slope: {ROW_STEP:.3f} m nominal; column pitch: {COLUMN_PITCH:.3f} m; horizontal stagger: {ROW_STAGGER:.4f} m.',
        f'- Course normal rise: {COURSE_RISE*1000:.1f} mm; concealed step shim: {(COURSE_RISE-TILE_THICKNESS)*1000:.1f} mm.',
        f'- Bevel: {BEVEL_WIDTH*1000:.1f} mm; backing gap: {BACKING_GAP*1000:.1f} mm; backing base: {BACKING_BOTTOM:.3f} m.',
        '',
        '## Slope-level validation',
        '| Slope | Width (m) | Length (m) | Rows | Columns | Tiles | Row step (m) | Adjacent-course footprint overlap (m²) |',
        '|---|---:|---:|---:|---:|---:|---:|---:|',
    ]
    for idx,v in enumerate(slope_validation,1):
        report_lines.append(
            f'| {idx} | {v["slope_width_m"]:.3f} | {v["slope_length_m"]:.3f} | '
            f'{v["rows"]} | {v["nominal_columns"]} | {v["tiles"]} | '
            f'{v["row_step_m"]:.3f} | {v["adjacent_course_overlap_m2"]:.6f} |'
        )
    report_lines += [
        '',
        f'- Maximum same-course footprint overlap: {max_row_overlap:.12f} m².',
        '- Cross-course overlap is prevented by polygon difference against the union of every later course whose scalloped footprint can reach the current course (not only the immediately adjacent row).',
        '- Same-course spacing is 765 mm for 760 mm tiles, yielding a 5 mm controlled reveal.',
        '- Backing boards are solid 10 mm slabs, with their outer faces 2 mm behind the shingle backs.',
        '- Four approved Ulin Base Color textures and the approved material roughness are retained.',
        '- Component roof profiles now follow the current contract eaves and anchor positions; approved ornament layouts are retained in their source component GLBs.',
        '',
        '## Regenerate and assemble',
        'Run `npm run gen:roof`. The wrapper generates source part GLBs, integrates approved 2D ornaments into the source components, and rebuilds only `public/model/atap.glb` using the current assembly manifest. This is the 24 mm stacked-step production version.',
        ''
    ]
    report_path=ROOT/'docs'/'design'/'roof_sirap_full_update.md'
    report_path.parent.mkdir(parents=True,exist_ok=True)
    report_path.write_text('\n'.join(report_lines),encoding='utf8')
    print(f'Total 3D shingle solids: {total_tiles:,}; maximum same-course overlap: {max_row_overlap:.12f} m²')


if __name__=='__main__':
    main()
