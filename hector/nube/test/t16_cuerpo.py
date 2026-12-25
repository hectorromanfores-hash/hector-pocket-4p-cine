
    m.click('nav >> text=Nube'); m.wait_for_selector('.item:has-text("Tu carpeta")')
    G=N+'/g.mov'; open(G,'wb').write(os.urandom(400_000_000)); H_=N+'/h.mov'; open(H_,'wb').write(os.urandom(200_000_000))
    m.evaluate("""()=>{window.T={read:0,hash:0,piece:0,load:0,lane:0,sum:0};const a=line.ask;line.ask=async(o,...r)=>{const t=performance.now();try{return await a(o,...r)}finally{if(o.op==='sum')T.sum+=performance.now()-t}};const d=crypto.subtle.digest.bind(crypto.subtle);crypto.subtle.digest=async(...x)=>{const t=performance.now();try{return await d(...x)}finally{T.hash+=performance.now()-t}};const s=Blob.prototype.arrayBuffer;Blob.prototype.arrayBuffer=async function(){const t=performance.now();try{return await s.call(this)}finally{T.read+=performance.now()-t}};}""")
    P2=subprocess.run("ps -eo pid,args | grep 'NUBETES[T]' | awk '{print $1}'",shell=True,capture_output=True,text=True).stdout.split()[0]
    for f_,n_ in ((H_,200),(G,400)):
        m.evaluate("()=>{for(const k in T)T[k]=0}"); m.set_input_files('#pick',[f_]); m.wait_for_selector('.tick'); m.wait_for_timeout(1000); c0=sum(map(int,open(f'/proc/{P2}/stat').read().split()[13:15])); m.click('dialog >> text=/^Guardar \\d/'); e=time.time(); m.wait_for_timeout(50)
        while time.time()-e<150 and not m.evaluate("jobs.length&&jobs.at(-1).state==='done'"): m.wait_for_timeout(100)
        t=time.time()-e; print('     ',n_,'MB en',round(t,1),'s =',round(n_/t,1),'MB/s · CPU del PC',(sum(map(int,open(f'/proc/{P2}/stat').read().split()[13:15]))-c0)/100,'s',m.evaluate("JSON.stringify(T)"))
    L=[]
    for i in range(80): p_=N+f'/f{i}.mov'; open(p_,'wb').write(os.urandom(1_500_000)); L.append(p_)
    m.wait_for_timeout(1000); m.set_input_files('#pick',L); m.wait_for_selector('.tick'); m.wait_for_timeout(2000); m.click('dialog >> text=/^Guardar \\d/'); e=time.time()
    while time.time()-e<100 and not m.evaluate("jobs.length>70&&jobs.every(j=>j.state==='done')"): m.wait_for_timeout(50)
    print('      80 de 1,5 MB en',round(time.time()-e,1),'s')
