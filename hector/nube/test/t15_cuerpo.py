    def busca(g,t):
        n=g.locator('.it').count(); g.fill('.say input',t); g.click('.say >> text=Buscar'); e=time.time()
        while time.time()-e<30 and (g.locator('.it').count()<=n or g.locator('.dots').count()): g.wait_for_timeout(50)
        return g.locator('.it').last.inner_text()+' | '+' / '.join(g.locator('.chips .chip').all_inner_texts())
    K=lambda g:g.evaluate("talk.at(-1).list.map(i=>i.n)")

    import http_ece,base64,hashlib; from cryptography.hazmat.primitives.asymmetric import ec; from cryptography.hazmat.primitives import serialization as S
    J=lambda g,s:g.evaluate(s)
    def espera(g,s,t=60):
        e=time.time()
        while time.time()-e<t:
            try:
                if g.evaluate(s): return True
            except Exception: pass
            g.wait_for_timeout(150)
        return False
    m.click('nav >> text=Nube'); m.wait_for_selector('.item:has-text("Tu carpeta")')
    def manda(L,b='dialog button:has-text("Guardar ")'):
        m.set_input_files('#pick',L); m.wait_for_selector('.tick'); m.wait_for_timeout(1200); m.click('dialog >> text=/^Guardar \\d/')
    X=[]
    for i in range(6): p_=N+f'/x{i}.mov'; open(p_,'wb').write(os.urandom(400_000+i)); X.append(p_)
    manda(X[:4]); ok('cuatro',espera(m,"jobs.length===4&&jobs.every(j=>j.state==='done')")); m.wait_for_timeout(9500); ok('el cartel se va solo',m.locator('#jobs').is_hidden())
    D=[os.path.dirname(x) for x in glob.glob(R+'/Mar/**/x0.mov',recursive=True)][0]; print('     ',D)
    manda(X); m.wait_for_selector('text=ya están guardados'); m.screenshot(path=N+'/e1.png'); print('     ',m.locator('dialog').inner_text().replace('\n',' | ')); m.click('text=Saltar los repetidos'); ok('salta y manda lo nuevo',espera(m,"jobs.length===2&&jobs.every(j=>j.state==='done')") and len(glob.glob(R+'/Mar/**/x*.mov',recursive=True))==6)
    manda(X[:1]); m.wait_for_selector('text=ya está guardado'); m.click('text=Guardar otra copia'); m.wait_for_timeout(2500); ok('otra copia',os.path.exists(D+'/x0 (2).mov'))
    open(X[1],'wb').write(b'z'*500_000); manda(X[1:2]); m.wait_for_selector('text=Ya hay otro con ese nombre'); m.screenshot(path=N+'/e2.png'); m.click('text=Reemplazar'); m.wait_for_timeout(2500); ok('reemplaza',open(D+'/x1.mov','rb').read(3)==b'zzz' and not os.path.exists(D+'/x1 (2).mov')); ok('el viejo, en la papelera',any(x['from'].endswith('x1.mov') and x['s']==400_001 for x in ask(h,{'op':'trash'})['trash']))
    shutil.move(D+'/x2.mov',R+'/Mar/Papeles/x2.mov'); h.wait_for_timeout(3500); manda(X[2:3]); m.wait_for_selector('text=Ya lo tienes en'); print('     ',m.locator('dialog').inner_text().replace('\n',' | ')); m.click('text=No volver a ponerlo'); m.wait_for_timeout(500); ok('en otra carpeta',not os.path.exists(D+'/x2.mov'))
    ok('no mira lo de otros',ask(m,{'op':'hay','rows':[{'p':'Héctor/Viaje','m':[],'n':'secreta.jpg','s':1},{'p':'Mar/../Héctor','m':[],'n':'a','s':1}]})['list']==[])
    # a big one: ways measured, several channels, the PC falls in the middle
    G=N+'/gordo.mov'; open(G,'wb').write(os.urandom(420_000_000)); HG=hashlib.sha256(open(G,'rb').read()).hexdigest()
    m.evaluate("line.unlane()"); manda([G]); ok('mide antes',espera(m,"bars.note",20)); m.screenshot(path=N+'/e3.png'); ok('tres canales',espera(m,"line.ways().length===3",30),J(m,"line.ways()")); e0=time.time(); ok('corre',espera(m,"jobs[0].got>120e6",90)); m.wait_for_timeout(300); m.screenshot(path=N+'/e4.png'); print('     ',m.locator('#jobs').inner_text().replace('\n',' | '))
    P.kill(); P.wait(); DJ=json.load(open(N+'/home/datos.json')); u=[x for x in DJ['users'] if x['name']=='Mar'][0]; ok('guarda la marca, no la llave',len(DJ['passes'])>=2 and all(len(x['k'])>=40 and set(x)=={'k','device','until'} for x in DJ['passes'])); u['devices'][-1]['face']={'id':'AAAA','key':'AAAA','n':0}; json.dump(DJ,open(N+'/home/datos.json','w')); time.sleep(1); P=pc()
    ok('sigue sin pedir la cara',espera(m,"state==='in'&&line.ready&&jobs[0].b0>0",60),J(m,"jobs[0].b0/1e6|0")); ok('acaba',espera(m,"jobs[0].state==='done'",150)); gg=glob.glob(R+'/Mar/**/gordo.mov',recursive=True); ok('idéntico',gg and hashlib.sha256(open(gg[0],'rb').read()).hexdigest()==HG); ok('sin restos',not glob.glob(R+'/**/.~*',recursive=True))
    m.evaluate("()=>{slow(27e9,10800,false).then(v=>{window.V=v})}"); m.wait_for_timeout(300); m.screenshot(path=N+'/e5.png'); print('     ',m.locator('dialog').inner_text().replace('\n',' | ')); m.click('text=Esperar al wifi'); m.wait_for_timeout(200); ok('esperar',J(m,'V')==False)
    m.click('nav >> text=Nube'); m.click('text=Probar velocidad'); m.wait_for_selector('text=por segundo',timeout=40000); m.screenshot(path=N+'/e6.png'); print('     ',m.locator('dialog').inner_text().replace('\n',' | ')); m.click('dialog >> text=Cerrar')
    # notices
    k=ec.generate_private_key(ec.SECP256R1()); pb=k.public_key().public_bytes(S.Encoding.X962,S.PublicFormat.UncompressedPoint); au=os.urandom(16); b6=lambda x:base64.urlsafe_b64encode(x).decode().rstrip('='); GOT=[]
    class C(http.server.BaseHTTPRequestHandler):
        def log_message(s,*a):pass
        def do_POST(s): d_=s.rfile.read(int(s.headers['Content-Length'])); GOT.append((s.headers['Authorization'],json.loads(http_ece.decrypt(d_,private_key=k,auth_secret=au,version='aes128gcm')))); s.send_response(201); s.end_headers()
    threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1',8097),C).serve_forever,daemon=True).start(); sub={'endpoint':'https://localhost:8097/a','keys':{'p256dh':b6(pb),'auth':b6(au)}}
    espera(h,"state==='in'&&line.ready",40); r=ask(h,{'op':'avisame','sub':sub}); ok('aviso de prueba',r.get('sent') and len(GOT)==1,GOT[-1][1] if GOT else r); ok('Mar no puede','no' in ask(m,{'op':'avisame','sub':sub})); ok('a otro sitio no','no' in ask(h,{'op':'avisame','sub':{**sub,'endpoint':'https://example.com/a'}}))
    ti,sg=GOT[0][0].split(' t=')[1].split(', k='); a_,b_,c_=ti.split('.'); pk=base64.urlsafe_b64decode(sg+'=='); from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature; from cryptography.hazmat.primitives import hashes; q_=base64.urlsafe_b64decode(c_+'=='); ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(),pk).verify(encode_dss_signature(int.from_bytes(q_[:32],'big'),int.from_bytes(q_[32:],'big')),(a_+'.'+b_).encode(),ec.ECDSA(hashes.SHA256())); ok('firma válida',pk.hex()==h.evaluate("[...un(me.vapid)].map(x=>x.toString(16).padStart(2,'0')).join('')"))
    L2=ask(h,{'op':'invite','role':'equipo','sure':False}); v=phone(L2.get('link') or L2['url']); v.wait_for_selector('input[name=password]'); v.fill('input[name=username]','Víctor'); v.fill('input[name=password]','clave-victor-9'); v.click('button.big'); v.wait_for_selector('text=Falta que te acepten'); v.wait_for_timeout(1500); ok('avisa: quiere entrar',len(GOT)==2 and 'Víctor quiere entrar' in GOT[-1][1]['body'],GOT[-1][1])
    # a photo opens at once
    im=Image.effect_noise((3000,2000),80).convert('RGB'); im.save(R+'/Mar/Papeles/grande.jpg',quality=95); ask(h,{'op':'move','paths':[],'path':''}); espera(m,"line.ask({op:'mini',path:'Mar/Papeles/grande.jpg'}).then(r=>!!r.b,()=>false)",60); m.click('.item:has-text("Tu carpeta")'); m.wait_for_timeout(500); m.click('.item:has-text("Papeles")'); m.wait_for_selector('.tile[aria-label="grande.jpg"]'); m.click('.tile[aria-label="grande.jpg"]'); m.wait_for_selector('.view img'); w0=m.evaluate("document.querySelector('.view img').naturalWidth"); m.screenshot(path=N+'/e7.png'); m.click('text=Ver original'); m.wait_for_timeout(2500); ok('primero ligera, luego original',w0==1024 and m.evaluate("document.querySelector('.view img').naturalWidth")==3000,w0); m.click('dialog >> text=Cerrar')
    # without a day, and papers: asked
    h.click('.find'); busca(h,'Créame en Compartida una carpeta que se llame Cabalgata, del 24 de diciembre'); busca(h,'Sí, créala'); m.click('nav >> text=Nube'); m.wait_for_timeout(400); W=N+'/w'; os.makedirs(W); real(T+'obama.jpg',W+'/c.jpg','2026:12:24 18:00:00'); shutil.copy(N+'/s.jpg',W+'/IMG-wa.jpg'); shutil.copy(R+'/Mar/Papeles/doc1.pdf',W+'/cartel.pdf'); m.set_input_files('#pick',[W+'/c.jpg',W+'/IMG-wa.jpg',W+'/cartel.pdf']); m.wait_for_selector('text=¿Te lo organizo?'); m.wait_for_timeout(300); print('     ',m.locator('dialog').inner_text().replace('\n',' | ')); m.screenshot(path=N+'/e8.png')
    m.locator('.grp').nth(0).locator('button',has_text='Con lo de todos').click(); [m.locator('.grp').nth(i).locator('button',has_text='Sí, con lo de todos').click() for i in (1,2)]; m.click('text=Organízalo'); m.wait_for_timeout(1500); m.click('text=Saltar los repetidos') if m.locator('text=Saltar los repetidos').count() else None; m.click('text=Guardar otra copia') if m.locator('text=Guardar otra copia').count() else None; m.wait_for_timeout(4000); E=R+'/Compartida/Cabalgata'; print('     ',[os.path.relpath(x,E) for x in glob.glob(E+'/**/*.*',recursive=True)]); ok('preguntadas, a su sitio',os.path.exists(E+'/Fotos/c.jpg') and os.path.exists(E+'/Fotos/IMG-wa.jpg'))
