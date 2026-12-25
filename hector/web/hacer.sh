#!/bin/sh
# Joins PeerJS and the link into the one page that the app carries.
cd "$(dirname "$0")" && { printf '<!doctype html><html><head><meta charset="utf-8"></head><body><script>'; cat ../../docs/invitado/peerjs.min.js; printf '</script><script>'; cat enlace.js app.js; printf '</script></body></html>\n'; } > ../../ios/OpenPocketCine/enlace.html
