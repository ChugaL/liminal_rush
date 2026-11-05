# usage: imgdiff.py base.png noise.png img1.png [img2.png ...]
# For every imgN: share of pixels whose luminance differs from base by > 24, ignoring pixels that already flicker between
# base and noise (same scene re-rendered), plus the bounding box of the changed area (fractions of the frame).
import sys
from PIL import Image, ImageChops, ImageFilter
L = lambda p: Image.open(p).convert("L")
base, noise = L(sys.argv[1]), L(sys.argv[2])
flick = ImageChops.difference(base, noise).point(lambda v: 255 if v > 24 else 0)
W, H = base.size
for p in sys.argv[3:]:
    d = ImageChops.difference(base, L(p)).point(lambda v: 255 if v > 24 else 0)
    d = ImageChops.subtract(d, flick)
    n = d.histogram()[255]; bb = d.getbbox()
    print("%.5f %s" % (n / (W * H), ",".join("%.3f" % v for v in ((bb[0] / W, bb[1] / H, bb[2] / W, bb[3] / H) if bb else (0, 0, 0, 0)))))
