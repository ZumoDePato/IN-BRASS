"""Construye ingroup-app.js: Ingroup integrado dentro de In Brass (sin iframe).

Lee ingroup/index.html (+ corales.js y partitura.js) y genera un solo script que monta
Ingroup en un Shadow DOM dentro de la vista #igv de In Brass:
  - los estilos de Ingroup no chocan con los de In Brass (ni al revés),
  - la navegación entre secciones de Ingroup es interna (no toca el #hash de In Brass),
  - las rutas de sonidos y fuentes apuntan a ingroup/.

Uso (desde la raíz del repo):  python3 tools/build-ingroup.py
Vuelve a ejecutarlo cada vez que cambies algo de ingroup/.
"""
import json
import re
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
IG = ROOT / 'ingroup'
src = (IG / 'index.html').read_text(encoding='utf-8')


def must(cond, what):
    if not cond:
        raise SystemExit('build-ingroup: no encuentro ' + what)


# ---------- CSS ----------
styles = re.findall(r'<style>(.*?)</style>', src, re.S)
css = next(s for s in styles if ':root{' in s)
fonts = re.findall(r'@font-face\{[^}]*\}', css)
css = re.sub(r'@font-face\{[^}]*\}', '', css)
fonts_css = ''.join(fonts).replace('url(fonts/', 'url(ingroup/fonts/')
# las reglas del modo iframe ya no sirven
cut = css.find('/* Dentro de BRASSO (iframe)')
if cut >= 0:
    css = css[:cut]
css = css.replace(':root[data-theme=light],:root[data-theme=dark]{color-scheme:dark}', '')
css = css.replace(':root{', ':host{')
css = re.sub(r'(?<![\w.-])body(?=\s*[{,])', '.igroot', css)
css += r"""
/* ===== integrado en In Brass ===== */
:host{display:block}
.igroot{min-height:calc(100vh - 60px);background:radial-gradient(120% 60% at 50% 0%,#262013 0%,var(--bg) 65%),var(--bg);overflow-x:clip}
header .logo{display:none}
.tabs{position:sticky;top:calc(60px + env(safe-area-inset-top));bottom:auto;left:auto;right:auto;z-index:6;max-width:none;margin:0;padding:6px max(3vw,10px);border-top:0;border-bottom:1px solid var(--line);background:rgba(18,18,20,.92)}
.tabs{padding-left:max(3vw,10px,calc((100% - 760px) / 2));padding-right:max(3vw,10px,calc((100% - 760px) / 2))}
.tabs button{min-height:42px;grid-auto-flow:column;gap:6px;font-size:13px;justify-content:center;align-items:center}.tabs svg{width:18px;height:18px}
.wrap{padding-bottom:120px}
.modal{z-index:200}
@media(max-width:420px){.tabs button{grid-auto-flow:row;gap:1px;font-size:11px;min-height:46px}}
"""

# ---------- HTML ----------
body = src[src.index('<body>') + len('<body>'):src.index('<script src="corales.js">')]
nav = re.search(r'<nav class="tabs".*?</nav>', body, re.S)
must(nav, 'la barra de secciones')
body = nav.group(0) + body.replace(nav.group(0), '')
body = body.replace('src="icon', 'src="ingroup/icon').replace('href="icon', 'href="ingroup/icon')

# ---------- JS ----------
js = re.findall(r'<script>(.*?)</script>', src, re.S)[-1].strip()
must(js.startswith('{') and js.endswith('}'), 'el bloque de código')
js = js[1:-1]
emb = re.search(r"if\(document\.documentElement\.classList\.contains\('embed'\)\)\{.*?\n.*?\}\)\}\n", js)
must(emb, 'el código del modo iframe')
js = js.replace(emb.group(0), '')

REPL = [
    ("const $=s=>document.querySelector(s);", "const $=s=>IGR.querySelector(s);"),
    ("function route(){const h=location.hash.slice(1),", "function route(){const h=IGH,"),
    ("  if(skipH){skipH=false;return}\n", ""),
    ("skipH=true;location.hash=curV==='home'?'':curV;", "IGH=curV==='home'?'':curV;"),
    ("location.hash=v==='home'?'':v}", "igGo(v==='home'?'':v)}"),
    ("b.onclick=()=>{ac();location.hash=b.dataset.go}", "b.onclick=()=>{ac();igGo(b.dataset.go)}"),
    ("b.onclick=()=>location.hash=''", "b.onclick=()=>igGo('')"),
    ("location.hash=LASTV[b.dataset.tab]||b.dataset.tab}", "igGo(LASTV[b.dataset.tab]||b.dataset.tab)}"),
    ("addEventListener('hashchange',route);", ""),
    ("bt.onclick=()=>location.hash=bt.dataset.to}", "bt.onclick=()=>igGo(bt.dataset.to)}"),
    ("fetch('samples/samples.json')", "fetch('ingroup/samples/samples.json')"),
    ("fetch(`samples/${dir}/", "fetch(`ingroup/samples/${dir}/"),
]
for a, b in REPL:
    must(js.count(a) >= 1, repr(a))
    js = js.replace(a, b)
js = js.replace('document.querySelectorAll(', 'IGR.querySelectorAll(').replace('document.querySelector(', 'IGR.querySelector(')
js = js.replace('document.addEventListener(', 'IGR.addEventListener(')
for bad in ('location.hash', 'document.body', "'samples/", '`samples/'):
    must(bad not in js, 'restos de ' + bad + ' (hay que adaptarlos)')

part = (IG / 'partitura.js').read_text(encoding='utf-8').replace("'fonts/", "'ingroup/fonts/")
corales = (IG / 'corales.js').read_text(encoding='utf-8')

out = f"""/* Ingroup integrado en In Brass. ARCHIVO GENERADO por tools/build-ingroup.py a partir de ingroup/: no lo edites a mano. */
{corales}
{part}
(function(){{
const CSS={json.dumps(css, ensure_ascii=False)};
const HTML={json.dumps(body, ensure_ascii=False)};
const FONTS={json.dumps(fonts_css, ensure_ascii=False)};
window.IG={{mounted:false,mount(host){{
 if(this.mounted)return;this.mounted=true;
 if(!document.getElementById('igFonts')){{const st=document.createElement('style');st.id='igFonts';st.textContent=FONTS;document.head.appendChild(st)}}
 const IGR=host.attachShadow({{mode:'open'}});
 IGR.innerHTML='<style>'+CSS+'</style><div class="igroot">'+HTML+'</div>';
 let IGH='';const igGo=h=>{{IGH=String(h||'').replace(/^#/,'');route()}};
 {js}
 /* mientras haya una ventana abierta de Ingroup, se esconde la barra de In Brass */
 let mo=false;new MutationObserver(()=>{{const o=!!IGR.querySelector('.modal.on');if(o!==mo){{mo=o;document.body.classList.toggle('igModal',o)}}}}).observe(IGR,{{subtree:true,attributes:true,attributeFilter:['class']}});
 window.IG.pause=()=>{{resetAll();document.body.classList.remove('igModal')}};
 window.IG.home=()=>igGo('');
}},pause(){{}},home(){{}}}};
}})();
"""
(ROOT / 'ingroup-app.js').write_text(out, encoding='utf-8')
print('ingroup-app.js:', len(out) // 1024, 'KB')
