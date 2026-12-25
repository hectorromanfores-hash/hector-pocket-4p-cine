# Botón de DaVinci: SOLO HABLADO. No empezar hasta que Héctor diga «actualiza».
- Lo que pide (25 dic): todos los clips de todos los aparatos, con tablet o sin ella; un botón y todo en su sitio en la línea de tiempo.
- Propuesto: pista por aparato, por hora; Osmo e iPhone afinados por sonido; dron por hora (.SRT), en naranja, ajustar uno por vuelo y volver a pulsar. Línea nueva, sin tocar las suyas.
- Extra con tablet: nombres de toma, buenas/malas, marcas.
- Forma que pide: ventana con una caja por cámara donde arrastra los clips/carpetas (iPhone, Pocket, dron, varios, hasta 27), «+ Añadir cámara» y botón EMPAREJAR; resultado en DaVinci listo para multicámara (elegir aérea o terrestre).

# Distancia (hablado): director, Osmo y piloto a 50-100 m
- Propuesto: router de exterior con batería en medio; «Invitado» para iPhone lejanos. Dron y Osmo por internet exigiría un puente (sin hacer). Falta saber: campo o calle con gente.

# Por internet (hablado): móvil en Madrid, director en Barcelona
- Código de grupo, mapa con permiso, iPhone primero; Osmo/dron con un iPhone al lado haciendo de puente (sin prometer). TestFlight mejor que App Store (99 USD/año, la cuenta la crea y paga él).
- Orden propuesto: probar 1.4.3 -> botón DaVinci -> iPhone por internet + mapa -> Osmo/dron.

# ORDEN NUEVO (12:29): PRIMERO internet, luego DaVinci. Esperar «actualiza».
- Ejemplo suyo: piloto en Vinaroz, director en Benicarló, Osmo en Peñíscola; nadie en el mismo wifi.
- Diseño: un iPhone con la app en cada sitio hace de puente (el mando RC 2 le manda RTMP; la Osmo entra en su «Comparto mis datos»); grupo por enlace; mapa. Preguntado si siempre llevan iPhone.
- Confirmado por él (12:31): piloto, Osmo y tablet llevan cada uno un iPhone con punto de acceso personal, y también las cámaras futuras. Probar antes la Osmo en el punto de acceso con la 1.4.3.

# Versión siguiente (hablado 12:54): «Enviar al director»
- En casa, con wifi y el PC encendido, cada uno pulsa Enviar y los originales se descargan solos en el PC, por día y persona («la nube es el ordenador principal»). Reanudar si se corta. Osmo: pasar antes al iPhone. Dron: copiar antes de la tarjeta.
- Se salta la 1.4.3: espera a la 1.5.

# 1.6 (hablado 13:00): manejar la Osmo por internet
- Seguir a la persona tocada, centrar, zoom y pasitos; palanca libre lenta con parada sola si se corta.

# 13:08-13:09: DECISIONES
- NO hacer el manejo de la Osmo por internet (1.6 anulada).
- Quiere que puedan enviar al PC los vídeos ORIGINALES, «como si lo pasaran por cable».
- 1.5 fabricada pero SIN ENTREGAR: «No la lances, vamos hablando y ya te digo cuándo». No fabricar, copiar ni entregar hasta que lo diga. Falta mirar el resultado de la prueba (build 6b2e58fc2ec2fb6a1d44ce00).
- 13:09: aclara: la 1.5 SÍ se entrega. Lo que espera a su aviso es la versión SIGUIENTE (envío de originales al PC + DaVinci).
- 13:11 envío: no enseñar imágenes; preguntar «¿Qué quieres enviar?» y buscador (tarjeta microSD con lector, Fotos, vídeos de la app); marcar vídeos o carpeta entera (incluye .SRT); preguntar cámara y trabajo; enviar directo desde la tarjeta. Propuesto además: enviar desde un ordenador con un enlace (sin confirmar). Disco F:\HRF Vídeos propuesto (sin confirmar).
- 13:12 el PC recibe sin nadie delante: arranque con Windows, sin suspender mientras recibe, solo gente ya aceptada, resumen al volver, aviso de disco lleno antes de empezar. (La conexión hoy vive en la página del navegador: hay que sacarla de ahí.)
- 13:22 envíos grandes (500 GB): sin límite, reanudar, y antes de enviar decir tamaño y tiempo calculado; mejor desde ordenador.
- 13:22 «¿mi PC como mi nube?»: preguntado si solo vídeos del equipo o también sus archivos (Tailscale para lo suyo).
- 1.5 entregada 13:24. En la prueba, el relevo público gratuito (TURN de PeerJS) NO funcionó: solo conexión directa.

# Fallos que va diciendo de la 1.5 (no arreglar hasta su aviso)
1. 13:36 Osmo en iPhone operador: «Camera is not ready to pair again» (pairingDeferred 00 06, sigue ligada al iPad). Traducir, decir qué hacer y reintentar solo. El grupo por internet SÍ llegó al director.
2. 13:40 invitado sin app no conecta. Causa probable en el iPad: la WKWebView de WallGuest no está en ninguna ventana hasta que se acepta, y iOS la congela (NetPipe sí la añade). Arreglo: añadirla oculta a la ventana al crearla. Revisar también ICE (sin TURN).
3. Estado de arriba cortado en iPhone («Esperando a que el direct…»): acortar.

# 1.6 AUTORIZADA (13:59 «Si actualiza»)
- Inicio «¿Quién eres?»: director / llevo la Osmo / llevo el dron / soy cámara; se acuerda; cada uno ve lo suyo.
- Osmo: tres luces (punto de acceso, Osmo, director), solo el paso que falta, reconexión sola, nombre y clave una vez en casa.
- Arreglo del invitado en el iPad, avisos en español con reintento.
- NO incluye: envío de originales ni DaVinci (hablado, sin orden).
- 14:00: el director empieza en negro; cada cámara aparece solo cuando se conecta. Nada de «conectando con la Osmo». (iPad y PC)
- 14:01 (siguiente versión, salvo que lo pida ya): «Escuchar» el sonido de una cámara en el director, de una en una, en silencio por defecto.
- 14:03 FALLO: al salir del wifi, el iPhone cámara no se ve en el iPad. Sospechas: (a) PhoneLink insiste con el director local que ya no alcanza; (b) el WebSocket de PeerJS queda muerto al cambiar de red y no se rehace. Arreglar ambos (NWPathMonitor + rehacer el punto de encuentro). Si aun así no, hace falta relevo (TURN).
- 14:04 «No pone nada»: necesita relevo. Propuesto Worker + Durable Object en SU cuenta de Cloudflare (la de Benihort Pages), plan gratis. PEDIDO PERMISO, sin respuesta aún.
- 14:09 PERMISO DADO: crear el puente en su Cloudflare y usarlo en la 1.6. Envíos grandes (300 GB): solo directo; avisar antes de empezar si no hay camino directo.
- 14:20 PUENTE CREADO: wss://hrf-puente.hectorromanfores.workers.dev/<sala> (Worker + DO «Room», código en hector/puente). Probado desde su PC: 34 ms ida y vuelta.
- 14:18 ENVIAR AL PC (versión siguiente, solo hablado, NO crear nada aún): destino F:\nube (la carpeta la crea él), dentro una carpeta por lo que lleva + persona («Dron de Dani», «iPhone de Ana»). Propuesto: subcarpeta por día; solo escribe en nube, nunca borra ni pisa; directo, sin Cloudflare. Preguntado: ¿por día o todo junto?
