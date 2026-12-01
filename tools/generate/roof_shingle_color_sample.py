#!/usr/bin/env python3
"""Create a four-piece 3D ulin shingle colour/material sample.

This generator is intentionally separate from roof_tiles.py: it DOES NOT regenerate or
modify the full roof. It creates a small GLB sample plus a 2x2 wood-grain colour atlas.
Run from the project root with: python tools/generate/roof_shingle_color_sample.py
"""
from __future__ import annotations
import json, math, struct, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / 'resource' / 'roof'
TEXTURE_DIR = ROOT / 'public' / 'textures' / 'atap'
GLB_OUT = OUT_DIR / 'sirap_warna_sample_4pcs.glb'
TEXTURE_SAMPLE_DIR = OUT_DIR / 'sirap_ulin_sample_textures'
PUBLIC_ATLAS_OUT = TEXTURE_DIR / 'sirap_ulin_woodgrain_sample.png'
PREVIEW_OUT = ROOT / 'docs' / 'design' / 'images' / 'sirap_4pcs_color_sample.png'

# Import the exact solid, scalloped shingle geometry already used by the roof project.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from roof_tiles import Mesh, append_tile, TILE_L, TILE_W, TILE_THICKNESS, SCALLOP_DEPTH, NORMAL_GAP  # noqa: E402

TILE_COLOURS = [
    ('Ulin Cokelat Natural', (124, 82, 56)),
    ('Ulin Cokelat Hangat', (137, 91, 60)),
    ('Ulin Cokelat Tua', (112, 73, 50)),
    ('Ulin Cokelat Madu', (145, 101, 67)),
]


def smooth_noise(rng: np.random.Generator, h: int, w: int, coarse_h: int, coarse_w: int) -> np.ndarray:
    small = rng.normal(0, 1, (coarse_h, coarse_w)).astype(np.float32)
    im = Image.fromarray(np.uint8(np.clip((small + 3) * 42, 0, 255)), mode='L')
    im = im.resize((w, h), Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(5))
    a = np.asarray(im, dtype=np.float32)
    a = (a - a.mean()) / max(a.std(), 1e-5)
    return a


def make_wood_patch(seed: int, base: tuple[int, int, int], size: int = 512) -> Image.Image:
    """Make restrained, lengthwise ulin grain: cloudy colour + fine irregular fibres."""
    rng = np.random.default_rng(seed)
    h = w = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    phase = rng.uniform(0, math.tau)

    # Broad warm/cool variation makes each piece look like a separate plank.
    cloud = smooth_noise(rng, h, w, 17, 21)
    cloud2 = smooth_noise(rng, h, w, 39, 31)

    # Fibres follow the long axis of a shingle (vertical in the UV patch).
    # A smoothed random line profile creates irregular grain, not repeated printed stripes.
    warp = 8.0 * np.sin(yy * 0.010 + phase) + 3.2 * np.sin(yy * 0.027 + phase * 1.7)
    warp += 1.5 * np.sin(yy * 0.061 + phase * 0.4)
    xw = np.mod(xx + warp, w)
    line = rng.normal(0, 1, w).astype(np.float32)
    kernel_x = np.arange(-25, 26, dtype=np.float32)
    kernel = np.exp(-(kernel_x**2)/(2*9.0**2)); kernel /= kernel.sum()
    line = np.convolve(np.r_[line[-25:], line, line[:25]], kernel, mode='valid')
    line = (line - line.mean()) / max(line.std(), 1e-5)
    xi = np.clip(xw.astype(np.int32), 0, w-1)
    fibres = line[xi] * 6.0
    grain = (2.0 * np.sin(xw * 0.105 + phase)
             + 1.2 * np.sin(xw * 0.235 + phase * 2.1)
             + 0.65 * np.sin(xw * 0.49 + phase * 0.7) + fibres)
    fine = rng.normal(0, 0.9, (h, w)).astype(np.float32)

    # Sparse, soft dark growth lines; their slight waviness avoids a machined stripe look.
    streak = np.zeros((h, w), dtype=np.float32)
    for _ in range(15):
        x0 = rng.uniform(0, w)
        amp = rng.uniform(2.0, 4.6)
        width = rng.uniform(1.2, 4.0)
        curve = x0 + rng.uniform(1.0, 5.0) * np.sin(yy[:, 0] * rng.uniform(0.004, 0.014) + rng.uniform(0, math.tau))
        dist = xx - curve[:, None]
        streak += -amp * np.exp(-(dist * dist) / (2 * width * width))

    # A few very subtle elongated knots. They read as natural grain, not dark spots.
    knots = np.zeros((h, w), dtype=np.float32)
    for _ in range(2):
        kx = rng.uniform(w * 0.18, w * 0.82)
        ky = rng.uniform(h * 0.18, h * 0.82)
        rx = rng.uniform(7, 12)
        ry = rng.uniform(20, 34)
        r = np.sqrt(((xx-kx)/rx)**2 + ((yy-ky)/ry)**2)
        knots += -2.8 * np.exp(-r*r*1.7) + 1.4 * np.exp(-((r-1.0)/0.18)**2)

    value = cloud * 2.0 + cloud2 * 1.15 + grain + fine + streak + knots
    # Gentle lengthwise bands simulate natural colour shifts between growth layers.
    value += 1.0 * np.sin(yy * 0.018 + phase * 0.8)

    rgb = np.zeros((h, w, 3), dtype=np.float32)
    channel_weights = (1.00, 0.83, 0.66)
    for c in range(3):
        rgb[:, :, c] = base[c] + value * channel_weights[c]
    # Slightly darken the perimeter so the physical rounded edge reads as timber.
    edge_x = np.minimum(xx, w-1-xx) / (w * 0.5)
    edge_y = np.minimum(yy, h-1-yy) / (h * 0.5)
    edge = np.clip(np.minimum(edge_x, edge_y), 0, 1)
    edge_factor = 0.965 + 0.035 * edge
    rgb *= edge_factor[:, :, None]
    rgb = np.clip(rgb, 0, 255).astype(np.uint8)
    return Image.fromarray(rgb, 'RGB')


def make_texture_set() -> list[Image.Image]:
    return [make_wood_patch(2107 + idx * 71, base) for idx, (_, base) in enumerate(TILE_COLOURS)]


def mesh_bounds(mesh: Mesh):
    p = mesh.p
    xs, ys, zs = p[0::3], p[1::3], p[2::3]
    return ([min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)])


def write_sample_glb(path: Path, meshes: list[Mesh], texture_paths: list[Path]):
    """Write one embedded colour texture and material per shingle mesh."""
    blob = bytearray(); views = []; accessors = []; gltf_meshes = []; nodes = []

    def add_blob(data: bytes, target=None):
        while len(blob) % 4: blob.append(0)
        offset = len(blob); blob.extend(data)
        view = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(data)}
        if target: view['target'] = target
        views.append(view)
        return len(views)-1

    def accessor(data, ctype, typ, count, target=None, bounds=None):
        raw = struct.pack('<' + ctype * len(data), *data)
        vi = add_blob(raw, target)
        a = {'bufferView': vi, 'componentType': {'f':5126,'I':5125}[ctype], 'count': count, 'type': typ}
        if bounds: a['min'], a['max'] = bounds
        accessors.append(a)
        return len(accessors)-1

    for i, mesh in enumerate(meshes):
        pos = accessor(mesh.p, 'f', 'VEC3', len(mesh.p)//3, 34962, mesh_bounds(mesh))
        nor = accessor(mesh.n, 'f', 'VEC3', len(mesh.n)//3, 34962)
        uv = accessor(mesh.uv, 'f', 'VEC2', len(mesh.uv)//2, 34962)
        ind = accessor(mesh.i, 'I', 'SCALAR', len(mesh.i), 34963)
        gltf_meshes.append({'name': mesh.name, 'primitives': [{'attributes': {'POSITION':pos,'NORMAL':nor,'TEXCOORD_0':uv}, 'indices':ind, 'material':i}]})
        nodes.append({'name': mesh.name, 'mesh': i})

    images = []
    for i, texture_path in enumerate(texture_paths):
        image_view = add_blob(texture_path.read_bytes())
        images.append({'name': f'Sirap Ulin Grain {i+1}', 'bufferView': image_view, 'mimeType': 'image/png'})

    gltf = {
      'asset': {'version':'2.0','generator':'Rumah Lamin four-piece ulin colour sample'},
      'scene': 0,
      'scenes': [{'name':'Four Ulin Shingles - Colour Test','nodes':[0,1,2,3]}],
      'nodes': nodes,
      'meshes': gltf_meshes,
      'materials': [
        {'name': name, 'pbrMetallicRoughness': {'baseColorFactor':[1,1,1,1], 'baseColorTexture':{'index':i}, 'metallicFactor':0.0, 'roughnessFactor':0.87}}
        for i, (name, _) in enumerate(TILE_COLOURS)
      ],
      'textures':[{'sampler':0,'source':i} for i in range(len(images))],
      'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],
      'images':images,
      'accessors':accessors,'bufferViews':views,'buffers':[{'byteLength':len(blob)}]
    }
    jb = json.dumps(gltf, separators=(',',':')).encode('utf-8')
    while len(jb)%4: jb += b' '
    while len(blob)%4: blob.append(0)
    total = 12+8+len(jb)+8+len(blob)
    out = bytearray(struct.pack('<III',0x46546C67,2,total))
    out.extend(struct.pack('<II',len(jb),0x4E4F534A)); out.extend(jb)
    out.extend(struct.pack('<II',len(blob),0x004E4942)); out.extend(blob)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(out)
    return len(out)


def create_sample_meshes() -> list[Mesh]:
    # A small 2x2 roof patch on a 30-degree plane. Upper course sits just proud of lower course.
    uaxis = (1.0, 0.0, 0.0)
    vaxis = (0.0, 0.8660254, 0.5)
    naxis = (0.0, -0.5, 0.8660254)
    origin = (0.0, 0.0, 0.0)
    placements = [
      (-0.34, 0.00, 0.00, 0),
      ( 0.34, 0.00, 0.00, 1),
      (-0.34, 0.36, 0.020, 2),
      ( 0.34, 0.36, 0.020, 3),
    ]
    out = []
    for x, along, lift, mat_idx in placements:
        m = Mesh(f'SIRAP_SAMPLE_{mat_idx+1:02d}_{TILE_COLOURS[mat_idx][0].replace(" ", "_")}', mat_idx)
        append_tile(m, origin, uaxis, vaxis, naxis, x, along, TILE_L, z_lift=lift)
        # Map the complete scalloped outline into 0.02..0.98 so its negative lower UV
        # does not spill outside the image. Every tile has its own texture file.
        us = m.uv[0::2]; vs = m.uv[1::2]
        umin, umax = min(us), max(us)
        vmin, vmax = min(vs), max(vs)
        for j in range(0, len(m.uv), 2):
            u, v = m.uv[j], m.uv[j+1]
            m.uv[j] = 0.02 + 0.96 * ((u - umin) / max(1e-6, umax-umin))
            m.uv[j+1] = 0.02 + 0.96 * ((v - vmin) / max(1e-6, vmax-vmin))
        out.append(m)
    return out


def render_preview(meshes: list[Mesh], texture_paths: list[Path], path: Path):
    """Render four actual scalloped shingle silhouettes with their wood-grain bitmaps."""
    from PIL import ImageDraw, ImageFont

    W, H = 1500, 1040
    canvas = Image.new('RGB', (W, H), (37, 26, 19))
    draw = ImageDraw.Draw(canvas)
    try:
        title_font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 33)
        sub_font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 19)
    except OSError:
        title_font = sub_font = ImageFont.load_default()

    # Orthographic/isometric-like projection of the local roof surface.
    scale = 610.0
    cx, cy = 750.0, 650.0
    def project(x, y, z):
        return (int(round(cx + scale * (x + 0.42*y))),
                int(round(cy + scale * (0.18*x - 0.68*y - 0.70*z))))

    outline = [(-TILE_W/2,TILE_L), (TILE_W/2,TILE_L), (TILE_W/2,0.075),
               (TILE_W*0.42,-0.005), (TILE_W*0.24,-SCALLOP_DEPTH*0.72),
               (0.0,-SCALLOP_DEPTH), (-TILE_W*0.24,-SCALLOP_DEPTH*0.72),
               (-TILE_W*0.42,-0.005), (-TILE_W/2,0.075)]
    placements = [(-0.34,0.00,0.00), (0.34,0.00,0.00), (-0.34,0.36,0.020), (0.34,0.36,0.020)]

    # Thin inset board to make the wood colours easy to judge without scene lighting.
    draw.rounded_rectangle((35,145,1465,930), radius=28, fill=(48,34,25), outline=(100,72,50), width=2)

    for idx, ((x, along, lift), texture_path) in enumerate(zip(placements, texture_paths)):
        zbase = NORMAL_GAP + lift
        ztop = zbase + TILE_THICKNESS
        front_pts = [project(x+px, along+py, ztop) for px,py in outline]
        back_pts = [project(x+px, along+py, zbase) for px,py in outline]
        tex = Image.open(texture_path).convert('RGB')
        base_rgb = TILE_COLOURS[idx][1]

        # Solid perimeter walls; lower scalloped edge catches a slightly warmer edge colour.
        for j in range(len(outline)):
            k = (j+1) % len(outline)
            shade = 0.60 if j in (0,1,2,8) else 0.74
            side_col = tuple(int(c*shade) for c in base_rgb)
            draw.polygon([back_pts[j], back_pts[k], front_pts[k], front_pts[j]], fill=side_col, outline=(62,42,29))

        # Fill the full scalloped face with the corresponding wood bitmap. For this
        # review preview, a fitted patch is deliberately used instead of a perspective
        # renderer; the GLB itself contains the real UV-mapped image material.
        minx = max(0, min(pt[0] for pt in front_pts))
        maxx = min(W-1, max(pt[0] for pt in front_pts))
        miny = max(0, min(pt[1] for pt in front_pts))
        maxy = min(H-1, max(pt[1] for pt in front_pts))
        patch = tex.resize((max(1,maxx-minx+1), max(1,maxy-miny+1)), Image.Resampling.BICUBIC)
        fitted = Image.new('RGB', canvas.size, (0,0,0))
        fitted.paste(patch, (minx,miny))
        mask = Image.new('L', canvas.size, 0)
        ImageDraw.Draw(mask).polygon(front_pts, fill=255)
        canvas.paste(fitted, (0,0), mask)
        draw.line(front_pts+[front_pts[0]], fill=(68,43,28), width=3, joint='curve')
        draw.line(front_pts[3:8], fill=(191,145,101), width=3, joint='curve')

    draw.text((62,47), 'SAMPLE SIRAP ULIN 3D — 4 KEPING', font=title_font, fill=(246,232,211))
    draw.text((64,97), 'Cokelat kayu berlapis • serat memanjang halus • variasi warna antarkeping', font=sub_font, fill=(205,180,151))
    draw.text((64,960), '4 variasi: natural  |  hangat  |  tua  |  madu', font=sub_font, fill=(222,197,165))
    canvas.save(path)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    TEXTURE_DIR.mkdir(parents=True, exist_ok=True)
    TEXTURE_SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
    textures = make_texture_set()
    texture_paths = []
    for idx, (name, _) in enumerate(TILE_COLOURS):
        path = TEXTURE_SAMPLE_DIR / f'sirap_ulin_sample_{idx+1:02d}.png'
        textures[idx].save(path, optimize=True)
        texture_paths.append(path)
    # Keep a contact-sheet-like atlas for quick inspection, but GLB uses four separate images.
    atlas = Image.new('RGB',(1024,1024),(115,77,53))
    for idx, tex in enumerate(textures):
        atlas.paste(tex, ((idx%2)*512,(idx//2)*512))
    atlas.save(PUBLIC_ATLAS_OUT, optimize=True)
    meshes = create_sample_meshes()
    size = write_sample_glb(GLB_OUT, meshes, texture_paths)
    render_preview(meshes, texture_paths, PREVIEW_OUT)
    print(f'Created: {GLB_OUT} ({size:,} bytes)')
    print(f'Created textures: {TEXTURE_SAMPLE_DIR}')
    print(f'Created texture sheet: {PUBLIC_ATLAS_OUT}')
    print(f'Created: {PREVIEW_OUT}')
    print('Four separate solid shingle meshes; full roof model was not regenerated.')


if __name__ == '__main__':
    main()
