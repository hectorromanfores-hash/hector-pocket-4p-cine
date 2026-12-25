# A stand-in for the assistant's head: right shape, simple answers. It keeps what it was asked.
import http.server,json,re,sys
L=[]
class H(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a):pass
    def do_GET(s): b=json.dumps(L[-40:]).encode(); s.send_response(200); s.end_headers(); s.wfile.write(b)
    def do_POST(s):
        q=json.loads(s.rfile.read(int(s.headers['Content-Length']))); k=q['response_format']['json_schema']['schema']['properties']; m=q['messages'][-1]['content']; t=m if isinstance(m,str) else m[-1]['text']; pics=0 if isinstance(m,str) else len(m)-1; L.append({'k':list(k),'pics':pics,'t':t[:3000]})
        if 'escena' in k: r={'escena':'Una persona en la playa al atardecer' if 'cuatro' not in t else 'Gente bailando en la calle','lugar':'playa' if 'cuatro' not in t else 'calle','momento':'atardecer','personas':1 if 'cuatro' not in t else 20,'cosas':'arena, mar','texto':''}
        elif 'clase' in k: v='vado' in t; r={'clase':'factura','asunto':'Ruedas','quien':'Taller','fecha':'','palabras':'','texto':''} if 'Factura' in t else {'clase':'instancia','asunto':'Solicitud de vado permanente' if v else 'Solicitud de licencia de obras','quien':'Ayuntamiento de Benicarló','fecha':'','palabras':'solicitud, permiso','texto':'solicitud leida en el escaneo' if pics else ''}
        elif 'accion' in k:
            u=re.search('Ahora dice: «(.*)»',t).group(1).lower(); f=json.loads(re.search('Filtro de antes: (.*)',t).group(1)); r={'accion':'buscar','filtro':f,'numero':0,'dice':''}
            if 'playa' in u: f.update(tipo='foto',conceptos=[['playa','mar','costa']])
            elif 'instancia' in u: f.update(tipo='doc',conceptos=[['instancia','solicitud'],['ayuntamiento']])
            elif 'vado' in u: r['accion']='afinar'; f['conceptos'].append(['vado'])
            elif 'no me acuerdo' in u: f.update(tipo='video',conceptos=[['vídeo','grabación'],['no me acuerdo','fecha desconocida']])
            elif 'todas' in u: f.update(tipo='media',conceptos=[['todas','fotos y vídeos']])
            elif 'dinosaurio' in u: f.update(tipo='video',conceptos=[['dinosaurio']])
            elif 'ninguna' in u: r['accion']='otras'
            elif 'primera' in u: r.update(accion='abrir',numero=1)
            else: f.update(tipo='',conceptos=[[u]])
        else: n=re.search(r'Encontradas: (\d+)',t).group(1); r={'dice':f'He encontrado {n}. ¿Cuál buscas?','opciones':['La del vado','La de obras']}
        b=json.dumps({'choices':[{'message':{'content':json.dumps(r)}}]}).encode(); s.send_response(200); s.end_headers(); s.wfile.write(b)
http.server.ThreadingHTTPServer(('127.0.0.1',8077),H).serve_forever()
