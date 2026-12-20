import base64
h=open('src.html',encoding='utf-8').read().replace('{{VERSION}}','7.17.10')
def rd(p): return open(p,encoding='utf-8').read()
for k,v in {'PDFLIB':rd('node_modules/pdf-lib/dist/pdf-lib.min.js'),'PDFJS':rd('node_modules/pdfjs-dist/build/pdf.min.js'),'FONTKIT':rd('node_modules/@pdf-lib/fontkit/dist/fontkit.umd.min.js'),
 'WORKER_B64':base64.b64encode(open('node_modules/pdfjs-dist/build/pdf.worker.min.js','rb').read()).decode(),
 'ENGINE':rd('engine.js'),'CUTCORE':rd('cutcore.js'),'APP':(lambda a:a[:a.rstrip().rindex('}')]+'\n'+rd('contour.js')+'\n'+rd('imgstudio.js')+'\n'+rd('layers.js')+'\n'+rd('photo.js')+'\n'+rd('docs.js')+'\n'+rd('boxmaker.js')+'\n'+rd('print.js')+'\n'+rd('prefs.js')+'}\n')(rd('app.js'))}.items():
    assert '</script' not in v.lower(), k
    h=h.replace('{{'+k+'}}',v)
h=h.replace('\ufffd','\\uFFFD')
open('Imposition-Tool.html','w',encoding='utf-8').write(h)
print(len(h)/1e6,'MB')
open('index.html','w',encoding='utf-8').write(open('shell.html',encoding='utf-8').read())
open('app.html','w',encoding='utf-8').write(h)
