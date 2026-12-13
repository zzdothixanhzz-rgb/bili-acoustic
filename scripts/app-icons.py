# Tạo biểu tượng app Bili_Acoustics (public/quan-ly/*.png) từ con dấu "Bili" của favicon.
# Chạy: python3 scripts/app-icons.py public/quan-ly   (cần Pillow và font Liberation Serif)
import sys
from PIL import Image, ImageDraw, ImageFont
OUT = sys.argv[1]
FONT = "/usr/share/fonts/truetype/liberation/LiberationSerif-BoldItalic.ttf"
GOLD = (201,163,90,255); CHAMP = (230,207,156,255); INK=(0,0,0,255); BG=(11,10,9,255)
S = 4  # supersample

def seal(size, full_bleed, scale):
    W = size*S
    im = Image.new("RGBA", (W,W), BG if full_bleed else (0,0,0,0))
    d = ImageDraw.Draw(im)
    c = W/2; r = W/2*scale
    d.ellipse([c-r, c-r, c+r, c+r], fill=INK, outline=GOLD, width=max(1,int(r*2/64*2)))
    r2 = r*25/31
    d.ellipse([c-r2, c-r2, c+r2, c+r2], outline=(201,163,90,110), width=max(1,int(r*2/64)))
    f = ImageFont.truetype(FONT, int(r*2*22/64*1.15))
    d.text((c, c+r*2*2/64), "Bili", font=f, fill=CHAMP, anchor="mm")
    return im.resize((size,size), Image.LANCZOS)

seal(192, False, 0.97).save(f"{OUT}/icon-192.png")
seal(512, False, 0.97).save(f"{OUT}/icon-512.png")
seal(512, True, 0.72).save(f"{OUT}/icon-maskable-512.png")
seal(180, True, 0.86).convert("RGB").save(f"{OUT}/apple-touch-icon.png")
# badge: white on transparent (Android small icon)
W=96*S; im=Image.new("RGBA",(W,W),(0,0,0,0)); d=ImageDraw.Draw(im)
f=ImageFont.truetype(FONT,int(W*0.44)); d.text((W/2,W/2+W*0.03),"Bili",font=f,fill=(255,255,255,255),anchor="mm")
im.resize((96,96),Image.LANCZOS).save(f"{OUT}/badge-96.png")
