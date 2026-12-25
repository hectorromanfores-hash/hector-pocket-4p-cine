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
    ok('directo',espera(m,"line.straight()",20)); 
    for v in range(3): m.evaluate("()=>{line.undirect()}"); ok('sin directo',not J(m,"line.straight()")); ok('la prueba lo recupera',J(m,"line.reach(9000)"))
    # lost by itself, as when the wifi blinks
    m.evaluate("()=>{const o=RTCPeerConnection.prototype.createDataChannel;}"); subprocess.run("true",shell=True)
    # a big one: ways measured, several channels, the PC falls in the middle
    G=N+'/gordo.mov'; open(G,'wb').write(os.urandom(420_000_000)); HG=hashlib.sha256(open(G,'rb').read()).hexdigest()
    manda([G]); ok('mide antes',espera(m,"bars.note",20)); m.screenshot(path=N+'/e3.png');  e0=time.time(); ok('corre',espera(m,"jobs[0].got>60e6",90)); m.evaluate('()=>{CH.close()}'); ok('se corta el directo a mitad y vuelve',espera(m,"line.straight()",25)); ok('y sigue',espera(m,"jobs[0].got>150e6",90)); m.wait_for_timeout(300); m.screenshot(path=N+'/e4.png'); print('     ',m.locator('#jobs').inner_text().replace('\n',' | '))
    P.kill(); P.wait(); DJ=json.load(open(N+'/home/datos.json')); u=[x for x in DJ['users'] if x['name']=='Mar'][0]; ok('guarda la marca, no la llave',len(DJ['passes'])>=2 and all(len(x['k'])>=40 and set(x)=={'k','device','until'} for x in DJ['passes'])); u['devices'][-1]['face']={'id':'AAAA','key':'AAAA','n':0}; json.dump(DJ,open(N+'/home/datos.json','w')); time.sleep(1); P=pc()
    ok('sigue sin pedir la cara',espera(m,"state==='in'&&line.ready&&jobs[0].b0>0",60),J(m,"jobs[0].b0/1e6|0")); ok('acaba',espera(m,"jobs[0].state==='done'",150)); gg=glob.glob(R+'/Mar/**/gordo.mov',recursive=True); ok('idéntico',gg and hashlib.sha256(open(gg[0],'rb').read()).hexdigest()==HG); ok('sin restos',not glob.glob(R+'/**/.~*',recursive=True))
    m.evaluate("()=>{slow(27e9,10800,false).then(v=>{window.V=v})}"); m.wait_for_timeout(300); m.screenshot(path=N+'/e5.png'); print('     ',m.locator('dialog').inner_text().replace('\n',' | ')); m.click('text=Esperar al wifi'); m.wait_for_timeout(200); ok('esperar',J(m,'V')==False)
    m.click('nav >> text=Nube'); m.click('text=Probar velocidad'); m.wait_for_selector('text=por segundo',timeout=40000); m.screenshot(path=N+'/e6.png'); print('     ',m.locator('dialog').inner_text().replace('\n',' | ')); m.click('dialog >> text=Cerrar')
