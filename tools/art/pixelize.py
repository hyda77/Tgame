"""고해상도 캐릭터 그림을 도트(픽셀아트) 스프라이트로 바꾼다. 머리를 몸에 합쳐서 한 장으로 굽는다.

사용: python3 tools/art/pixelize.py
입력: assets/art/modular/ (몸·동작 그림), public/art/modular/head_NN.png (머리), src/data/modular.json (머리 위치)
출력: public/art/pix/atlas.png + atlas.json (모든 직업 x 동작 x 머리 x 색 조합)
도트 하나 = 원본 캔버스(1254) 기준 약 16칸. 한 장은 78x78.
머리 색 변형: 0 = 원본, 1 = 어두운 머리(갈색·검정), 2 = 밝은 머리(은빛).
"""
import colorsys
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
SRC = os.path.join(ROOT, 'assets', 'art', 'modular')
HEADS = os.path.join(ROOT, 'public', 'art', 'modular')
OUT = os.path.join(ROOT, 'public', 'art', 'pix')
CANVAS = 1254
PX = 78
COLORS = 30
OUTLINE = (32, 22, 24)
VARIANTS = 3

DATA = json.load(open(os.path.join(ROOT, 'src', 'data', 'modular.json'), encoding='utf-8'))


def load(path: str) -> Image.Image:
    im = Image.open(path).convert('RGBA')
    return im if im.size == (CANVAS, CANVAS) else im.resize((CANVAS, CANVAS), Image.LANCZOS)


def recolor(head: Image.Image, variant: int) -> Image.Image:
    """머리카락(채도 높은 금·주황 계열)만 색을 바꾼다. 피부·눈은 그대로."""
    if variant == 0:
        return head
    a = np.asarray(head).astype(np.float32) / 255.0
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    # 색상(도) 대략: 금·주황 = 20~65
    delta = mx - mn
    h = np.zeros_like(mx)
    m = delta > 1e-3
    rc = m & (mx == r)
    gc = m & (mx == g) & ~rc
    h[rc] = (60 * ((g - b)[rc] / delta[rc])) % 360
    h[gc] = 60 * ((b - r)[gc] / delta[gc] + 2)
    hair = (sat > 0.55) & (h > 25) & (h < 62) & (mx > 0.45)
    out = a.copy()
    if variant == 1:  # 어두운 갈색
        out[..., :3][hair] = a[..., :3][hair] * np.array([0.42, 0.32, 0.28], np.float32) / 0.5
    else:  # 은빛
        lum = (0.3 * r + 0.59 * g + 0.11 * b)[hair][:, None]
        out[..., :3][hair] = np.clip(lum * 0.9 + 0.35, 0, 1) * np.array([0.96, 0.98, 1.05], np.float32)
    out = np.clip(out, 0, 1)
    return Image.fromarray((out * 255).astype(np.uint8), 'RGBA')


def head_layer(head_img: Image.Image, dx: float, dy: float, rot: float) -> Image.Image:
    t = DATA['headTransform']
    w = round(CANVAS * t['scale'])
    h = head_img.resize((w, w), Image.LANCZOS)
    layer = Image.new('RGBA', (CANVAS, CANVAS), (0, 0, 0, 0))
    x, y = round(t['x'] + dx), round(t['y'] + dy)
    layer.alpha_composite(h, (x, y)) if 0 <= x and 0 <= y and x + w <= CANVAS and y + w <= CANVAS else layer.paste(h, (x, y), h)
    if rot:
        cx = x + DATA['headPivot']['x'] / CANVAS * w
        cy = y + DATA['headPivot']['y'] / CANVAS * w
        layer = layer.rotate(-rot, resample=Image.BICUBIC, center=(cx, cy))
    return layer


def pixelize(im: Image.Image) -> Image.Image:
    a = np.asarray(im).astype(np.float32)
    pre = a.copy()
    pre[..., :3] *= pre[..., 3:4] / 255.0
    small = Image.fromarray(pre.astype(np.uint8), 'RGBA').resize((PX, PX), Image.BOX)
    s = np.asarray(small).astype(np.float32)
    alpha = s[..., 3:4] / 255.0
    rgb = np.where(alpha > 0, s[..., :3] / np.maximum(alpha, 1e-3), 0).clip(0, 255)
    mask = alpha[..., 0] > 0.5
    # 떨어진 점 하나짜리 잡티 지우기
    nb = ndimage.convolve(mask.astype(np.int32), np.ones((3, 3), np.int32), mode='constant') - mask
    mask &= nb >= 2
    flat = Image.fromarray(rgb.astype(np.uint8), 'RGB').quantize(COLORS, Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    out = np.zeros((PX, PX, 4), np.uint8)
    out[..., :3] = np.asarray(flat)
    out[..., 3] = np.where(mask, 255, 0)
    # 안쪽 가장자리 한 칸을 윤곽색과 섞어 하나로 이어진 외곽선을 만든다
    edge = mask & ~ndimage.binary_erosion(mask, structure=np.ones((3, 3)))
    out[edge, :3] = (out[edge, :3] * 0.55 + np.array(OUTLINE) * 0.45).astype(np.uint8)
    ring = ndimage.binary_dilation(mask, structure=np.ones((3, 3))) & ~mask
    out[ring, :3] = OUTLINE
    out[ring, 3] = 255
    return Image.fromarray(out, 'RGBA')


def frame_list():
    """(이름, 몸 그림 경로, 머리 위치) 목록. 이름은 '<직업>:<동작>'"""
    frames = []
    for cls, f in DATA['bodies'].items():
        frames.append((f'{cls}:idle', os.path.join(SRC, os.path.basename(f)), (0, 0, 0)))
    for cls, poses in DATA['poses'].items():
        for pose, v in poses.items():
            frames.append((f'{cls}:{pose}', os.path.join(SRC, os.path.basename(v['file'])), (v['head']['dx'], v['head']['dy'], v['head']['rot'])))
    for cls, anims in DATA['anims'].items():
        for name, a in anims.items():
            for i, v in enumerate(a['frames']):
                frames.append((f'{cls}:{name}{i}', os.path.join(SRC, 'anim', os.path.basename(v['file'])), (v['head']['dx'], v['head']['dy'], v['head']['rot'])))
    return frames


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):  # 예전 낱장 그림 정리
        p = os.path.join(OUT, f)
        if os.path.isfile(p):
            os.remove(p)
        else:
            for g in os.listdir(p):
                os.remove(os.path.join(p, g))
            os.rmdir(p)
    frames = frame_list()
    heads = [load(os.path.join(HEADS, os.path.basename(h['file']))) for h in DATA['heads']]
    cols = len(heads) * VARIANTS
    sheet = Image.new('RGBA', (cols * PX, len(frames) * PX), (0, 0, 0, 0))
    atlas = {}
    for r, (name, path, (dx, dy, rot)) in enumerate(frames):
        body = load(path)
        for hi, head in enumerate(heads):
            for v in range(VARIANTS):
                comp = head_layer(recolor(head, v), dx, dy, rot)
                comp.alpha_composite(body)  # 머리는 몸 뒤: 몸을 위에 얹는다
                c = hi * VARIANTS + v
                sheet.paste(pixelize(comp), (c * PX, r * PX))
                atlas[f'{name}:{hi}:{v}'] = {'frame': {'x': c * PX, 'y': r * PX, 'w': PX, 'h': PX}, 'rotated': False, 'trimmed': False, 'spriteSourceSize': {'x': 0, 'y': 0, 'w': PX, 'h': PX}, 'sourceSize': {'w': PX, 'h': PX}}
    sheet.save(os.path.join(OUT, 'atlas.png'), optimize=True)
    json.dump({'frames': atlas, 'meta': {'image': 'atlas.png', 'size': {'w': sheet.width, 'h': sheet.height}, 'scale': '1'}, 'variants': VARIANTS, 'heads': len(heads)}, open(os.path.join(OUT, 'atlas.json'), 'w'), separators=(',', ':'))
    print(f'{len(atlas)}장 도트 그림 -> {os.path.relpath(OUT, ROOT)}/atlas.png', file=sys.stderr)


if __name__ == '__main__':
    main()
