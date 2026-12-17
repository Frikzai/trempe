"""Minimal GLB reader (pure Python + numpy) used by the verification step.
Reports data exactly as three.js will see it (glTF space, +Y up)."""
import json, struct
import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF' and version == 2, 'not a glb v2'
    off = 12
    js = None
    binc = None
    while off < length:
        clen, ctype = struct.unpack_from('<I4s', data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == b'JSON':
            js = json.loads(chunk.decode('utf8'))
        elif ctype == b'BIN\x00':
            binc = chunk
        off += 8 + clen
    return js, binc


def accessor(js, binc, idx):
    a = js['accessors'][idx]
    bv = js['bufferViews'][a['bufferView']]
    dt = CT[a['componentType']]
    nc = NC[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', 0)
    cnt = a['count']
    isz = np.dtype(dt).itemsize * nc
    if stride and stride != isz:
        raw = np.frombuffer(binc, dtype=np.uint8, count=stride * cnt, offset=start)
        arr = np.lib.stride_tricks.as_strided(raw, shape=(cnt, isz), strides=(stride, 1)).copy()
        return arr.view(dt).reshape(cnt, nc)
    return np.frombuffer(binc, dtype=dt, count=cnt * nc, offset=start).reshape(cnt, nc)


def summarize(path):
    js, binc = read_glb(path)
    mats = [m.get('name', '?') for m in js.get('materials', [])]
    out = []
    for node in js.get('nodes', []):
        if 'mesh' not in node:
            continue
        mesh = js['meshes'][node['mesh']]
        tris = 0
        mn = np.array([1e9] * 3)
        mx = np.array([-1e9] * 3)
        pmats = []
        nverts = 0
        uv_ok = True
        for pr in mesh['primitives']:
            pos = accessor(js, binc, pr['attributes']['POSITION']).astype(float)
            nverts += len(pos)
            mn = np.minimum(mn, pos.min(0))
            mx = np.maximum(mx, pos.max(0))
            if 'indices' in pr:
                tris += js['accessors'][pr['indices']]['count'] // 3
            else:
                tris += len(pos) // 3
            if 'material' in pr:
                pmats.append(mats[pr['material']])
            if 'TEXCOORD_0' not in pr['attributes'] or 'NORMAL' not in pr['attributes']:
                uv_ok = False
        out.append(dict(
            name=node.get('name', '?'),
            translation=node.get('translation', [0, 0, 0]),
            rotation=node.get('rotation', [0, 0, 0, 1]),
            scale=node.get('scale', [1, 1, 1]),
            has_children=bool(node.get('children')),
            tris=int(tris), verts=int(nverts),
            bbox_min=[round(float(v), 4) for v in mn],
            bbox_max=[round(float(v), 4) for v in mx],
            materials=pmats, uv_normals=uv_ok))
    return js, out, mats
