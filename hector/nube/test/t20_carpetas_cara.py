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
    B=R+'/Hector/iPhone 26-12-2026'
    from PIL import Image
    for d in ['202009_a','202203_b','202612_a','De iCloud','209913_a']:
        os.makedirs(B+'/'+d);Image.new('RGB',(300,200),'blue').save(B+'/'+d+'/IMG_1.JPG');open(B+'/'+d+'/IMG_1.AAE','w').write('x')
    L=api('invite',role='dueño',sure=True)['link'];h=phone(L);h.wait_for_selector('text=Crea tu usuario');h.fill('input[name=username]','Jefe');h.fill('input[name=password]','clave-de-prueba');h.click('text=Crear mi usuario');h.wait_for_selector('text=De todos')
    def go(t):h.click('.item:has-text("%s")'%t);h.wait_for_timeout(700)
    go('Hector');go('iPhone 26');t=h.inner_text('body');h.screenshot(path='/tmp/v1.png')
    ok('nombres',all(x in t for x in ['2020-09 Septiembre','2022-03 Marzo (2)','2026-12 Diciembre','De iCloud','209913_a']) and '202009_a' not in t)
    go('2020-09');t=h.inner_text('body');h.screenshot(path='/tmp/v2.png');ok('sin AAE','AAE' not in t);ok('ruta','2020-09 Septiembre' in t and '202009_a' not in t);ok('foto',h.locator('.tile').count()==1)
    h.click('.tile');h.wait_for_timeout(1500);t=h.inner_text('dialog');ok('ficha','Septiembre' in t and '202009_a' not in t,t.replace(chr(10),'|')[:200]);h.click('dialog >> text=Cerrar')
    h.click('text=Cambiar el nombre de esta carpeta');h.wait_for_timeout(300);ok('renombrar',h.input_value('dialog input')=='2020-09 Septiembre');h.keyboard.press('Enter');h.wait_for_timeout(600);ok('sin cambiar nada',os.path.isdir(B+'/202009_a'))
    h.click('text=‹ Atrás');h.wait_for_timeout(700);ok('atras','2022-03 Marzo (2)' in h.inner_text('body'))
    h.click('text=Fotos >> nth=0');h.wait_for_timeout(1500);print(h.inner_text('body')[:300].replace(chr(10),'|'))
    ok('AAE en disco',os.path.exists(B+'/202009_a/IMG_1.AAE'))
    cd=h.context.new_cdp_session(h);cd.send('WebAuthn.enable');av=cd.send('WebAuthn.addVirtualAuthenticator',{'options':{'protocol':'ctap2','transport':'internal','hasResidentKey':True,'hasUserVerification':True,'isUserVerified':True,'automaticPresenceSimulation':True}})['authenticatorId']
    h.reload();h.wait_for_selector('text=De todos');h.wait_for_timeout(800);h.click('.ask.blue >> text=Sí');h.wait_for_selector('text=Hecho.')
    h.evaluate("()=>{pass=undefined}");h.context.clear_cookies();h.reload();h.wait_for_timeout(300);print('al abrir:',h.inner_text('body')[:120].replace(chr(10),'|'))
    h.wait_for_selector('text=De todos',timeout=9000);ok('entra solo con la cara, sin tocar',True)
    cd.send('WebAuthn.setUserVerified',{'authenticatorId':av,'isUserVerified':False});h.reload();h.wait_for_selector('text=Entrar con mi contraseña');h.wait_for_selector('button.big:has-text("Entrar con ")',timeout=70000);ok('si no te reconoce sale el botón',True);h.screenshot(path='/tmp/v3.png')
    cd.send('WebAuthn.setUserVerified',{'authenticatorId':av,'isUserVerified':True});h.click('button.big:has-text("Entrar con ")');h.wait_for_selector('text=De todos',timeout=9000);ok('el botón sigue valiendo',True)
    ok('sin errores',not errs,errs)
finally:
  P.terminate();br.terminate();print('MAL',bad)
