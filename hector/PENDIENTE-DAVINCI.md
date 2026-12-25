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
- 14:21 carpetas de F:\nube: «Persona Aparato» (Mar Osmo, Dani Osmo, Héctor Dron, Ana iPhone). Detectar el aparato por los datos del vídeo (comprobar con vídeos suyos reales) y separar solo; el nombre se pone una vez. Si no se sabe, preguntar a quien envía. Propuesto usar siempre «Osmo». Sin crear nada aún.
- 14:22 pide que el envío sea OTRA app, aparte de HRF Director («link directo entre los teléfonos y mi ordenador»). Propuesto «HRF Nube»: página con enlace + icono en el móvil (iPhone/Android/ordenador) y programa receptor en el PC. Riesgo a comprobar: que Safari entregue el original de Fotos sin convertir y con archivos grandes. Preguntado si le parece bien con enlace; si dice sí, empezar al acabar la 1.6.
- 14:23 HRF NUBE AUTORIZADA con enlace («Sí, me parece bien. Cuando termines, ponte a hacer la aplicación esta para la nube»). Empezar al entregar la 1.6.
- 14:24-14:25 HRF Nube: se manda por link como la de Benihort/Guzmán (icono en el móvil). Mar (dictado «Marc») con acceso: explorador de carpetas de F:\nube, elige ANTES dónde guardar, crea carpetas, fotos y vídeos, ver y bajar. Dicho: dos tipos (equipo / con acceso), solo dentro de nube, sin borrar.
- 14:25 HRF Nube: usuario y contraseña por persona (los crea él en el PC; nunca por chat), aparato nuevo = él acepta, bloqueo a los 5 fallos con aviso, botón «Echar», sesión guardada en el móvil.
- 14:28 HRF Nube: desde SU móvil «Añadir persona» -> QR de un solo uso (10 min); el otro lo enfoca, pone nombre y elige contraseña, se crea su carpeta. QR en persona = entra directo; link por WhatsApp = él acepta. Elegir equipo / con acceso al crear.
- Técnica: Node + node-datachannel (npm) en el PC; página en GitHub Pages nube/; señalización y relevo por hrf-puente, cifrado extremo a extremo (clave del PC en el enlace); trozos de 1 MB con sha-256 y acuse; <input type=file multiple> SIN accept (WebKit no convierte si no se restringen los tipos).
- 14:29 HRF Nube: cada persona crea subcarpetas (y dentro de otras) en la suya y les cambia el nombre. Estructura: nube\Mar\Osmo\Ensayo, nube\Mar\iPhone; sin elegir, se separa sola por aparato.
- 14:33 HRF Nube antes de las 15:30. 14:36: carpeta «Compartida» para todos (subcarpetas con fecha/nombre: Cabalgata Papá Noel, Fin de año).
- 14:49 HRF NUBE 1.0 ENTREGADA en C:\Users\hecto\Desktop\HRF Nube (programa Node empaquetado con esbuild; datos en %APPDATA%\HRF Nube). Página publicada en rama invitado-web, carpeta nube/. Pruebas: hector/nube/test/t.py (directo y --puente), todas OK en Linux. Sin probar aún en su Windows ni en su iPhone. Detección de aparato sin comprobar con vídeos suyos.
- 14:53 HRF DIRECTOR 1.6 ENTREGADA (iPad/iPhone y PC). Puente comprobado en iPad simulado. La prueba de que el papel elegido se recuerda no llegó a pasar (fallo del propio test, ya corregido): confirmar en su aparato.
- 14:55-14:56 HRF Nube 1.1 (AUTORIZADA): el dueño controla todo desde su móvil: borrar con papelera, mover, renombrar. Buscador hablado con chatbot (fechas, contenido, preguntas; caras con permiso en 1.2): PROPUESTO, sin respuesta aún.
- HRF Nube 1.1 entregada (dueño: Elegir -> Mover/Borrar/Nombre; Papelera en Personas; un arranque nuevo releva al viejo).
- 15:17 HRF Nube 1.2 AUTORIZADA («Empieza 1.2»): buscador hablado (micro + respuesta por voz con botón de callar), papeles (texto de PDF/Word/fotos), fechas, lo que se ve en las fotos y vídeos, preguntas para afinar; botones Todo/Fotos/Vídeos/Documentos en cada carpeta y en la principal (de todo lo suyo), miniaturas y separado por días. En el disco no se mueve nada. Todo local en su PC (RTX 5070 Ti), DaVinci con prioridad, modelos fuera del disco F. Cada uno busca solo en lo que puede ver. Caras: 1.3, solo con permiso.
- 15:18-15:20 (en la 1.2): copia ligera de cada vídeo; al tocarlo: Ver rápido / Ver original (con tamaño) / Guardar original; empezar a reproducir mientras carga.
- 15:48 HRF Nube 1.2 COPIADA a su PC. Falta que abra «Abrir HRF Nube» (la 1.1 cede el sitio). Baja ~7 GB a %LOCALAPPDATA%\HRF Nube\asistente. Diagnóstico sin datos personales en Desktop\HRF Nube\programa\estado.txt (leerlo con device_stage_files). La 1.2 se actualiza sola al cambiar panel.mjs. Cabeza (Qwen3-VL-8B) solo probada con una simulada. Pendiente: miniatura de PDF; caras (1.3).
- 15:52 fallo «Salir» olvidaba el aparato y pedía permiso: arreglado en 1.2.1 (enviada a su PC, se releva sola). La app del móvil se renueva sola si el PC dice otra versión (cambiar MINE en app.js y VERSION en nube.mjs a la vez). En su PC: asistente listo, responde 1,1 s, aprende 5,5 s por archivo, nvenc OK.
- 16:07 no se oía la respuesta en el iPhone: en 1.2.2 la voz la hace el PC con Piper (Elena, Carlos, David) y el móvil la reproduce. Enviada 16:15. Él está fuera de casa; no puede tocar el PC.
- 16:18 «enséñame un vídeo, no me acuerdo de la fecha» y «todas las fotos o vídeos» decían que no había nada: en 1.2.3 sin pistas lo enseña todo y nunca queda vacío. Enviada.
- 16:27 HRF Nube 1.2.4: afinado el texto con el que entiende las frases.
- 16:32 HRF Nube 1.3 AUTORIZADA («La 2 y de la 3 ver la primera página»): buscar por sitio (GPS), por lo que se dice en los vídeos, por personas (cada una se apunta ELLA MISMA con su cámara, mayores de edad, se borra cuando quiera; no guardar datos de caras de nadie más), primera página de documentos. Propuesto y NO elegido: límite de espacio, avisos, copia de seguridad, enlace que caduca, subir carpeta.
- 17:10 1.4 AUTORIZADA: organizar al soltar muchas cosas: grupos por días seguidos/sitio/documentos, propone carpeta existente (también de otros en Compartida, con quién la subió) o nueva, tic por grupo, «Organízalo»/«Todo junto».
- 17:11 1.4 también: carpeta de un día especial (solo dueño la crea hablando; nombre+día+sitio): lo subido a Compartida de ese día entra solo, en Fotos/Vídeos/Archivos; ofrece mover lo ya existente; a quien suba varios días le propone; privadas nunca pasan sin su sí; WhatsApp y documentos se preguntan.
- 21:50 HRF Nube 1.4.1 AUTORIZADA: subida por varios canales, probar velocidad y elegir camino, fotos primero, avisar si tarda mucho, sesión que aguanta un reinicio del PC, causa del reinicio 21:34, fotos con copia ligera, avisos push al dueño, JSON cortado al leer documentos, y preguntar por documentos y fotos sin fecha en los días especiales (prometido en la 1.4 y no hecho). Después: copia de seguridad (falta disco), más de 12 conectados.
