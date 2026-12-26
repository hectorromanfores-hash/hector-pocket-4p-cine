import http.server,threading,os,subprocess,time,json,shutil,glob
from playwright.sync_api import sync_playwright
W='/home/claude/nube/web/';N='/tmp/ng';shutil.rmtree(N,ignore_errors=True);os.makedirs(N);R=N+'/nube'
class H(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a):pass
    def do_GET(s):
        p=s.path.split('?')[0].lstrip('/') or 'index.html'
        try:b=open(W+p,'rb').read()
        except:s.send_error(404);return
        if p=='index.html':b=b.replace(b'wss://hrf-puente.hectorromanfores.workers.dev',b'ws://127.0.0.1:8787')
        s.send_response(200);s.send_header('Content-Type','text/html' if p.endswith('html') else 'text/javascript' if p.endswith('js') else 'image/png');s.end_headers();s.wfile.write(b)
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8099),H).serve_forever,daemon=True).start()
br=subprocess.Popen(['node','/tmp/nm/b.cjs'])
os.makedirs(N+'/app');shutil.copy('/tmp/nuevo.mjs',N+'/app/panel.mjs')
for f in ['panel.html','panel.js']:shutil.copy('/home/claude/nube/pc/'+f,N+'/app/')
for f in ['qrcode.js','icono-192.png']:shutil.copy(W+f,N+'/app/'+('icono.png' if 'png' in f else f))
os.symlink('/tmp/nm/node_modules',N+'/app/node_modules')
def pc():return subprocess.Popen(['node','panel.mjs','--callado'],cwd=N+'/app',env={**os.environ,'NUBE_HOME':N+'/home','NUBE_PORT':'47811','NUBE_BRIDGE':'ws://127.0.0.1:8787/','NUBE_PAGE':'http://localhost:8099/','NUBE_TOOLS':json.dumps({'ffmpeg':'/usr/bin/ffmpeg','ffprobe':'/usr/bin/ffprobe'})},stdout=open('/tmp/ng.log','w'),stderr=subprocess.STDOUT)
P=pc();time.sleep(4);bad=[]
def ok(n,c,x=''):print('OK   ' if c else 'FALLO',n,x,flush=True);c or bad.append(n)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--disable-features=WebRtcHideLocalIpsWithMdns','--autoplay-policy=no-user-gesture-required']);errs=[]
    IP='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1'
    def phone(l,ua=None):
        c=b.new_context(viewport={'width':390,'height':780},**({'user_agent':ua} if ua else {}));c.add_init_script("window.NUBE_BRIDGE='ws://127.0.0.1:8787/';");g=c.new_page();g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept());g.goto(l);return g
    a=b.new_page();a.goto('http://127.0.0.1:47811/')
    api=lambda op,**o:a.evaluate("([op,o])=>fetch('/api',{method:'POST',headers:{'X-Nube':document.body.dataset.key},body:JSON.stringify({op,...o})}).then(r=>r.json())",[op,o])
    api('root',path=R)
    os.makedirs(R+'/Compartida/Cabalgata/Osmo');os.makedirs(R+'/Héctor');open(R+'/Héctor/secreto.txt','w').write('privado')
    subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc2=s=3840x2160:r=30:d=4','-f','lavfi','-i','sine=d=4','-c:v','libx264','-preset','ultrafast','-b:v','60M','-c:a','aac',R+'/Compartida/Cabalgata/Osmo/DJI_1.MP4'])
    B=R+'/Hector/iPhone 26-12-2026/202009_a';os.makedirs(B);os.makedirs(R+'/Hector/Destino');os.makedirs(R+'/Compartida/Fiesta')
    from PIL import Image
    try:
        import pillow_heif;pillow_heif.register_heif_opener();HE='HEIC'
    except Exception:HE='JPG'
    def pic(f,c):Image.new('RGB',(900,1200),c).save(f)
    def mov(f,d,c):subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i',f'color={c}:s=720x960:r=30:d={d}','-f','lavfi','-i',f'sine=d={d}','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac',f],check=True)
    for n,c in [(1,'blue'),(2,'green'),(3,'orange')]:pic(B+f'/IMG_{n}.{HE}',c);mov(B+f'/IMG_{n}.MOV',2.8,'red')
    pic(B+'/IMG_E1.JPG','navy')
    mov(B+'/IMG_9.MOV',2,'purple');pic(B+'/IMG_8.JPG','gray');mov(B+'/IMG_8.MOV',9,'yellow')
    pic(R+'/Compartida/Fiesta/IMG_7.JPG','pink');mov(R+'/Compartida/Fiesta/IMG_7.MOV',2.5,'red');pic(R+'/Hector/Destino/IMG_3.JPG','black')
    L=api('invite',role='dueño',sure=True)['link'];h=phone(L);h.wait_for_selector('text=Crea tu usuario');h.fill('input[name=username]','Hector');h.fill('input[name=password]','clave-de-prueba');h.click('text=Crear mi usuario');h.wait_for_selector('text=De todos')
    ask=lambda g,o:g.evaluate("o=>line.ask(o).then(r=>r,e=>e)",o);P9='Hector/iPhone 26-12-2026/202009_a';ls=lambda p:{x['n']:x for x in ask(h,{'op':'ls','path':p})['list']}
    open(R+'/Hector/z.txt','w').write('z');ask(h,{'op':'del','paths':['Hector/z.txt']});ask(h,{'op':'purge','ids':[x['id'] for x in ask(h,{'op':'trash'})['trash']]})
    e=time.time()+40
    while time.time()<e:
        l=ls(P9)
        if l.get('IMG_8.MOV',{}).get('l') and all(x.get('m') for x in l.values()) and l['IMG_9.MOV'].get('l'):break
        time.sleep(1)
    I=f'IMG_1.{HE}';ok('lista',sorted(l)==sorted([f'IMG_{n}.{HE}' for n in (1,2,3)]+['IMG_E1.JPG','IMG_9.MOV','IMG_8.JPG','IMG_8.MOV']),sorted(l));ok('la foto sabe su vídeo',l[I].get('v')=='IMG_1.MOV');ok('las normales no','v' not in l['IMG_8.JPG'] and 'v' not in l['IMG_E1.JPG'])
    v=ask(h,{'op':'todo','kind':'video','path':'Hector'});ok('en Vídeos solo los de verdad',sorted(x['n'] for x in v['list'])==['IMG_8.MOV','IMG_9.MOV'] and v['total']==2,[x['n'] for x in v['list']])
    v=ask(h,{'op':'todo','kind':'foto','path':'Hector'});ok('en Fotos con su marca',sum('v' in x for x in v['list'])==3,v['total'])
    v=ask(h,{'op':'pide','text':'Todas mis fotos y vídeos'});print('  buscador',v.get('say'),v.get('total'),[x['n'] for x in v.get('list',[])])
    h.click('.item:has-text("Hector")');h.click('.item:has-text("iPhone 26")');h.click('.item:has-text("2020-09")');h.wait_for_timeout(1500);ok('marcas LIVE',h.locator('.tile .lv').count()==3);h.screenshot(path='/tmp/w1.png')
    h.click(f'[data-p$="{I}"]');h.wait_for_selector('dialog .live img');h.wait_for_timeout(1000);h.screenshot(path='/tmp/w2.png')
    bx=h.locator('dialog .live').bounding_box();h.mouse.move(bx['x']+bx['width']/2,bx['y']+bx['height']/2);h.mouse.down();h.wait_for_function("()=>{const v=document.querySelector('.live video');return v.style.opacity=='1'&&v.currentTime>.3}",timeout=15000);h.screenshot(path='/tmp/w3.png');h.mouse.up();h.wait_for_timeout(200);ok('mantener pulsada la mueve y al soltar para',h.evaluate("()=>{const v=document.querySelector('.live video');return v.style.opacity=='0'&&v.paused}"))
    h.click('text=Ver Live');h.wait_for_function("()=>{const v=document.querySelector('.live video');return v.style.opacity=='1'&&!v.muted&&v.currentTime>.3}",timeout=9000);h.wait_for_function("()=>document.querySelector('.live video').style.opacity=='0'",timeout=9000);ok('botón: entera, con sonido, y vuelve a la foto',True)
    with h.expect_download() as d:h.click('text=Guardar su vídeo')
    ok('guardar su vídeo',d.value.suggested_filename=='IMG_1.MOV' and os.path.getsize(d.value.path())==os.path.getsize(B+'/IMG_1.MOV'))
    h.click('dialog >> text=Cerrar')
    D=R+'/Hector/Destino'
    r=ask(h,{'op':'move','paths':[f'{P9}/IMG_2.{HE}',f'{P9}/IMG_3.{HE}'],'path':'Hector/Destino'});ok('mover juntas',r['n']==2 and not r['bad'] and os.path.exists(D+f'/IMG_2.{HE}') and os.path.exists(D+'/IMG_2.MOV') and not os.path.exists(B+'/IMG_2.MOV'),r);print('  destino',sorted(os.listdir(D)))
    r=ask(h,{'op':'ren','path':f'Hector/Destino/IMG_2.{HE}','name':f'Playa.{HE}'});ok('cambiar nombre',os.path.exists(D+'/Playa.MOV') and os.path.exists(D+f'/Playa.{HE}'),r)
    r=ask(h,{'op':'del','paths':[f'Hector/Destino/Playa.{HE}']});ok('borrar juntas',r['n']==1 and not os.path.exists(D+'/Playa.MOV'),r)
    t=ask(h,{'op':'trash'})['trash'];ok('una vez en la papelera',len(t)==1,t)
    r=ask(h,{'op':'back','ids':[t[0]['id']]});ok('recuperar juntas',os.path.exists(D+'/Playa.MOV') and os.path.exists(D+f'/Playa.{HE}') and not r['trash'],r)
    ask(h,{'op':'del','paths':[f'Hector/Destino/Playa.{HE}']});t=ask(h,{'op':'trash'})['trash'];r=ask(h,{'op':'purge','ids':[x['id'] for x in t]});ok('vaciar',not r['trash'] and not r['bad'] and not os.listdir(R+'/.papelera'),r)
    r=ask(h,{'op':'convida','hours':1});g=phone(r['link'],IP);g.wait_for_selector('text=Fiesta');g.click('.item:has-text("Fiesta")');g.wait_for_selector('.tile .lv');g.click('.tile');g.wait_for_selector('dialog .live');ok('invitado: Live sin guardar su vídeo','Guardar su' not in g.inner_text('dialog'))
    e=time.time()+40
    while time.time()<e and not ask(g,{'op':'ver','path':'Compartida/Fiesta/IMG_7.MOV'}).get('light'):time.sleep(1)
    g.click('text=Ver Live');g.wait_for_function("()=>document.querySelector('.live video').style.opacity=='1'",timeout=15000);ok('invitado la mueve',True)
    ok('sin errores',not errs,errs)
finally:
  P.terminate();br.terminate();print('MAL',bad)
