# usage: imgstats.py img.png ... -> one JSON line per image with luminance statistics of the view region
# (x 10-90 %, y 12-78 %: HUD-free part of the frame) and of the view-model region (x 55-90 %, y 62-95 %).
import sys, json
from PIL import Image, ImageStat
def stats(im):
    h = im.histogram(); n = sum(h); acc = 0; pc = {}
    for v in range(256):
        acc += h[v]
        for p in (10, 50, 90):
            if p not in pc and acc >= n * p / 100: pc[p] = v
    st = ImageStat.Stat(im)
    return {"mean": round(st.mean[0], 2), "std": round(st.stddev[0], 2), "p10": pc[10], "p50": pc[50], "p90": pc[90], "dark": round(sum(h[:16]) / n, 4)}
for p in sys.argv[1:]:
    im = Image.open(p).convert("L"); W, H = im.size
    v = im.crop((int(W * 0.1), int(H * 0.12), int(W * 0.9), int(H * 0.78)))
    w = im.crop((int(W * 0.55), int(H * 0.62), int(W * 0.9), int(H * 0.95)))
    print(json.dumps({"view": stats(v), "wpn": stats(w)}))
