import glob, os
src = sorted(glob.glob(os.path.join(os.path.dirname(__file__) or '.', 'src', '*.js')))
js = "(function(){\n\"use strict\";\n" + "\n".join(open(f, encoding='utf-8').read() for f in src) + "\n})();\n"
html = open(os.path.join(os.path.dirname(__file__) or '.', 'index.src.html'), encoding='utf-8').read().replace('/*__GAME__*/', js)
open(os.path.join(os.path.dirname(__file__) or '.', 'index.html'), 'w', encoding='utf-8').write(html)
print('built', len(html), 'bytes from', len(src), 'files')
