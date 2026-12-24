# Plan de HRF Director

Orden: 1) que arranque en el iPad y conecte con la Pocket 4P. 2) lo de abajo, en una sola fabricación. 3) traducción completa.
Todo sin cables al usarla (wifi y Bluetooth). Solo iPhone y iPad.

## Dos personas a la vez
- Operador: iPhone, conectado a la cámara. Director: iPad (sentado, con mando de juegos por Bluetooth), recibe la imagen compartida.
- Uno solo mueve la cámara. Botón «Tomo yo la cámara» en LOS DOS aparatos: pasa el movimiento al momento, sin esperar aceptación.
  Al cambiar: parar el cabezal antes, aviso grande de quién la lleva. Si se corta la conexión del que la lleva, parar y devolverla al operador.
- Quien no la mueve sigue pudiendo: balance de blancos, color, ISO, obturación, y tocar a la persona para volver a poner el recuadro de seguimiento.
- Con el control: palanca izquierda mueve, derecha zoom, A graba, y un botón del mando para tomar o soltar la cámara.
- Hoy el código (OpenCineRelay) solo permite un controlador para todo y no envía movimiento: añadir órdenes de movimiento y separar «mover» de «ajustar».
  Mantener compatibilidad con OpenPocketCine de la tienda si se puede; si no, avisar.

## Pantalla dividida con el dron
- Pocket a un lado con todos los mandos; dron al otro solo imagen, con LUT y guías. Tocar una la pone en grande.
- Dron: DJI Mini 4 Pro con RC 2 (sin apps ni HDMI). Directo RTMP de DJI Fly (720p, segundos de retraso) recibido por la app en el iPad.
- Resolver la red: compartir exige estar en el wifi de la Pocket; ver si el RC 2 puede entrar ahí o usar un wifi común.
- Nunca controlar el dron desde el iPad.

## Todos usan esta app
- Avisar si dos aparatos llevan versiones distintas. No hace falta compatibilidad con la app de la tienda.

## Futuro: mesa de 4 cámaras
- Hasta 4 imágenes a la vez en iPad y iPhone: Pocket, dron e iPhones/iPads que graban con su propia cámara. Tocar una = pantalla completa; tocar otra vez = volver a las 4.
- Partir del Multiview actual (hasta 4 Osmo). Nuevo: modo «Usar este iPhone como cámara» (graba en el móvil a calidad completa y envía una vista previa ligera).
- Desde el director: ver, grabar/parar todas, avisos. Red: todos en un mismo router; las imágenes de vista previa, en calidad reducida.

### Modo «Usar este iPhone como cámara»: que resulte familiar
- Disposición como la cámara del iPhone: botón rojo abajo, zoom encima, modos deslizando, tocar para enfocar, arrastrar para exposición, girar cámara, última toma. Diseño propio, sin copiar iconos ni nombre de Apple.
- Recordar el modo: ese iPhone abre directo en la cámara. Guardar en Fotos.
- Opciones según lo que ofrezca cada iPhone (consultar AVFoundation en el aparato): lentes, 4K, fps, HDR, ProRes, Log, estabilización.
- Siempre visible y discreto: «El director te está viendo» y aviso si graba a distancia.
- Si se corta el wifi, la grabación local NO se para.

## Más adelante: Android y PC (petición 24 dic)
- Que la misma idea funcione en Android y en PC. Primero iPhone/iPad.
- El protocolo entre aparatos (vídeo, control, «Tomo yo la cámara») debe ser neutro, sin depender de nada solo de Apple, para poder sumar Android y PC sin rehacerlo.
- Base: código Android del proyecto original y «Director» para PC.

## Comprobado con sus aparatos (24 dic)
- Director para PC + Pocket 4P real: imagen y mando EasySMX X15 por Bluetooth funcionan.
- Dron Mini 4 Pro + RC 2 → RTMP al PC por el wifi de casa: funciona, «apenas tiene retardo». 720P, Fluido, clave vacía. DJI Fly avisa de que necesita un micrófono externo en el mando.
- Repetir en iPad el mismo receptor RTMP (puerto 1935, ruta live/dron) y la misma pantalla partida (tocar = grande).

## Estado (24 dic, tarde)
- iOS 1.2: `ios/OpenPocketCine/Director/` (elegir papel, cámara del teléfono con foto/vídeo y todos los ajustes, enlace `_hrfcam._tcp`). Falta: que el iPad reciba teléfonos y dron (mesa de 4) y «Tomo yo la cámara».
- Android 1.2: `Apps/Android/app/src/main/kotlin/.../director/`, mismo enlace. Se fabrica con `android.yml` y se firma fuera.
- PC: Director con dron (RTMP), hasta 3 teléfonos (`client/phones.py`), seguimiento 02/A6 y todos los ajustes.
- Enlace v1: 4 bytes de longitud, 1 de tipo (1 hola, 2 estado con `options`, 3 vídeo H.264 Annex B, 0x10 orden, 0x11 te están viendo).
