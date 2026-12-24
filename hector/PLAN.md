# Plan de Héctor Pocket 4P Cine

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
