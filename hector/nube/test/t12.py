import http.server,threading,os,subprocess,time,json,shutil,sys,glob,datetime,urllib.request
from playwright.sync_api import sync_playwright
W='/home/claude/nube/web/'; N='/tmp/nube12'; R=N+'/nube'; shutil.rmtree(N,ignore_errors=True); os.makedirs(R+'/Mar/Papeles'); os.makedirs(R+'/Héctor/Viaje'); os.makedirs(R+'/Compartida/Rúa'); LLM='--sin' not in sys.argv; BO='--puente' in sys.argv
from PIL import Image,ImageDraw; import piexif,pillow_heif; from reportlab import rl_config; rl_config.useA85=0; from reportlab.pdfgen import canvas; import docx; pillow_heif.register_heif_opener()
def pic(p,c,when,turn=1,size=(1600,1200)):
    im=Image.new('RGB',size,c); ImageDraw.Draw(im).rectangle([0,0,size[0]//4,size[1]//4],fill='red'); im.save(p,exif=piexif.dump({'0th':{piexif.ImageIFD.Orientation:turn,piexif.ImageIFD.Model:b'iPhone 18 Pro Max'},'Exif':{piexif.ExifIFD.DateTimeOriginal:when.encode()}}))
pic(R+'/Mar/playa1.jpg','blue','2025:08:14 19:30:00',6); pic(R+'/Mar/IMG_2.heic','green','2026:03:02 10:00:00'); pic(R+'/Héctor/Viaje/secreta.jpg','purple','2025:08:15 19:30:00')
for i in range(8): pic(R+f'/Compartida/Rúa/f{i}.jpg',(30*i,90,200),f'2026:0{i%4+5}:1{i} 12:00:00',size=(800,600))
def pdf(p,l):
    c=canvas.Canvas(p); [c.drawString(60,780-20*i,x) for i,x in enumerate(l)]; c.save()
pdf(R+'/Mar/Papeles/doc1.pdf',['Instancia al Ayuntamiento de Benicarló','Solicito un vado permanente en la calle Mayor.']); pdf(R+'/Mar/Papeles/doc2.pdf',['Instancia al Ayuntamiento de Benicarló','Solicito licencia de obras para reformar la fachada.'])
d=docx.Document(); d.add_paragraph('Factura del taller por cambio de ruedas & aceite'); d.save(R+'/Mar/Papeles/taller.docx')
s=Image.effect_noise((1200,1600),60).convert('RGB'); s.save(N+'/s.jpg',quality=80); c=canvas.Canvas(R+'/Mar/Papeles/escaneo.pdf',pageCompression=0); c.drawImage(N+'/s.jpg',0,0,595,842); c.save()
U='/mnt/user-data/uploads/rua 2026/'; shutil.copy(U+'iphone/IMG_6348.MOV',R+'/Compartida/Rúa/'); subprocess.run(['ffmpeg','-v','error','-y','-t','4','-i',U+'drone/DJI_20261024175030_0003_D.MP4','-map','0:v:0','-c','copy',R+'/Compartida/Rúa/DJI_1.MP4'])
class H(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a):pass
    def do_GET(s):
        p=s.path.split('?')[0].lstrip('/') or 'index.html'
        try:b=open(W+p,'rb').read()
        except: s.send_error(404);return
        if p=='index.html': b=b.replace(b'wss://hrf-puente.hectorromanfores.workers.dev',b'ws://127.0.0.1:8787')
        s.send_response(200); s.send_header('Content-Type','text/html' if p.endswith('html') else 'text/javascript' if p.endswith('js') else 'image/png'); s.end_headers(); s.wfile.write(b)
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8096),H).serve_forever,daemon=True).start()
M=subprocess.Popen(['python3','/home/claude/nube/test/llm.py']) if LLM else None; time.sleep(1)
env={**os.environ,'NUBE_HOME':N+'/home','NUBE_PORT':'47812','NUBE_BRIDGE':'ws://127.0.0.1:8787/','NUBE_PAGE':'http://localhost:8096/','NUBE_TOOLS':json.dumps({'ffmpeg':'ffmpeg','ffprobe':'ffprobe','voice':'/tmp/ai/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8','mouth':'/tmp/ai'}),**({'NUBE_LLM':'http://127.0.0.1:8077'} if LLM else {})}
P=subprocess.Popen(['node','panel.mjs','--callado','NUBETEST'],cwd=os.environ.get('NUBE_PC','/home/claude/nube/pc'),env=env,stdout=open('/tmp/nube12.log','w'),stderr=subprocess.STDOUT); time.sleep(3); bad=[]
def ok(n,c,x=''): print('OK   ' if c else 'FALLO',n,x,flush=True); c or bad.append(n)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--disable-features=WebRtcHideLocalIpsWithMdns','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture=/tmp/voz.wav%noloop','--autoplay-policy=no-user-gesture-required']); errs=[]
    def phone(link):
        c=b.new_context(viewport={'width':390,'height':780},permissions=['microphone']); c.add_init_script("window.NUBE_BRIDGE='ws://127.0.0.1:8787/';"+("window.NUBE_BRIDGE_ONLY=1;" if BO else '')); g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:m.type=='error' and errs.append(m.text)); g.on('dialog',lambda d:d.accept()); g.goto(link); return g
    a=b.new_page(viewport={'width':900,'height':900}); a.goto('http://127.0.0.1:47812/')
    api=lambda op,**o:a.evaluate("([op,o])=>fetch('/api',{method:'POST',headers:{'X-Nube':document.body.dataset.key},body:JSON.stringify({op,...o})}).then(r=>r.json())",[op,o])
    a.fill('input[type=text]',R); a.click('text=Usar esta carpeta'); a.wait_for_selector('text=Crea tu usuario')
    def signup(role,n):
        g=phone(api('invite',role=role,sure=True)['link']); g.wait_for_selector('text=Crea tu usuario'); g.fill('input[name=username]',n); g.fill('input[name=password]','clave-de-prueba'); g.click('text=Crear mi usuario'); g.wait_for_selector('text=De todos'); return g
    h=signup('dueño','Héctor'); m=signup('equipo','Mar')
    t=time.time()
    while time.time()-t<100:
        q=api('state')['brain']
        if q.get('light')==0 and (not LLM or q['learnt']==q['all']) and q['all']>=16: break
        time.sleep(1)
    ok('todo mirado',q.get('light')==0,f"{time.time()-t:.0f} s {q}"); a.wait_for_timeout(2500); a.screenshot(path=N+'/p.png',full_page=True)
    ask=lambda g,o:g.evaluate("o=>line.ask(o,undefined,90000).then(r=>r,e=>e)",o)
    r=ask(m,{'op':'todo','kind':'foto'}); ok('fotos de Mar',r['total']==10 and not any('secreta' in i['p'] for i in r['list']),r['total']); ok('fecha del HEIC',any(i['n']=='IMG_2.heic' and datetime.datetime.fromtimestamp(i['t']/1000).month==3 for i in r['list'])); ok('orden y fecha',[i['t'] for i in r['list']]==sorted([i['t'] for i in r['list']],reverse=True) and any(datetime.datetime.fromtimestamp(i['t']/1000).year==2025 for i in r['list']))
    ok('miniatura ajena no','no' in ask(m,{'op':'mini','path':'Héctor/Viaje/secreta.jpg'}) and 'no' in ask(m,{'op':'ver','path':'Héctor/Viaje/secreta.jpg'}) and 'no' in ask(m,{'op':'get','path':'Héctor/Viaje/secreta.jpg','light':True}))
    import base64,io
    im=Image.open(io.BytesIO(base64.b64decode(ask(m,{'op':'mini','path':'Mar/playa1.jpg'})['b']))); ok('girada bien',im.size[1]>im.size[0] and im.getpixel((im.size[0]-5,5))[0]>200,im.size); ok('HEIC',Image.open(io.BytesIO(base64.b64decode(ask(m,{'op':'mini','path':'Mar/IMG_2.heic'})['b']))).size==(320,240))
    m.click('.tabs >> text=Fotos'); m.wait_for_selector('text=10 en todas'); m.wait_for_function if False else m.wait_for_timeout(2500); m.screenshot(path=N+'/a1.png'); ok('miniaturas a la vista',m.evaluate("[...document.querySelectorAll('.tile img')].filter(i=>i.naturalWidth>0).length")>=5)
    m.click('.tabs >> text=Todo'); m.click('.item:has-text("Compartida")'); m.click('.item:has-text("Rúa")'); m.wait_for_selector('.tile'); m.wait_for_timeout(1500); m.screenshot(path=N+'/a2.png'); m.click('.tabs >> text=Vídeos'); m.wait_for_timeout(300); ok('solo vídeos',m.locator('.tile').count()==2)
    v=ask(m,{'op':'ver','path':'Compartida/Rúa/IMG_6348.MOV'}); ok('copia ligera',0<v['light']<v['size'],f"{v['size']/1e6:.0f} -> {v['light']/1e6:.1f} MB")
    m.click('.tile[aria-label="IMG_6348.MOV"]'); m.wait_for_selector('dialog video'); e=time.time()
    while time.time()-e<20 and m.evaluate("document.querySelector('dialog video').currentTime")<0.5: m.wait_for_timeout(50)
    ok('se ve mientras carga',m.evaluate("document.querySelector('dialog video').src.includes('/v/l/')&&document.querySelector('dialog video').currentTime>0.4"),f'{time.time()-e:.1f} s'); m.screenshot(path=N+'/a3.png')
    m.evaluate("new Promise(r=>{const v=document.querySelector('dialog video');v.onseeked=()=>r(1);v.currentTime=v.duration*0.8;setTimeout(()=>r(0),15000)})"); ok('salta a la mitad',m.evaluate("const v=document.querySelector('dialog video');v.readyState>=2&&v.currentTime>v.duration*0.7"))
    x=ask(m,{'op':'get','path':'Compartida/Rúa/IMG_6348.MOV','at':1000,'len':50}); ok('trozos',x.get('end')==1050); m.click('text=Ver original'); m.wait_for_timeout(2500); print('     original en Chrome:',m.evaluate("document.querySelector('.view').innerText||'vídeo '+document.querySelector('.view video').src.slice(-60)")); m.click('dialog >> text=Cerrar')
    # talking
    m.click('nav >> text=Nube'); m.click('.find'); m.wait_for_selector('.say'); m.screenshot(path=N+'/a4.png')
    def busca(g,t):
        n=g.locator('.it').count(); g.fill('.say input',t); g.click('.say >> text=Buscar'); e=time.time()
        while time.time()-e<30 and (g.locator('.it').count()<=n or g.locator('.dots').count()): g.wait_for_timeout(50)
        return g.locator('.it').last.inner_text()
    print('    ',busca(m,'Busco una instancia para el ayuntamiento')); m.wait_for_timeout(300); m.screenshot(path=N+'/a5.png'); k=m.evaluate("talk.at(-1).list.map(i=>i.n)"); ok('instancias',set(['doc1.pdf','doc2.pdf'])<=set(k) and 'taller.docx' not in k,k)
    print('    ',busca(m,'la del vado')); k=m.evaluate("talk.at(-1).list.map(i=>i.n)"); ok('afinar',k==['doc1.pdf'],k)
    if LLM:
        print('    ',busca(m,'una foto en la playa')); k=m.evaluate("talk.at(-1).list.map(i=>i.p)"); ok('playa, sin lo de otros','Mar/playa1.jpg' in k and not any('secreta' in i for i in k),len(k)); m.wait_for_timeout(1200); m.screenshot(path=N+'/a6.png'); h.click('.find'); print('    ',busca(h,'una foto en la playa')); ok('el dueño sí',any('secreta' in i for i in h.evaluate("talk.at(-1).list.map(i=>i.p)")))
        q=json.loads(urllib.request.urlopen('http://127.0.0.1:8077').read()); ok('escaneo con imagen',any(i['pics'] and 'documento' in i['t'] for i in q))
    num=lambda: m.evaluate("[talk.at(-1).total,[...new Set(talk.at(-1).list.map(i=>i.k))].sort().join()]"); m.click('text=Empezar')
    print('    ',busca(m,'Enséñame un vídeo, pero no me acuerdo de la fecha')); ok('sin pistas: todos los vídeos',num()==[2,'video'],num()); print('    ',busca(m,'Enséñame todas las fotos o vídeos que tengo')); ok('todo',num()==[12,'foto,video'],num()); m.wait_for_timeout(1200); m.screenshot(path=N+'/a9.png')
    print('    ',busca(m,'un vídeo de un dinosaurio')); ok('nunca vacío',num()==[2,'video'],num())
    print('    ',busca(m,'fotos de agosto de 2025')); 
    if not LLM: k=m.evaluate("talk.at(-1).list.map(i=>i.n)"); ok('fechas',k==['playa1.jpg'],k); print('    ',busca(m,'factura del taller')); ok('Word',m.evaluate("talk.at(-1).list.map(i=>i.n)")==['taller.docx'])
    m.wait_for_timeout(2500); ok('contesta con voz',m.evaluate("player.src!==QUIET&&player.src.startsWith('blob:')&&player.duration>1&&player.currentTime>0&&!player.error"),m.evaluate("[player.duration,player.currentTime]")); open(N+'/v.mp3','wb').write(base64.b64decode(ask(m,{'op':'voz','text':'He encontrado tres fotos en la playa. ¿Es alguna de estas?'})['b'])); ok('callar',m.evaluate("(()=>{hush();return player.paused})()"))
    m.click('text=Cambiar voz'); m.click('dialog >> text=David'); m.wait_for_timeout(1500); ok('cambiar voz',m.evaluate("mem.get('pcvoice')")=='david' and m.evaluate("!player.paused||player.ended")); m.screenshot(path=N+'/a8.png'); m.click('dialog >> text=Vale')
    n=m.locator('.it').count(); m.click('.micb'); e=time.time()
    while time.time()-e<30 and (m.locator('.it').count()<=n or m.locator('.dots').count()): m.wait_for_timeout(100)
    ok('hablando',len(m.locator('.me').last.inner_text())>12,m.locator('.me').last.inner_text()+f' ({time.time()-e:.1f} s)')
    # the owner picks from everywhere
    h.click('nav >> text=Volver') if h.locator('.say').count() else None; h.click('nav >> text=Nube'); h.click('.tabs >> text=Fotos'); h.wait_for_selector('text=11 en todas'); h.click('text=Elegir'); h.click('.tile[aria-label="f0.jpg"]'); h.screenshot(path=N+'/a7.png'); h.click('.three >> text=Borrar'); h.wait_for_selector('text=En la papelera: 1'); ok('borrar desde Fotos',not os.path.exists(R+'/Compartida/Rúa/f0.jpg'))
    e=time.time()
    while time.time()-e<15 and ask(h,{'op':'todo','kind':'foto'})['total']!=10: h.wait_for_timeout(300)
    ok('desaparece de la lista',ask(h,{'op':'todo','kind':'foto'})['total']==10,f'{time.time()-e:.1f} s'); os.rename(R+'/Mar/playa1.jpg',R+'/Mar/Papeles/otra.jpg')
    print('errores',[e for e in errs if 'Failed to load' not in e][:8]); b.close()
finally: P.kill(); M and M.kill()
print('FALLOS',bad)
