"""Ghép cặp loa tháp vào hai bên quầy tư vấn trong showroom.jpg.

Chạy lại (cần Pillow + numpy), từ thư mục gốc repo:
  python3 scripts/showroom/ghep.py scripts/showroom/loa-thap.png scripts/showroom/showroom-goc.jpg public/showroom.jpg
showroom-goc.jpg là ảnh sảnh gốc chưa có loa; loa-thap.png là cặp loa đã tách nền.
"""
import sys
from PIL import Image, ImageFilter, ImageEnhance
import numpy as np

loa_path, goc_path, out_path = sys.argv[1:4]
preview = len(sys.argv) > 4

loa = Image.open(loa_path).convert("RGBA")
room = Image.open(goc_path).convert("RGB")

def cat(box):
    im = loa.crop(box)
    a = np.asarray(im).copy()
    a[..., 3] = np.where(a[..., 3] < 8, 0, a[..., 3])
    im = Image.fromarray(a)
    return im.crop(im.getbbox())

L = cat((360, 0, 620, 752))
R = cat((1472, 0, 1732, 752))

def relight(im, side):
    """Make the glossy black speaker sit in the dim, warm room."""
    a = np.asarray(im).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3:]
    h, w = rgb.shape[:2]
    rgb *= 0.62                                   # darker room than studio shot
    # warm tint (room light is ~3000K)
    rgb *= np.array([1.10, 0.97, 0.80], np.float32)
    # top-down falloff: spots above, floor darker
    yy = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    rgb *= (1.08 - 0.38 * yy)
    # warm rim on the side facing the lit back wall / desk glow (inner side)
    xx = np.linspace(0, 1, w, dtype=np.float32)[None, :, None]
    inner = xx if side == "L" else 1 - xx
    rim = np.clip((inner - 0.80) / 0.20, 0, 1) ** 2
    rgb += rim * np.array([38, 24, 10], np.float32) * (1 - 0.6 * yy)
    a[..., :3] = np.clip(rgb, 0, 255)
    return Image.fromarray(a.astype(np.uint8))

def place(base, spk, side, foot_xy, height):
    """foot_xy = image point under the centre of the speaker's base."""
    s = height / spk.height
    spk = spk.resize((round(spk.width * s), round(height)), Image.LANCZOS)
    spk = relight(spk, side)
    w, h = spk.size
    fx, fy = foot_xy
    x0, y0 = round(fx - w / 2), round(fy - h)

    # contact + soft shadow on the floor (light comes from above / slightly behind)
    sh = Image.new("L", base.size, 0)
    from PIL import ImageDraw
    d = ImageDraw.Draw(sh)
    d.ellipse([fx - w * 0.85, fy - h * 0.035, fx + w * 0.85, fy + h * 0.06], fill=150)
    sh = sh.filter(ImageFilter.GaussianBlur(h * 0.05))
    d2 = ImageDraw.Draw(sh2 := Image.new("L", base.size, 0))
    d2.ellipse([fx - w * 0.52, fy - h * 0.012, fx + w * 0.52, fy + h * 0.018], fill=210)
    sh2 = sh2.filter(ImageFilter.GaussianBlur(max(1.2, h * 0.012)))
    shadow = np.maximum(np.asarray(sh, np.float32), np.asarray(sh2, np.float32)) / 255
    b = np.asarray(base).astype(np.float32)
    b *= (1 - 0.75 * shadow[..., None])
    base = Image.fromarray(np.clip(b, 0, 255).astype(np.uint8))

    # faint reflection in the glossy floor
    refl = spk.transpose(Image.FLIP_TOP_BOTTOM)
    ra = np.asarray(refl).astype(np.float32)
    fade = np.clip(1 - np.linspace(0, 1, h) / 0.35, 0, 1) ** 1.6
    ra[..., 3] *= 0.20 * fade[:, None]
    ra[..., :3] *= 0.8
    refl = Image.fromarray(ra.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6))
    base = base.convert("RGBA")
    base.alpha_composite(refl, (x0, round(fy) - 2))
    base.alpha_composite(spk, (x0, y0))
    return base.convert("RGB")

# Floor geometry (from the render): horizon ~ y 425, back-wall floor line ~ y 535,
# reception desk 800..1000 x, ~55 px tall (≈1 m).  Speakers ≈1.35 m tall, standing
# a little in front of the desk line, one each side.
foot_y = 556
px_per_m = (foot_y - 425) / 2.0        # camera ~2 m high -> 55 px/m at the wall
height = 1.45 * 1.5 * px_per_m   # bạn muốn to hơn 1,5 lần (2026-12-13)
lat = 2.75 * px_per_m                  # 2.75 m from the room's centre line
cx = 900
out = place(room, L, "L", (cx - lat, foot_y), height)
out = place(out, R, "R", (cx + lat, foot_y), height)

out.save(out_path, quality=86, optimize=True, progressive=True)
if preview:
    out.crop((560, 300, 1240, 640)).resize((1360, 680), Image.LANCZOS).save(out_path.replace(".jpg", "-zoom.png"))
print(out_path, height, lat)
