#!/usr/bin/env python3
"""첨부 사진에서 크리스마스 트리(별·전구·잎·기둥)를 투명 PNG로 추출한다."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

SRC = '../attachments/2026-11-30/IMG_1063-1866c54a5f8342d39dd5d4fe135b9dee.jpg'
OUT = 'assets/christmas-tree.png'

im = Image.open(SRC).convert('RGB')
a = np.asarray(im).astype(np.float32)
h, w, _ = a.shape

# --- 배경색(행별) 추정: 좌우 여백의 중앙값 -------------------------------
left = a[:, 0:150, :].reshape(h, -1, 3)
right = a[:, w - 150:w, :].reshape(h, -1, 3)
bg = np.median(np.concatenate([left, right], axis=1), axis=1)  # (h,3)

R, G, B = a[:, :, 0], a[:, :, 1], a[:, :, 2]
lum = 0.299 * R + 0.587 * G + 0.114 * B
bg_lum = (0.299 * bg[:, 0] + 0.587 * bg[:, 1] + 0.114 * bg[:, 2])[:, None]

# --- 1) 트리 씨앗: 잎·기둥(어두움) + 별·전구(노랑) --------------------------
darker = bg_lum - lum
warmth = (R - B)
seed = (darker > 20) | ((warmth > 45) & (R > 170))
seed = ndi.binary_closing(seed, np.ones((7, 7)))
lab, n = ndi.label(seed)
sizes = ndi.sum(seed, lab, range(1, n + 1))
main = (lab == (int(np.argmax(sizes)) + 1))
main = ndi.binary_fill_holes(ndi.binary_closing(main, np.ones((15, 15))))
print('main component px', int(main.sum()))

allowed = ndi.binary_dilation(main, np.ones((9, 9)))
allowed = ndi.binary_fill_holes(allowed)

# --- 2) 알파: 부드러운 경계 ------------------------------------------------
dark_a = np.clip((darker - 2.0) / 30.0, 0.0, 1.0)
warm_a = np.clip((warmth - 18.0) / 40.0, 0.0, 1.0) * np.clip((R - 120.0) / 60.0, 0.0, 1.0)
alpha = np.clip(np.maximum(dark_a, warm_a), 0.0, 1.0)
alpha = ndi.gaussian_filter(alpha, 0.5)
alpha = alpha * allowed

# 트리 위에 겹친 눈송이(밝은 점)는 잎으로 메운다 — 알파 1로
solid = ndi.binary_fill_holes(alpha > 0.55)
solid = ndi.binary_opening(solid, np.ones((3, 3)))
solid = ndi.binary_closing(solid, np.ones((9, 9)))
solid = ndi.binary_fill_holes(solid)
alpha = np.maximum(alpha, solid.astype(np.float32))
alpha = np.clip(alpha, 0.0, 1.0)

# 눈 언덕 아래(기둥 끝 1516 / 눈 1535)는 제외
ys = np.arange(h)[:, None].astype(np.float32)
alpha = alpha * np.clip((1528.0 - ys) / 18.0, 0.0, 1.0)

# --- 2.5) 트리 밑동의 밝은 안개(눈 빛 번짐)는 버린다 -----------------------
mist = (alpha < 0.9) & (lum > bg_lum - 4) & (warmth < 30)
alpha = np.where(mist, 0.0, alpha)
alpha = np.clip(alpha * 1.06, 0.0, 1.0)

# --- 3) 가장자리 색 정리: 반투명 픽셀은 가장 가까운 불투명 픽셀 색을 쓴다 --
solid = alpha > 0.92
if not solid.any():
    raise SystemExit('no solid pixels')
_, idx = ndi.distance_transform_edt(~solid, return_indices=True)
nearest = a[idx[0], idx[1]]
col = np.where(solid[:, :, None], a, nearest)

rgba = np.zeros((h, w, 4), dtype=np.uint8)
rgba[:, :, :3] = np.clip(col, 0, 255).astype(np.uint8)
rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

out = Image.fromarray(rgba, 'RGBA')
bbox = out.split()[3].getbbox()
print('alpha bbox', bbox)
out = out.crop(bbox)
print('cropped size', out.size)

# --- 4) 밑동에 눈더미: 기둥 끝이 눈에 잠기게 한다 --------------------------
cw, ch = out.size
pad = 170
canvas = Image.new('RGBA', (cw, ch + pad), (0, 0, 0, 0))
canvas.paste(out, (0, 0), out)

trunk_cx = cw // 2
mound_w, mound_h = int(cw * 0.60), 132
mound_top = ch - 44          # 기둥 끝보다 위에서 시작해 44px 잠기게
mask = Image.new('L', (cw, ch + pad), 0)
d = ImageDraw.Draw(mask)
d.ellipse((trunk_cx - mound_w // 2, mound_top,
           trunk_cx + mound_w // 2, mound_top + mound_h), fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(14))
snow = Image.new('RGBA', (cw, ch + pad), (255, 255, 255, 255))
snow.putalpha(mask.point(lambda v: int(v * 0.82)))
canvas = Image.alpha_composite(canvas, snow)

# 눈더미 위쪽에 옅은 그림자
alpha = np.asarray(canvas.split()[3]).astype(np.float32) / 255.0
sh_mask = Image.new('L', (cw, ch + pad), 0)
d = ImageDraw.Draw(sh_mask)
d.ellipse((trunk_cx - mound_w // 2 + 8, mound_top - 26,
           trunk_cx + mound_w // 2 - 8, mound_top + 44), fill=255)
sh_mask = sh_mask.filter(ImageFilter.GaussianBlur(26))
shadow = Image.new('RGBA', (cw, ch + pad), (168, 190, 197, 255))
shadow.putalpha(sh_mask.point(lambda v: int(v * 0.22)))
canvas = Image.alpha_composite(canvas, shadow)
out = canvas

target_h = 880
if out.height > target_h:
    ratio = target_h / out.height
    out = out.resize((round(out.width * ratio), target_h), Image.LANCZOS)
print('final size', out.size)
out.save(OUT, optimize=True)
print('saved', OUT)
out.save(OUT.replace('.png', '.webp'), 'WEBP', quality=88, method=6)
print('saved webp')


def preview(color, name):
    canvas = Image.new('RGB', (out.width + 80, out.height + 80), color)
    canvas.paste(out, (40, 40), out)
    canvas.save(name)


preview((147, 173, 177), 'tools/preview-tree-blue.png')
preview((243, 244, 238), 'tools/preview-tree-ivory.png')
print('preview ok')
