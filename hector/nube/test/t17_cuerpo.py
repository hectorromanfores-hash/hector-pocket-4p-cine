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
    # without a day, and papers: asked
    h.click('.find'); busca(h,'Créame en Compartida una carpeta que se llame Cabalgata, del 24 de diciembre'); busca(h,'Sí, créala'); m.click('nav >> text=Nube'); m.wait_for_timeout(400); W=N+'/w'; os.makedirs(W); real(T+'obama.jpg',W+'/c.jpg','2026:12:24 18:00:00'); shutil.copy(N+'/s.jpg',W+'/IMG-wa.jpg'); shutil.copy(R+'/Mar/Papeles/doc1.pdf',W+'/cartel.pdf'); m.set_input_files('#pick',[W+'/c.jpg',W+'/IMG-wa.jpg',W+'/cartel.pdf']); m.wait_for_selector('text=¿Te lo organizo?'); m.wait_for_timeout(300); print('     ',m.locator('dialog').inner_text().replace('\n',' | ')); m.screenshot(path=N+'/e8.png')
    m.locator('.grp').nth(0).locator('button',has_text='Con lo de todos').click(); [m.locator('.grp').nth(i).locator('button',has_text='Sí, con lo de todos').click() for i in (1,2)]; m.click('text=Organízalo'); m.wait_for_timeout(1500); m.click('text=Saltar los repetidos') if m.locator('text=Saltar los repetidos').count() else None; m.click('text=Guardar otra copia') if m.locator('text=Guardar otra copia').count() else None; m.wait_for_timeout(4000); E=R+'/Compartida/Cabalgata'; print('     ',[os.path.relpath(x,E) for x in glob.glob(E+'/**/*.*',recursive=True)]); ok('preguntadas, a su sitio',os.path.exists(E+'/Fotos/c.jpg') and os.path.exists(E+'/Fotos/IMG-wa.jpg'))
