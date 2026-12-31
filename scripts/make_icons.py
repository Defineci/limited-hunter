# Draws the crosshair icon. Needs: pip install pillow
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(__file__).resolve().parent.parent / "extension" / "icons"
out.mkdir(parents=True, exist_ok=True)
im = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.rounded_rectangle((0, 0, 511, 511), 112, fill="#2b1f66")
d.ellipse((92, 92, 420, 420), outline="#ffb224", width=40)
for box in [(236, 36, 276, 180), (236, 332, 276, 476), (36, 236, 180, 276), (332, 236, 476, 276)]:
    d.rounded_rectangle(box, 20, fill="#ffb224")
d.ellipse((214, 214, 298, 298), fill="#ffffff")
for size in (16, 48, 128):
    im.resize((size, size), Image.LANCZOS).save(out / f"icon{size}.png")
