"""고해상도 캐릭터 그림을 도트(픽셀아트) 스프라이트로 바꾼다.

사용: python3 tools/art/pixelize.py
입력: assets/art/modular/ (몸·동작 그림), public/art/modular/head_NN.png (머리)   출력: public/art/pix/ (도트 PNG)
도트 하나 = 원본 캔버스(1254) 기준 약 16칸. 몸 캔버스는 78x78, 머리는 40x40.
색 수를 줄이고(팔레트), 바깥에 어두운 1칸 윤곽선을 두른다.
"""
import glob
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
SRC = os.path.join(ROOT, 'assets', 'art', 'modular')
OUT = os.path.join(ROOT, 'public', 'art', 'pix')
BODY_PX = 78  # 몸 캔버스 한 변(도트)
HEAD_PX = 40  # 머리 캔버스 한 변(도트) ≈ 78 * 0.51
COLORS = 28
OUTLINE = (32, 22, 24)


def pixelize(path: str, size: int) -> Image.Image:
    im = Image.open(path).convert('RGBA')
    a = np.asarray(im).astype(np.float32)
    # 투명 가장자리 색이 번지지 않게 알파를 곱한 값으로 줄인다
    pre = a.copy()
    pre[..., :3] *= pre[..., 3:4] / 255.0
    small = Image.fromarray(pre.astype(np.uint8), 'RGBA').resize((size, size), Image.BOX)
    s = np.asarray(small).astype(np.float32)
    alpha = s[..., 3:4] / 255.0
    rgb = np.where(alpha > 0, s[..., :3] / np.maximum(alpha, 1e-3), 0).clip(0, 255)
    mask = alpha[..., 0] > 0.5
    # 팔레트 줄이기 (보이는 칸만)
    flat = Image.fromarray(rgb.astype(np.uint8), 'RGB').quantize(COLORS, Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    out = np.zeros((size, size, 4), np.uint8)
    out[..., :3] = np.asarray(flat)
    out[..., 3] = np.where(mask, 255, 0)
    # 바깥 윤곽선 1칸 (몸 안쪽 윤곽은 원본의 굵은 선이 이미 있다)
    ring = ndimage.binary_dilation(mask, structure=np.ones((3, 3))) & ~mask
    out[ring, :3] = OUTLINE
    out[ring, 3] = 255
    return Image.fromarray(out, 'RGBA')


def main() -> None:
    os.makedirs(os.path.join(OUT, 'anim'), exist_ok=True)
    jobs = []
    for f in glob.glob(os.path.join(SRC, 'body_*.png')):
        jobs.append((f, os.path.join(OUT, os.path.basename(f)), BODY_PX))
    for f in glob.glob(os.path.join(SRC, 'anim', '*.png')):
        jobs.append((f, os.path.join(OUT, 'anim', os.path.basename(f)), BODY_PX))
    for f in glob.glob(os.path.join(ROOT, 'public', 'art', 'modular', 'head_[0-9][0-9].png')):
        jobs.append((f, os.path.join(OUT, os.path.basename(f)), HEAD_PX))
    for src, dst, size in sorted(jobs):
        pixelize(src, size).save(dst)
    print(f'{len(jobs)}개 도트 그림 생성 -> {os.path.relpath(OUT, ROOT)}', file=sys.stderr)


if __name__ == '__main__':
    main()
