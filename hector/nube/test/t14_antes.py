T='/tmp/fx/face_recognition-1.4.2/tests/test_images/'
def gps(la,lo): f=lambda v:((int(v),1),(int(v%1*60),1),(int(v*3600%60*100),100)); return {1:b'N',2:f(la),3:b'E' if lo>=0 else b'W',4:f(abs(lo))}
def real(src,p,when,la=None,lo=None,add=None):
    im=Image.open(src).convert('RGB'); im.thumbnail((1400,1400))
    if add: b=Image.open(add).convert('RGB'); b=b.resize((int(b.width*im.height/b.height),im.height)); z=Image.new('RGB',(im.width+b.width,im.height)); z.paste(im,(0,0)); z.paste(b,(im.width,0)); im=z
    im.save(p,exif=piexif.dump({'0th':{piexif.ImageIFD.Model:b'iPhone 18 Pro Max'},'Exif':{piexif.ExifIFD.DateTimeOriginal:when.encode()},'GPS':gps(la,lo) if la else {}}))
real(T+'obama2.jpg',R+'/Compartida/yo_peniscola.jpg','2020:08:10 12:00:00',40.3589,0.4085); real(T+'obama3.jpg',R+'/Compartida/juntos.jpg','2021:05:05 12:00:00',41.3874,2.1686,add=T+'biden.jpg'); real(T+'biden.jpg',R+'/Compartida/otro.jpg','2022:05:05 12:00:00')
Image.new('RGB',(900,900),'orange').save(R+'/Compartida/IMG-20200817-WA0004.jpg')
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=gray:s=640x360:r=25','-i','/tmp/voz.wav','-shortest','-pix_fmt','yuv420p',R+'/Compartida/habla.mp4'])

for i in range(3): real(T+'obama3.jpg',R+f'/Héctor/cab{i}.jpg',f'2026:12:24 19:0{i}:00',40.3589,0.4085)
real(T+'obama2.jpg',R+'/Compartida/suelta.jpg','2026:12:24 19:30:00'); real(T+'obama2.jpg',R+'/Compartida/lejos.jpg','2026:12:24 19:30:00',40.4168,-3.7038)
