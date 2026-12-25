import http.server,threading,os,subprocess,time,json,hashlib,shutil,sys,re
from playwright.sync_api import sync_playwright
W='/home/claude/nube/web/'; N='/tmp/nubetest'; R=N+'/nube'
shutil.rmtree(N,ignore_errors=True); os.makedirs(N)
BO='--puente' in sys.argv
class H(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a):pass
    def do_GET(s):
        p=s.path.split('?')[0].lstrip('/') or 'index.html'
        try:b=open(W+p,'rb').read()
        except: s.send_error(404);return
        if p=='index.html': b=b.replace(b'wss://hrf-puente.hectorromanfores.workers.dev',b'ws://127.0.0.1:8787')
        if p=='app.js' and OLD[0]: OLD[0]-=1; b=b.replace(b"const MINE = '",b"const MINE = 'vieja")
        s.send_response(200); s.send_header('Content-Type','text/html' if p.endswith('html') else 'text/javascript' if p.endswith('js') else 'image/png'); s.end_headers(); s.wfile.write(b)
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8099),H).serve_forever,daemon=True).start()
env={**os.environ,'NUBE_HOME':N+'/home','NUBE_PORT':'47811','NUBE_BRIDGE':'ws://127.0.0.1:8787/','NUBE_PAGE':'http://localhost:8099/','NUBE_TOOLS':json.dumps({'ffmpeg':'ffmpeg','ffprobe':'ffprobe'})}
def pc(): return subprocess.Popen(['node','panel.mjs','--callado','NUBETEST'],cwd='/home/claude/nube/pc',env=env,stdout=open('/tmp/nube.log','a'),stderr=subprocess.STDOUT)
P=pc(); time.sleep(3)
bad=[]; OLD=[0]
def ok(n,c,x=''): print('OK   ' if c else 'FALLO',n,x,flush=True); c or bad.append(n)
def f(name,data): open(N+'/'+name,'wb').write(data); return N+'/'+name
def atom(k,b): return (len(b)+8).to_bytes(4,'big')+k+b
big=f('IMG_1.MOV',atom(b'ftyp',b'qt  ')+atom(b'mdat',os.urandom(41_000_000))+atom(b'moov',b'com.apple.quicktime.model...iPhone 18 Pro Max'))
dji=f('DJI_0001.MP4',atom(b'ftyp',b'isom')+atom(b'mdat',os.urandom(3_000_000))+atom(b'moov',b'udta DJI Mini 4 Pro')); srt=f('DJI_0001.SRT',b'1 00:00 --> 00:01')
osmo=f('DJI_2.MP4',atom(b'ftyp',b'isom')+atom(b'moov',b'encoder DJI OsmoPocket4P')); foto=f('foto.png',open(W+'icono-512.png','rb').read())
h=lambda p:hashlib.sha256(open(p,'rb').read()).hexdigest()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--disable-features=WebRtcHideLocalIpsWithMdns']); errs=[]
    def phone(link,ua=None):
        c=b.new_context(viewport={'width':390,'height':780},**({'user_agent':ua} if ua else {})); c.add_init_script("window.NUBE_BRIDGE='ws://127.0.0.1:8787/';"+("window.NUBE_BRIDGE_ONLY=1;" if BO else '')); g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:m.type=='error' and errs.append(m.text)); g.on('dialog',lambda d:d.accept()); g.goto(link); return g
    a=b.new_page(viewport={'width':900,'height':900}); a.on('pageerror',lambda e:errs.append('panel '+str(e))); a.on('dialog',lambda d:d.accept()); a.goto('http://127.0.0.1:47811/')
    api=lambda op,**o:a.evaluate("([op,o])=>fetch('/api',{method:'POST',headers:{'X-Nube':document.body.dataset.key},body:JSON.stringify({op,...o})}).then(r=>r.json())",[op,o])
    a.fill('input[type=text]',R); a.click('text=Usar esta carpeta'); a.wait_for_selector('text=Crea tu usuario'); a.screenshot(path=N+'/p1.png'); ok('carpeta creada',os.path.isdir(R+'/Compartida'))
    a.click('text=Enseñar el código'); a.wait_for_selector('.qr svg'); a.screenshot(path=N+'/p2.png')
    L=api('invite',role='dueño',sure=True)['link']; ok('enlace',L.startswith('http://localhost:8099/#'))
    ip=phone(L,'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile Safari/604.1'); ip.wait_for_selector('text=Pon HRF Nube'); ip.screenshot(path=N+'/m0.png'); ip.click('text=Seguir sin icono')
    def signup(g,n,w): g.wait_for_selector('text=Crea tu usuario'); g.fill('input[name=username]',n); g.fill('input[name=password]',w); g.click('text=Crear mi usuario')
    signup(ip,'Héctor','clave-de-prueba'); ip.wait_for_selector('text=De todos'); ok('dueño dentro',os.path.isdir(R+'/Héctor'))
    x=phone(L); signup(x,'Ladrón','clave-de-prueba'); x.wait_for_selector('text=ya se ha usado'); ok('código usado no vale',True)
    ip.wait_for_timeout(3500); ok('vía',ip.inner_text('#way')==('Conectado' if BO else 'Directo'),ip.inner_text('#way'))
    # Mar, in person, from the owner's phone
    ip.click('text=Personas'); ip.click('text=Añadir persona'); ip.click('text=Su carpeta y Compartida'); ip.click('text=Sí: enseñarle'); ip.wait_for_selector('.qr svg'); ip.screenshot(path=N+'/m1.png')
    M=api('invite',role='equipo',sure=True)['link']; m=phone(M); m.wait_for_selector('text=Crea tu usuario'); m.screenshot(path=N+'/m2.png'); signup(m,'Mar','otra-clave-1'); m.wait_for_selector('text=De todos'); m.wait_for_timeout(300); m.screenshot(path=N+'/m3.png')
    ok('Mar ve solo lo suyo',m.locator('.item').count()==2 and 'Héctor' not in m.inner_text('.list'))
    def until(g,js,secs=60):
        e=time.time()+secs
        while time.time()<e:
            if g.evaluate(js): return
            g.wait_for_timeout(60)
        raise Exception('no llega: '+js+str(g.evaluate("jobs.map(j=>[j.state,j.got,j.why])")))
    ask=lambda g,o:g.evaluate("o=>line.ask(o).then(r=>r,e=>e)",o)
    for bad_path in ['Héctor','../..','Mar/../Héctor','Mar/../../home']: r=ask(m,{'op':'ls','path':bad_path}); ok('prohibido '+bad_path,'no' in r,r.get('no'))
    ok('no puede invitar','no' in ask(m,{'op':'invite','role':'acceso'})); ok('no puede echar','no' in ask(m,{'op':'kick','id':'x'}))
    # automatic folders
    m.wait_for_timeout(3000); m.set_input_files('#pick',[big,dji,srt,osmo,foto]); m.wait_for_selector('dialog .item select'); m.wait_for_timeout(500); m.screenshot(path=N+'/m4.png'); t=time.time(); m.click('dialog >> text=Guardar 5'); m.wait_for_selector('text=Guardado en el PC',timeout=60000); ok('enviado',True,f'{44/(time.time()-t):.0f} MB/s'); m.screenshot(path=N+'/m5.png')
    for s,d in [(big,'Mar/iPhone/IMG_1.MOV'),(dji,'Mar/Dron/DJI_0001.MP4'),(srt,'Mar/Dron/DJI_0001.SRT'),(osmo,'Mar/Osmo/DJI_2.MP4'),(foto,'Mar/Fotos/foto.png')]: ok(d,os.path.exists(R+'/'+d) and h(s)==h(R+'/'+d))
    ok('sin restos',not [q for _,_,fs in os.walk(R) for q in fs if q.startswith('.')]); ok('fecha original',abs(os.path.getmtime(R+'/Mar/iPhone/IMG_1.MOV')-os.path.getmtime(big))<2)
    # shared
    m.click('text=Vale'); m.click('.item:has-text("Compartida")'); m.click('text=Nueva carpeta'); m.fill('dialog input','2026-12-24 Cabalgata Papá Noel'); m.click('dialog >> text=Guardar'); m.wait_for_selector('nav >> text=Cabalgata'); m.wait_for_timeout(300); m.set_input_files('#pick',[foto]); m.click('dialog >> text=Guardar 1'); m.wait_for_selector(':is(.item:has-text("foto.png"),.tile[aria-label="foto.png"])')
    open(foto,'ab').write(b'x'); m.set_input_files('#pick',[foto]); m.click('dialog >> text=Guardar 1'); m.wait_for_selector(':is(.item:has-text("foto (2).png"),.tile[aria-label="foto (2).png"])'); ok('no pisa',True)
    ip.click('text=Hecho'); ip.wait_for_selector('.chip.red'); ip.screenshot(path=N+'/m6.png'); ip.click('text=Volver'); ip.click('.item:has-text("Compartida")'); ip.click('.item:has-text("Cabalgata")'); ip.click(':is(.item:has-text("foto.png"),.tile[aria-label="foto.png"])'); ip.wait_for_selector('dialog img'); ip.wait_for_timeout(300); ip.screenshot(path=N+'/m7.png'); ok('otro la ve',ip.evaluate("document.querySelector('dialog img').naturalWidth")==512); ip.click('text=Cerrar')
    r=ip.evaluate("async()=>{const t=x=>{};const b=await fetchFile({n:'IMG_1.MOV'},'Mar/iPhone/IMG_1.MOV',t);const h=await crypto.subtle.digest('SHA-256',await b.arrayBuffer());return [...new Uint8Array(h)].map(v=>v.toString(16).padStart(2,'0')).join('')}"); ok('bajar vídeo entero',r==h(big))
    # the owner, from the phone
    for op in ({'op':'del','paths':['Mar/iPhone/IMG_1.MOV']},{'op':'move','paths':['Compartida/2026-12-24 Cabalgata Papá Noel'],'path':'Mar'},{'op':'trash'},{'op':'purge','ids':['x']}): ok('Mar no puede '+op['op'],'dueño' in ask(m,op).get('no',''))
    ok('fijas','no se puede' in ask(ip,{'op':'del','paths':['Mar']}).get('no','') and 'no se puede' in ask(ip,{'op':'move','paths':['Compartida'],'path':'Héctor'}).get('no','')); ok('fuera no',ask(ip,{'op':'del','paths':['../home']}).get('n')==0 and os.path.exists(N+'/home/datos.json')); ok('dentro de sí no','misma' in ask(ip,{'op':'move','paths':['Mar/Dron'],'path':'Mar/Dron'}).get('bad',''))
    ip.click('nav >> text=Nube'); ip.click('.item:has-text("Mar")'); ip.click('.item:has-text("Dron")'); ip.wait_for_selector(':is(.item:has-text("DJI_0001.MP4"),.tile[aria-label="DJI_0001.MP4"])'); ip.click('text=Elegir'); ip.click(':is(.item:has-text("DJI_0001.MP4"),.tile[aria-label="DJI_0001.MP4"])'); ip.click('.item:has-text("DJI_0001.SRT")'); ip.wait_for_timeout(200); ip.screenshot(path=N+'/n1.png')
    ip.click('.three >> text=Mover'); ip.click('dialog .item:has-text("Compartida")'); ip.click('dialog .item:has-text("Cabalgata")'); ip.wait_for_timeout(400); ip.screenshot(path=N+'/n2.png'); ip.click('dialog >> text=Mover aquí'); ip.wait_for_selector('text=Movido: 2'); ok('mover',h(dji)==h(R+'/Compartida/2026-12-24 Cabalgata Papá Noel/DJI_0001.MP4') and not os.path.exists(R+'/Mar/Dron/DJI_0001.MP4'))
    ip.click('nav >> text=Mar'); ip.click('.item:has-text("Osmo")'); ip.wait_for_selector(':is(.item:has-text("DJI_2.MP4"),.tile[aria-label="DJI_2.MP4"])'); ip.click('text=Elegir'); ip.click(':is(.item:has-text("DJI_2.MP4"),.tile[aria-label="DJI_2.MP4"])'); ip.click('.three >> text=Nombre'); ip.fill('dialog input','Entrada'); ip.click('dialog >> text=Guardar'); ip.wait_for_selector(':is(.item:has-text("Entrada.MP4"),.tile[aria-label="Entrada.MP4"])'); ok('cambiar nombre',True)
    ip.click('nav >> text=Mar'); ip.wait_for_selector('.item:has-text("Osmo")'); ip.click('text=Elegir'); ip.click('.item:has-text("Osmo")'); ip.click('.three >> text=Borrar'); ip.wait_for_selector('text=En la papelera: 1'); ok('borrar carpeta',not os.path.exists(R+'/Mar/Osmo')); ok('nadie ve la papelera',not any('papelera' in str(i) for i in ask(ip,{'op':'ls','path':''})['list']) and 'no' in ask(ip,{'op':'ls','path':'.papelera'}))
    ip.click('text=Personas'); ip.click('button:has-text("Papelera")'); ip.wait_for_selector('text=Estaba en Mar'); ip.wait_for_timeout(200); ip.screenshot(path=N+'/n3.png'); ip.click('text=Recuperar'); ip.wait_for_selector('text=Está vacía'); ok('recuperar',h(osmo)==h(R+'/Mar/Osmo/Entrada.MP4'))
    ask(ip,{'op':'del','paths':['Mar/Osmo/Entrada.MP4']}); i=ask(ip,{'op':'trash'})['trash'][0]['id']; ok('borrar del todo',ask(ip,{'op':'purge','ids':[i]})['n']==1 and os.listdir(R+'/.papelera')==[]); ip.click('text=Volver'); ip.click('text=Volver')
    # link + acceptance + stranger's device
    K=api('invite',role='equipo',sure=False)['link']; d=phone(K); signup(d,'Dani','clave-dani-9'); d.wait_for_selector('text=Falta que te acepten'); ip.wait_for_selector('text=quiere entrar'); ip.screenshot(path=N+'/m8.png'); a.wait_for_selector('text=quiere entrar'); a.wait_for_timeout(300); a.screenshot(path=N+'/p3.png',full_page=True); ip.click('text=Aceptar'); d.wait_for_selector('text=De todos'); ok('aceptado desde el móvil',True)
    z=phone(M.rsplit('.',1)[0]); z.wait_for_selector('text=Entra en HRF'); z.fill('input[name=username]','mar'); z.fill('input[name=password]','otra-clave-1'); z.click('button.big'); z.wait_for_selector('text=Falta que te acepten'); ok('móvil nuevo espera',True)
    y=phone(M.rsplit('.',1)[0]); y.wait_for_selector('text=Entra en HRF')
    rs=[ask(y,{'op':'login','name':'Mar','pass':'mala%d'%i}).get('no') for i in range(6)]; ok('bloqueo',"Demasiados" in rs[-1],rs[-1]); rs=ask(y,{'op':'login','name':'Mar','pass':'otra-clave-1'}).get('no'); ok('bloqueado aunque acierte','Demasiados' in (rs or ''))
    ok('sin entrar no hay nada',ask(y,{'op':'ls','path':''}).get('out')==True)
    # the face
    q=phone(api('invite',role='equipo',sure=True)['link']); cd=q.context.new_cdp_session(q); cd.send('WebAuthn.enable'); vid=cd.send('WebAuthn.addVirtualAuthenticator',{'options':{'protocol':'ctap2','transport':'internal','hasResidentKey':True,'hasUserVerification':True,'isUserVerified':True,'automaticPresenceSimulation':True}})['authenticatorId']
    q.reload(); signup(q,'José','clave-jose-1'); q.wait_for_selector('text=la próxima vez?'); q.wait_for_timeout(300); q.screenshot(path=N+'/m9.png'); q.click('.blue .yes'); q.wait_for_selector('text=Hecho.'); q.reload(); q.wait_for_selector('text=De todos'); ok('entra con la cara',True)
    cd.send('WebAuthn.setUserVerified',{'authenticatorId':vid,'isUserVerified':False}); q.reload(); q.wait_for_selector('text=Hola, José'); q.wait_for_timeout(1500); q.screenshot(path=N+'/m10.png'); ok('otra cara no entra',q.locator('text=De todos').count()==0 and ask(q,{'op':'ls','path':''}).get('out')==True)
    q.click('text=Entrar con mi contraseña'); q.fill('input[name=password]','clave-jose-1'); q.click('button.big'); q.wait_for_selector('text=De todos'); ok('con contraseña sí',True)
    # an old page renews itself
    OLD[0]=1; q.reload(); q.wait_for_timeout(4000); ok('se actualiza sola',OLD[0]==0 and 'vieja' not in q.evaluate('MINE'),q.evaluate('MINE')); q.click('text=Entrar con mi contraseña'); q.fill('input[name=password]','clave-jose-1'); q.click('button.big'); q.wait_for_selector('text=De todos')
    # leaving and coming back
    q.click('text=Salir (José)'); q.wait_for_selector('text=Hola, José'); ok('salir: fuera',ask(q,{'op':'ls','path':''}).get('out')==True); q.reload(); q.wait_for_selector('text=Hola, José'); cd.send('WebAuthn.setUserVerified',{'authenticatorId':vid,'isUserVerified':True}); q.click('text=Entrar con Touch ID'); q.wait_for_selector('text=De todos'); ok('salir y volver con la cara',True); q.reload(); q.wait_for_selector('text=De todos')
    d.click('text=Salir (Dani)'); d.wait_for_selector('text=Entra en HRF'); d.reload(); d.wait_for_selector('text=Entra en HRF'); ok('sin contraseña no',ask(d,{'op':'ls','path':''}).get('out')==True); d.fill('input[name=password]','clave-dani-9'); d.click('button.big'); d.wait_for_selector('text=De todos'); ok('salir y volver sin permiso del dueño',True)
    # cut in the middle, PC restarted
    m.reload(); m.wait_for_selector('text=De todos'); ok('vuelve sola',True); m.wait_for_timeout(3000)
    g2=f('LARGO.MOV',atom(b'ftyp',b'qt  ')+atom(b'mdat',os.urandom(240_000_000))+atom(b'moov',b'iPhone 18'))
    m.set_input_files('#pick',[g2]); m.click('dialog >> text=Guardar 1'); until(m,"jobs.some(j=>j.state==='go'&&j.got>40e6)"); P.kill(); P.wait(); at=m.evaluate("jobs.at(-1).got"); time.sleep(2); P=pc()
    until(m,"jobs.at(-1).state==='go'&&jobs.at(-1).b0>0"); ok('sigue por donde iba',True,f"{at/1e6:.0f} -> {m.evaluate('jobs.at(-1).b0')/1e6:.0f} MB")
    m.wait_for_selector('text=Guardado en el PC',timeout=90000); ok('largo entero',h(g2)==h(R+'/Mar/iPhone/LARGO.MOV'))
    a.goto('http://127.0.0.1:47811/'); a.wait_for_selector('text=Personas'); a.wait_for_timeout(2500); a.screenshot(path=N+'/p4.png',full_page=True)
    i=[u['id'] for u in api('state')['people'] if u['name']=='Mar'][0]; api('kick',id=i); m.wait_for_selector('text=Entra en HRF'); ok('quitar',os.path.exists(R+'/Mar/iPhone/IMG_1.MOV')); m.reload(); m.wait_for_selector('text=Entra en HRF'); ok('ya no entra',True)
    print('errores',[e for e in errs if 'Failed to load' not in e][:8]); b.close()
import urllib.request
try: r=urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:47811/api',data=b'{"op":"state"}',method='POST')).status
except Exception as e: r=e.code
print('orden sin llave',r); P.kill(); print('FALLOS',bad)
