import base64
import json, os
# version rule (from 7.18.10 on): last number 1-10, then rolls into the middle (x.y.10 -> x.(y+1).1);
# middle number 1-20, then rolls into the first (x.20.10 -> (x+1).1.1). A build must be the same version as
# the last shipped one, or the next one under this rule. Checked against electron/last-release.txt when present.
def succ(v):
    x, y, z = map(int, v.split('.'))
    return f"{x}.{y}.{z+1}" if z < 10 else (f"{x}.{y+1}.1" if y < 20 else f"{x+1}.1.1")
VER = json.load(open('../electron/package.json', encoding='utf-8'))['version'] if os.path.exists('../electron/package.json') else '7.19.3'
if os.path.exists('../electron/last-release.txt'):
    LAST = open('../electron/last-release.txt', encoding='utf-8').read().strip()
    if VER not in (LAST, succ(LAST)):
        raise SystemExit(f"build stopped: version {VER} is not the same as or the next after the last shipped {LAST} (next is {succ(LAST)})")
h=open('src.html',encoding='utf-8').read().replace('{{VERSION}}',VER)
def rd(p): return open(p,encoding='utf-8').read()
for k,v in {'PDFLIB':rd('node_modules/pdf-lib/dist/pdf-lib.min.js'),'PDFJS':rd('node_modules/pdfjs-dist/build/pdf.min.js'),'FONTKIT':rd('node_modules/@pdf-lib/fontkit/dist/fontkit.umd.min.js'),
 'WORKER_B64':base64.b64encode(open('node_modules/pdfjs-dist/build/pdf.worker.min.js','rb').read()).decode(),
 'ENGINE':rd('engine.js'),'CUTCORE':rd('cutcore.js'),'APP':(lambda a:a[:a.rstrip().rindex('}')]+'\n'+rd('contour.js')+'\n'+rd('imgstudio.js')+'\n'+rd('layers.js')+'\n'+rd('photo.js')+'\n'+rd('boxmaker.js')+'\n'+rd('tabs.js')+'\n'+rd('print.js')+'\n'+rd('prefs.js')+'\n'+rd('colour.js')+'}\n')(rd('app.js'))}.items():
    assert '</script' not in v.lower(), k
    h=h.replace('{{'+k+'}}',v)
h=h.replace('\ufffd','\\uFFFD')
open('Imposition-Tool.html','w',encoding='utf-8').write(h)
print(len(h)/1e6,'MB')
open('index.html','w',encoding='utf-8').write(open('shell.html',encoding='utf-8').read())
open('app.html','w',encoding='utf-8').write(h)
