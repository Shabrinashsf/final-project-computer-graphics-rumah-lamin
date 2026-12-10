#!/usr/bin/env python3
# [RINGKASAN] TEKSTUR: mengolah foto kayu mentah (resource/textures-raw/) menjadi tekstur yang dimuat aplikasi (public/textures/<area>/): warna, normal map, roughness map.
"""Processes the raw wood textures in resource/textures-raw/ into the files the app loads
(public/textures/<area>/). Run: npm run textures   (needs Pillow: pip install pillow)

Per surface (see docs/contract.md, "Textures"):
  kayu_lantai   deck + stair treads   colour 1K, normal 512, roughness 512 (jati)
  kayu_tiang    pillars + support posts  colour 1K, roughness 512 (mahoni; its normal map is flat)
  kayu_dinding  wall cores, frames, railing  colour 512 (brightened), normal 512 derived from the colour
  kayu_rangka   roof frame            colour 512

The UV projection puts image-up along the vertical on walls/posts and image-right along x on
decks, so grain must run: along the image's vertical for posts, along its horizontal for decks.
`rotate` turns a texture 90 degrees to get there; its normal map is turned with it and the red /
green channels remapped (a rotated normal map needs rotated vectors, not just rotated pixels).
Normal maps are the OpenGL flavour (+Y up), which is what glTF expects. Roughness goes into the
green channel of a glTF metallic-roughness image (blue = metallic = 0).
"""
import os
import sys
from PIL import Image, ImageOps, ImageStat

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
RAW = os.path.join(ROOT, 'resource', 'textures-raw')
OUT = os.path.join(ROOT, 'public', 'textures')

# name -> (area folder, raw colour, raw normal, raw roughness, rotate, colour size, map size)
PBR = {
    'kayu_lantai': ('eksterior', 'exterior/kayu_lantai/teak-wood-grain_1k_color.jpg',
                    'exterior/kayu_lantai/teak-wood-grain_1k_normalgl.jpg',
                    'exterior/kayu_lantai/teak-wood-grain_1k_roughness.jpg', True, 1024, 512),
    'kayu_tiang': ('eksterior', 'exterior/kayu_tiang/mahogany-wood_1k_color.jpg',
                   'exterior/kayu_tiang/mahogany-wood_1k_normalgl.jpg',
                   'exterior/kayu_tiang/mahogany-wood_1k_roughness.jpg', True, 1024, 512),
}
COLOUR_ONLY = {
    'kayu_dinding': ('eksterior', 'exterior/kayu_dinding.jpg', 512),
    'kayu_rangka': ('interior', 'interior/kayu_rangka.jpg', 512),
}


def load(rel):
    path = os.path.join(RAW, rel)
    if not os.path.exists(path):
        sys.exit(f'missing raw texture: resource/textures-raw/{rel}')
    return Image.open(path)


def save(img, area, name, **kw):
    folder = os.path.join(OUT, area)
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, name)
    img.save(path, 'JPEG', optimize=True, **kw)
    print(f'public/textures/{area}/{name}: {img.size[0]}x{img.size[1]}, {os.path.getsize(path) / 1024:.0f} KB')


def fit(img, size):
    return img if img.width == size else img.resize((size, size), Image.LANCZOS)


# Colour-only textures that are too dark for the surface they cover get a gain (the raw wall planks
# average about 72/55/41 in sRGB, so the outer walls read almost black in daylight), and a normal
# map derived from the colour: dark grain lines and plank gaps become grooves.
# name -> (gain, normal strength)
DERIVE = {'kayu_dinding': (1.45, 2.0)}


def normal_from_colour(img, strength):
    """Height = luminance (dark = low); slopes by central differences, wrapped so it tiles."""
    lum = img.convert('L')
    w, h = lum.size
    px = lum.load()
    out = Image.new('RGB', (w, h))
    po = out.load()
    for y in range(h):
        for x in range(w):
            dx = (px[(x + 1) % w, y] - px[(x - 1) % w, y]) / 255.0
            dy = (px[x, (y + 1) % h] - px[x, (y - 1) % h]) / 255.0
            # OpenGL flavour (+Y up, image rows go down): n = normalize(-dx, +dy, 1/strength)
            nx, ny, nz = -dx * strength, dy * strength, 1.0
            l = (nx * nx + ny * ny + nz * nz) ** 0.5
            po[x, y] = tuple(int(round((v / l * 0.5 + 0.5) * 255)) for v in (nx, ny, nz))
    return out


for name, (area, color, size) in COLOUR_ONLY.items():
    c = fit(load(color).convert('RGB'), size)
    if name in DERIVE:
        gain, strength = DERIVE[name]
        save(normal_from_colour(c, strength), area, f'{name}_n.jpg', quality=88, subsampling=0)
        c = c.point(lambda v: min(255, int(v * gain)))
    save(c, area, f'{name}.jpg', quality=82)

for name, (area, color, normal, rough, rotate, csize, msize) in PBR.items():
    c = load(color).convert('RGB')
    n = load(normal).convert('RGB')
    r = load(rough).convert('L')
    if rotate:
        c, n, r = (im.transpose(Image.ROTATE_90) for im in (c, n, r))   # 90 deg counter-clockwise
        red, green, blue = n.split()
        # vector (x, y) turns to (-y, x): new red = 1 - old green, new green = old red
        n = Image.merge('RGB', (ImageOps.invert(green), red, blue))
    save(fit(c, csize), area, f'{name}.jpg', quality=82)
    flat = max(ImageStat.Stat(n).stddev[:2]) < 3     # a (nearly) flat normal map does nothing: skip it
    stale = os.path.join(OUT, area, f'{name}_n.jpg')
    if flat:
        print(f'{name}: normal map is flat (std < 3), skipped')
        if os.path.exists(stale):
            os.remove(stale)
    else:
        save(fit(n, msize), area, f'{name}_n.jpg', quality=88, subsampling=0)
    zero = Image.new('L', r.size, 0)
    one = Image.new('L', r.size, 255)
    save(fit(Image.merge('RGB', (one, r, zero)), msize), area, f'{name}_mr.jpg', quality=88, subsampling=0)
