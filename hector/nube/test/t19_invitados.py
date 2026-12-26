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
    L=api('invite',role='dueño',sure=True)['link'];h=phone(L);h.wait_for_selector('text=Crea tu usuario');h.fill('input[name=username]','Jefe');h.fill('input[name=password]','clave-de-prueba');h.click('text=Crear mi usuario');h.wait_for_selector('text=De todos')
    h.click('text=Personas');h.click('text=Enseñar un QR para mirar');h.wait_for_selector('text=cada uno');h.screenshot(path=N+'/1.png')
    h.evaluate("()=>{const q=window.qrcode;window.qrcode=(...a)=>{const x=q(...a),d=x.addData;x.addData=t=>{window.LK=t;return d.call(x,t)};return x}}")
    h.click('text=2 horas');h.wait_for_selector('.qr svg');h.screenshot(path=N+'/2.png');G=h.evaluate('window.LK');ok('enlace de invitado','.v-' in G)
    g=phone(G,IP);g.wait_for_selector('text=Cabalgata');g.wait_for_timeout(800);g.screenshot(path=N+'/3.png');t=g.inner_text('body')
    ok('entra sin usuario ni icono','Puedes verlo hasta' in t);ok('sin botones de más',not any(x in t for x in ['Guardar','Nueva carpeta','Personas','Buscar','Salir','Elegir','Borrar','Cambiar el nombre']),t.replace('\n','|')[:200])
    ask=lambda g,o:g.evaluate("o=>line.ask(o).then(r=>r,e=>e)",o)
    for o in [dict(op='ls',path='Héctor'),dict(op='get',path='Héctor/secreto.txt'),dict(op='ls',path='Compartida/../Héctor'),dict(op='get',path='Compartida/../Héctor/secreto.txt'),dict(op='mkdir',path='Compartida',name='x'),dict(op='put',path='Compartida',name='x',size=3),dict(op='ren',path='Compartida/Cabalgata',name='y'),dict(op='del',paths=['Compartida/Cabalgata']),dict(op='move',paths=['Compartida/Cabalgata'],path=''),dict(op='people'),dict(op='convida',hours=24),dict(op='cierra'),dict(op='kick',id='x'),dict(op='donde',text='x'),dict(op='pide',text='fotos'),dict(op='trash'),dict(op='mide'),dict(op='faceon'),dict(op='bye')]:
        r=ask(g,o);ok('prohibido '+json.dumps(o,ensure_ascii=False)[:60],'no' in r,r.get('no',r))
    r=ask(g,{'op':'ls','path':''});ok('arriba solo Compartida',[x['n'] for x in r['list']]==['Compartida'],r)
    for k in ['doc','foto','video']:
        r=ask(g,{'op':'todo','kind':k,'path':''});ok('listado '+k,all(x['p'].startswith('Compartida/') for x in r['list']),len(r['list']))
    e=time.time()+160
    while time.time()<e:
        v=ask(g,{'op':'ver','path':'Compartida/Cabalgata/Osmo/DJI_1.MP4'})
        if v.get('light'):break
        time.sleep(1)
    ok('copia ligera hecha',bool(v.get('light')),v)
    r=ask(g,{'op':'get','path':'Compartida/Cabalgata/Osmo/DJI_1.MP4'});ok('original pesado no','no' in r,r)
    g.reload();g.wait_for_selector('text=Cabalgata');g.click('.item:has-text("Cabalgata")');g.click('.item:has-text("Osmo")');g.click('[data-p$="DJI_1.MP4"]');g.wait_for_selector('dialog video')
    g.wait_for_function("()=>{const v=document.querySelector('dialog video');return v&&v.currentTime>0.5&&v.videoWidth}",timeout=30000);ok('el vídeo se reproduce',True,g.evaluate("[document.querySelector('dialog video').videoWidth,document.querySelector('dialog video').videoHeight]"));g.screenshot(path=N+'/4.png');ok('sin guardar',"Guardar" not in g.inner_text('dialog'))
    ok('no deja nada',g.evaluate("[localStorage.getItem('nube.link'),localStorage.getItem('nube.token')]")==[None,None])
    # a phone that has a user already
    h2=h.context.new_page();h2.goto(G);h2.wait_for_selector('text=Puedes verlo hasta');h2.close();ok('no pisa a quien ya tiene usuario',bool(h.evaluate("localStorage.getItem('nube.token')")))
    g2=phone(G);g2.wait_for_selector('text=Cabalgata');h.click('text=Hecho');h.wait_for_selector('text=mirando ahora');h.screenshot(path=N+'/5.png');ok('cuenta invitados','2 mirando' in h.inner_text('body'))
    many=[phone(G) for _ in range(24)]; t0=time.time(); inside=0
    for x in many:
        try: x.wait_for_selector('text=Cabalgata',timeout=40000); inside+=1
        except Exception: pass
    ok('24 móviles más a la vez',inside==24,f'{inside} dentro, {time.time()-t0:.0f} s'); r=ask(h,{'op':'people'}); ok('el PC los cuenta',r['visits'][0]['on']>=25,r['visits'])
    lt=ask(g,{'op':'ver','path':'Compartida/Cabalgata/Osmo/DJI_1.MP4'})['light']
    sizes=[]
    for x in many: x.evaluate("n=>{window.PP=part('Compartida/Cabalgata/Osmo/DJI_1.MP4',true,0,n).then(b=>b.length,e=>JSON.stringify(e))}",lt)
    for x in many: sizes.append(x.evaluate("window.PP"))
    ok('los 24 reciben el vídeo a la vez',all(z==lt for z in sizes),set(sizes)); z=phone(h.url); z.close(); h3=h.context.new_page(); h3.goto(h.url); h3.wait_for_selector('text=De todos',timeout=20000); h3.close(); ok('el dueño entra con todo lleno',True)
    for x in many: x.context.close()
    # restart keeps the invitation, and expiry
    d=json.load(open(N+'/home/datos.json'));ok('dura 2 horas',abs(d['visits'][0]['until']-time.time()*1000-7.2e6)<3e5);ok('no guarda el código',G.split('.v-')[1] not in json.dumps(d))
    ins=d['visits'][0]['in'];ok('cada uno con sus 2 horas',len(ins)>=25 and all(abs(x-time.time()*1000-7.2e6)<4e5 for x in ins.values()),len(ins))
    n0=len(ins);g2.reload();g2.wait_for_selector('text=Cabalgata');ok('volver no reinicia la cuenta',len(json.load(open(N+'/home/datos.json'))['visits'][0]['in'])==n0)
    import hashlib,base64
    key=g2.evaluate("localStorage.getItem('nube.invitado')");k2=base64.urlsafe_b64encode(hashlib.sha256(key.encode()).digest()).decode()[:16];ok('es su clave',k2 in ins)
    P.terminate();P.wait();d['visits'][0]['in'][k2]=int(time.time()*1000)+25000;json.dump(d,open(N+'/home/datos.json','w'));P=pc()
    g2.reload();g2.wait_for_selector('text=Cabalgata',timeout=20000);g.reload();g.wait_for_selector('text=Cabalgata',timeout=20000)
    g2.wait_for_selector('text=La invitación ha terminado',timeout=70000);ok('acaba el suyo con la página abierta',True);ok('los demás siguen',g.locator('text=Puedes verlo hasta').count()==1)
    g2.reload();g2.wait_for_selector('text=La invitación ha terminado');ok('ese móvil no vuelve a entrar',True)
    g3=phone(G);g3.wait_for_selector('text=Cabalgata');ok('uno nuevo sí, con la puerta abierta',True);g3.context.close()
    P.terminate();P.wait();d=json.load(open(N+'/home/datos.json'));d['visits'][0]['until']=int(time.time()*1000)-1000;json.dump(d,open(N+'/home/datos.json','w'));P=pc();time.sleep(4)
    g3=phone(G);g3.wait_for_selector('text=La invitación ha terminado',timeout=20000);ok('puerta cerrada: nadie nuevo',True)
    g.reload();g.wait_for_selector('text=Cabalgata',timeout=20000);ok('puerta cerrada: el que estaba acaba su tiempo',True)
    # one of the version before, already shown
    P.terminate();P.wait();d=json.load(open(N+'/home/datos.json'));v=d['visits'][0];v.pop('in');v.pop('hours');v['until']=int(time.time()*1000)+3600000;json.dump(d,open(N+'/home/datos.json','w'));P=pc();time.sleep(3)
    g3.reload();g3.wait_for_selector('text=Cabalgata',timeout=20000);ok('el QR ya enseñado sigue valiendo',True)
    h.reload();h.wait_for_selector('text=De todos',timeout=20000);ok('el dueño sigue',True)
    r=ask(h,{'op':'convida','hours':1});g4=phone(r['link']);g4.wait_for_selector('text=Cabalgata');ask(h,{'op':'cierra'});g4.wait_for_selector('text=La invitación ha terminado',timeout=8000);ok('cerrar ya',True)
    print('errores',errs)
finally:
    P.terminate();br.terminate()
print('MAL',bad)
