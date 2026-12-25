import sys,re
s=open('/home/claude/nube/test/t12.py').read(); i=s.index("    # talking\n"); j=s.index("    print('errores'")
s=s[:i]+open('/home/claude/nube/test/t18_cuerpo.py').read()+s[j:]
s=s.replace("/tmp/nube12","/tmp/nube18").replace("d=docx.Document()",open('/home/claude/nube/test/t13_antes.py').read()+"\nd=docx.Document()",1)
s=s.replace("h=signup('dueño','Héctor'); m=signup('equipo','Mar')","h=signup('dueño','Héctor'); m=signup('equipo','Mar'); h.context.grant_permissions(['camera','microphone']); m.context.grant_permissions(['camera','microphone'])").replace("m.wait_for_selector('text=10 en todas')","m.wait_for_selector('.tile')").replace("r['total']==10","r['total']>=10").replace("if q.get('light')==0 and","if q.get('light')==0 and q.get('spoken')==0 and")
s=s.replace("'--use-fake-device-for-media-stream',","'--use-fake-device-for-media-stream','--use-file-for-fake-video-capture=/tmp/cara.mjpeg',")
s=s.replace("'NUBE_TOOLS'","'NUBE_PUSH_TEST':'1','NUBE_TOOLS'",1)
L_=re.search(r'^P=(subprocess[^\n]*?)(;|$)',s,re.M).group(1)
s=s.replace('\nP=','\npc=lambda:'+L_+'\nP=',1)
s=s.replace("window.NUBE_BRIDGE='ws","{const o=RTCPeerConnection.prototype.createDataChannel;RTCPeerConnection.prototype.createDataChannel=function(...a){return window.CH=o.apply(this,a)}}window.NUBE_BRIDGE='ws")
exec(compile(s,'t13','exec'))
