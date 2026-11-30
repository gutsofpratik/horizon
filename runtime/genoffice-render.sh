#!/bin/sh
exec xvfb-run -a /opt/GenOffice/genoffice "$@" \
 --no-sandbox --disable-dev-shm-usage --disable-quic \
 --proxy-server=http://127.0.0.1:1 '--proxy-bypass-list=<-loopback>' \
 --force-webrtc-ip-handling-policy=disable_non_proxied_udp
