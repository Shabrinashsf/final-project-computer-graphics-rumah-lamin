#!/usr/bin/env python3
"""Build 2D double-sided ornament planes and attach them to their source roof component GLBs.

The artwork remains a single transparent image plane per ornament. glTF material
`doubleSided: true` renders both sides without coplanar duplicate planes.
"""
from __future__ import annotations
import json, math, struct, shutil
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PARTS = ROOT / 'parts' / 'atap'
SOURCE_DIR = ROOT / 'resource' / 'roof' / 'ornament_source'

# Component-local placements. Coordinates use X=width, Y=up, Z=depth.
# The main roof has one large center crest and two enlarged end crests.
# The two small Usei-ridge crests are replaced by one horizontal front-fascia panel.
ASSETS = [
    {
        'name': 'Ornamen_Tengah_Atap',
        'source': '01_Ornamen_Tengah_Atap(3).png',
        'part': 'ornamen_2d_tengah.glb',
        'component': 'atap',
        'translation': [0.0, 3.46, -4.68],
        'width': 7.80,
        'description': 'Crest tengah atap utama; diperbesar 50 persen dari versi sebelumnya',
        'placement': 'component-local main ridge plane',
    },
    {
        'name': 'Ornamen_Ujung_Kiri',
        'source': '02_Ornamen_Ujung_Atap(2).png',
        'part': 'ornamen_2d_ujung_kiri.glb',
        'component': 'atap',
        'translation': [-13.70, 3.46, -4.68],
        'width': 4.40,
        'description': 'Crest ujung kiri; tepi luar disejajarkan dengan ujung bubungan atap utama',
        'placement': 'component-local main ridge plane',
    },
    {
        'name': 'Ornamen_Ujung_Kanan',
        'source': '02b_Ornamen_Ujung_Atap_Mirror(1).png',
        'part': 'ornamen_2d_ujung_kanan.glb',
        'component': 'atap',
        'translation': [13.70, 3.46, -4.68],
        'width': 4.40,
        'description': 'Crest ujung kanan; tepi luar disejajarkan dengan ujung bubungan atap utama',
        'placement': 'component-local main ridge plane',
    },
    {
        'name': 'Ornamen_Depan_Horizontal',
        'source': 'Ornamen_Depan_Horizontal.png',
        'part': 'ornamen_2d_depan_horizontal.glb',
        'component': 'atap_usei_tengah',
        'translation': [0.0, 0.14, 7.50],
        'width': 15.70,
        'repeat_x': 3.0,
        'description': 'Panel ornamen horizontal memenuhi seluruh lebar muka depan atap Usei tengah; tiga modul motif diperbesar dan diulang tanpa meregangkan proporsi gambar',
        'placement': 'component-local full-width front fascia plane',
    },
]


def crop_alpha(path: Path) -> Image.Image:
    im = Image.open(path).convert('RGBA')
    alpha = np.asarray(im.getchannel('A'))
    yy, xx = np.where(alpha > 8)
    if len(xx) == 0:
        raise ValueError(f'No visible alpha content: {path}')
    pad = 2
    box = (max(0, int(xx.min()) - pad), max(0, int(yy.min()) - pad),
           min(im.width, int(xx.max()) + pad + 1), min(im.height, int(yy.max()) + pad + 1))
    im = im.crop(box)
    if max(im.size) > 2048:
        scale = 2048 / max(im.size)
        im = im.resize((round(im.width * scale), round(im.height * scale)), Image.Resampling.LANCZOS)
    return im


def align4(buf: bytearray):
    while len(buf) % 4:
        buf.append(0)


def pack_glb(path: Path, cfg: dict, image: Image.Image):
    width = float(cfg['width'])
    repeat_x = float(cfg.get('repeat_x', 1.0))
    height = float(cfg.get('height', width * image.height / image.width / repeat_x))
    # Single XY plane, front-facing normal +Z; the source image is visible from both sides.
    positions = np.array([
        [-width/2, 0.0, 0.0],
        [ width/2, 0.0, 0.0],
        [ width/2, height, 0.0],
        [-width/2, height, 0.0],
    ], dtype='<f4')
    normals = np.array([[0,0,1]] * 4, dtype='<f4')
    # Repeat the original motif horizontally instead of stretching it across the full fascia.
    uvs = np.array([[0,1],[repeat_x,1],[repeat_x,0],[0,0]], dtype='<f4')
    indices = np.array([0,1,2,0,2,3], dtype='<u2')
    png_path = SOURCE_DIR / cfg['source']
    png_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(png_path, format='PNG', optimize=True)
    png_bytes = png_path.read_bytes()

    blob = bytearray()
    views = []
    def add_view(data: bytes, target=None):
        align4(blob)
        off = len(blob); blob.extend(data)
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target is not None: v['target'] = target
        views.append(v)
        return len(views)-1

    p_view = add_view(positions.tobytes(), 34962)
    n_view = add_view(normals.tobytes(), 34962)
    uv_view = add_view(uvs.tobytes(), 34962)
    i_view = add_view(indices.tobytes(), 34963)
    img_view = add_view(png_bytes)
    align4(blob)

    gltf = {
        'asset': {'version':'2.0', 'generator':'Rumah Lamin 2D double-sided ornament integration'},
        'scene': 0,
        'scenes': [{'name': cfg['name'], 'nodes':[0]}],
        'nodes': [{'name': cfg['name'], 'mesh':0}],
        'meshes': [{'name':cfg['name'], 'primitives':[{
            'attributes': {'POSITION':0, 'NORMAL':1, 'TEXCOORD_0':2},
            'indices':3, 'material':0, 'mode':4
        }]}],
        'materials': [{
            'name': cfg['name'] + '_DoubleSided',
            'pbrMetallicRoughness': {
                'baseColorTexture': {'index':0},
                'baseColorFactor':[1,1,1,1],
                'metallicFactor':0.0,
                'roughnessFactor':0.82,
            },
            'alphaMode':'BLEND',
            'doubleSided':True,
        }],
        'textures': [{'sampler':0, 'source':0}],
        'images': [{'bufferView':img_view, 'mimeType':'image/png'}],
        'samplers': [{'magFilter':9729, 'minFilter':9729, 'wrapS':10497 if repeat_x > 1.0 else 33071, 'wrapT':33071}],
        'accessors': [
            {'bufferView':p_view,'componentType':5126,'type':'VEC3','count':4,
             'min':positions.min(axis=0).tolist(),'max':positions.max(axis=0).tolist()},
            {'bufferView':n_view,'componentType':5126,'type':'VEC3','count':4},
            {'bufferView':uv_view,'componentType':5126,'type':'VEC2','count':4,
             'min':[0,0],'max':[repeat_x,1]},
            {'bufferView':i_view,'componentType':5123,'type':'SCALAR','count':6,'min':[0],'max':[3]},
        ],
        'bufferViews':views,
        'buffers':[{'byteLength':len(blob)}],
        'extras': {
            'assetName':cfg['name'],
            'description':cfg['description'],
            'construction':'One image plane; glTF material doubleSided=true; no coplanar duplicate.',
            'dimensions_m':{'width':width,'height':height,'physicalThickness':0.0},
            'textureRepeatX':repeat_x,
            'localAxes':'X width, Y vertical, Z normal; base at Y=0.',
            'componentLocalTranslation':cfg['translation'],
            'component':cfg['component'],
        }
    }
    jb = json.dumps(gltf, separators=(',',':')).encode('utf8')
    jb += b' ' * ((4-len(jb)%4)%4)
    align4(blob)
    total = 12 + 8 + len(jb) + 8 + len(blob)
    out = bytearray(struct.pack('<III',0x46546C67,2,total))
    out += struct.pack('<II',len(jb),0x4E4F534A) + jb
    out += struct.pack('<II',len(blob),0x004E4942) + blob
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(out)
    return height


def read_glb(path: Path):
    data = path.read_bytes()
    if data[:4] != b'glTF': raise ValueError(f'Not GLB: {path}')
    off=12; gltf=None; bin_chunk=b''
    while off < len(data):
        n, typ = struct.unpack_from('<I4s',data,off); off += 8
        chunk=data[off:off+n]; off += n
        if typ == b'JSON': gltf=json.loads(chunk.rstrip(b' \t\r\n\0'))
        elif typ == b'BIN\\0' or typ == b'BIN\x00': bin_chunk=chunk
    if gltf is None: raise ValueError(f'No JSON chunk: {path}')
    return gltf, bin_chunk


def write_glb(path: Path, gltf: dict, bin_data: bytes):
    gltf['buffers'][0]['byteLength'] = len(bin_data)
    jb = json.dumps(gltf,separators=(',',':')).encode('utf8')
    jb += b' ' * ((4-len(jb)%4)%4)
    b = bytearray(bin_data); align4(b)
    total = 12+8+len(jb)+8+len(b)
    out=bytearray(struct.pack('<III',0x46546C67,2,total))
    out += struct.pack('<II',len(jb),0x4E4F534A)+jb
    out += struct.pack('<II',len(b),0x004E4942)+b
    path.write_bytes(out)


def integrate_assets():
    """Attach each ornament to its source component so every build path preserves it.

    This is intentionally done in parts/<area>/, not in public/model/ after assembly.
    The normal buildModels() path and the roof-only builder therefore produce the same GLB.
    """
    by_component = {}
    for cfg in ASSETS:
        by_component.setdefault(cfg['component'], []).append(cfg)

    for component, configs in by_component.items():
        target = PARTS / f'{component}.glb'
        if not target.exists():
            raise FileNotFoundError(f'Missing source roof part: {target}. Run npm run gen:roof first.')
        base, base_bin = read_glb(target)
        roots = base['scenes'][base.get('scene', 0)]['nodes']
        if len(roots) != 1:
            raise RuntimeError(f'{target} must contain exactly one component root, found {len(roots)}')
        root = base['nodes'][roots[0]]
        root.setdefault('children', [])

        expected_names = {cfg['name'] for cfg in configs}
        existing_names = {
            n.get('name') for n in base.get('nodes', [])
            if (n.get('extras') or {}).get('lamin2DOrnament')
        }
        if existing_names == expected_names:
            print(f'SKIP: {len(expected_names)} ornaments already integrated into {target.name}.')
            continue
        if existing_names:
            raise RuntimeError(
                f'Partial 2D ornament integration in {target}: {sorted(existing_names)}. '
                'Regenerate the roof component before retrying.'
            )

        bin_out = bytearray(base_bin)
        if not base.get('buffers'):
            base['buffers'] = [{'byteLength': len(base_bin)}]

        for cfg in configs:
            src = PARTS / cfg['part']
            sg, sb = read_glb(src)
            while len(bin_out) % 4:
                bin_out.append(0)
            base_offset = len(bin_out)
            bin_out.extend(sb)
            offsets = {
                'bv': len(base.get('bufferViews', [])),
                'acc': len(base.get('accessors', [])),
                'img': len(base.get('images', [])),
                'tex': len(base.get('textures', [])),
                'samp': len(base.get('samplers', [])),
                'mat': len(base.get('materials', [])),
                'mesh': len(base.get('meshes', [])),
            }
            for bv in sg.get('bufferViews', []):
                item = dict(bv)
                item['buffer'] = 0
                item['byteOffset'] = int(item.get('byteOffset', 0)) + base_offset
                base.setdefault('bufferViews', []).append(item)
            for ac in sg.get('accessors', []):
                item = dict(ac)
                if 'bufferView' in item:
                    item['bufferView'] += offsets['bv']
                base.setdefault('accessors', []).append(item)
            for im in sg.get('images', []):
                item = dict(im)
                if 'bufferView' in item:
                    item['bufferView'] += offsets['bv']
                base.setdefault('images', []).append(item)
            for sampler in sg.get('samplers', []):
                base.setdefault('samplers', []).append(dict(sampler))
            for tex in sg.get('textures', []):
                item = dict(tex)
                if 'source' in item:
                    item['source'] += offsets['img']
                if 'sampler' in item:
                    item['sampler'] += offsets['samp']
                base.setdefault('textures', []).append(item)
            for material in sg.get('materials', []):
                item = json.loads(json.dumps(material))
                pbr = item.get('pbrMetallicRoughness', {})
                if pbr.get('baseColorTexture'):
                    pbr['baseColorTexture']['index'] += offsets['tex']
                for key in ('normalTexture', 'occlusionTexture', 'emissiveTexture'):
                    if item.get(key):
                        item[key]['index'] += offsets['tex']
                if pbr.get('metallicRoughnessTexture'):
                    pbr['metallicRoughnessTexture']['index'] += offsets['tex']
                base.setdefault('materials', []).append(item)
            for mesh in sg.get('meshes', []):
                item = json.loads(json.dumps(mesh))
                for primitive in item.get('primitives', []):
                    primitive['attributes'] = {
                        key: value + offsets['acc']
                        for key, value in primitive['attributes'].items()
                    }
                    if 'indices' in primitive:
                        primitive['indices'] += offsets['acc']
                    if 'material' in primitive:
                        primitive['material'] += offsets['mat']
                base.setdefault('meshes', []).append(item)

            src_roots = sg['scenes'][sg.get('scene', 0)]['nodes']
            if len(src_roots) != 1:
                raise RuntimeError(f'{src} must contain exactly one ornament mesh root')
            src_root = sg['nodes'][src_roots[0]]
            mesh_index = offsets['mesh'] + src_root['mesh']
            node_index = len(base['nodes'])
            base['nodes'].append({
                'name': cfg['name'],
                'mesh': mesh_index,
                'translation': cfg['translation'],
                'extras': {
                    'lamin2DOrnament': True,
                    'component': component,
                    'placement': cfg.get('placement', 'component-local plane'),
                    'doubleSided': True,
                    'source': cfg['source'],
                    'textureRepeatX': float(cfg.get('repeat_x', 1.0)),
                },
            })
            root['children'].append(node_index)

        write_glb(target, base, bin_out)
        print(f'INTEGRATED {len(configs)} ornaments into source part {target.name}')


def main():
    PARTS.mkdir(parents=True,exist_ok=True); SOURCE_DIR.mkdir(parents=True,exist_ok=True)
    heights=[]
    for cfg in ASSETS:
        src = SOURCE_DIR / cfg['source']
        if not src.exists(): raise FileNotFoundError(f'Missing motif source: {src}. Keep the ornament_source folder with the project.')
        im = crop_alpha(src)
        h=pack_glb(PARTS/cfg['part'],cfg,im)
        heights.append(h)
        print(f'BUILT {cfg["part"]}: {cfg["width"]:.3f} x {h:.3f} m; doubleSided=True')
    integrate_assets()
    print(f'INTEGRATED {len(ASSETS)} ornaments into source roof parts')

if __name__=='__main__': main()
