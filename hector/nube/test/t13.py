import sys,re
s=open('/home/claude/nube/test/t12.py').read(); i=s.index("    # talking\n"); j=s.index("    print('errores'")
s=s[:i]+open('/home/claude/nube/test/t13_cuerpo.py').read()+s[j:]
s=s.replace("/tmp/nube12","/tmp/nube13").replace("d=docx.Document()",open('/home/claude/nube/test/t13_antes.py').read()+"\nd=docx.Document()",1)
s=s.replace("h=signup('dueño','Héctor'); m=signup('equipo','Mar')","h=signup('dueño','Héctor'); m=signup('equipo','Mar'); h.context.grant_permissions(['camera','microphone']); m.context.grant_permissions(['camera','microphone'])").replace("m.wait_for_selector('text=10 en todas')","m.wait_for_selector('.tile')").replace("r['total']==10","r['total']>=10").replace("if q.get('light')==0 and","if q.get('light')==0 and q.get('spoken')==0 and")
s=s.replace("'--use-fake-device-for-media-stream',","'--use-fake-device-for-media-stream','--use-file-for-fake-video-capture=/tmp/cara.mjpeg',")
exec(compile(s,'t13','exec'))
