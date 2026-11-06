import glob, os, hashlib
src = sorted(glob.glob(os.path.join(os.path.dirname(__file__) or '.', 'src', '*.js')))
js = "(function(){\n\"use strict\";\n" + "\n".join(open(f, encoding='utf-8').read() for f in src) + "\n})();\n"
tpl = open(os.path.join(os.path.dirname(__file__) or '.', 'index.src.html'), encoding='utf-8').read()
stamp = hashlib.sha1((js + tpl).encode('utf-8')).hexdigest()[:10]
html = tpl.replace('/*__GAME__*/', js).replace('__BUILD__', stamp)
open(os.path.join(os.path.dirname(__file__) or '.', 'index.html'), 'w', encoding='utf-8').write(html)
print('built', len(html), 'bytes from', len(src), 'files')
