# syntax=docker/dockerfile:1.7
FROM golang:1.24-bookworm AS computer-use
WORKDIR /src
ADD --checksum=sha256:f860e979ea749f2d75a806216cc52068811d1257763e09e6830225cf2b5d930f https://codeload.github.com/ifuryst/open-computer-use/tar.gz/e6eafda7804b25026f52e0a3d4e15302878e986b /tmp/ocu.tar.gz
RUN tar -xzf /tmp/ocu.tar.gz --strip-components=1
COPY runtime/ocu-stdio.go apps/OpenComputerUseLinux/claude_local_stdio.go
WORKDIR /src/apps/OpenComputerUseLinux
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=1.1.6" -o /open-computer-use .

FROM node:22-bookworm-slim AS genoffice
ARG TARGETARCH
WORKDIR /src
ADD --checksum=sha256:aeb43c2ca9592e2b07a6b9245073ddb538ae695fe9e8c8f7c2b1f0b5f5344bb2 https://codeload.github.com/genspark-ai/genoffice/tar.gz/c57dc1a2a20a2af38cdaeedb536d86960d7eb382 /tmp/genoffice-source.tar.gz
ADD --checksum=sha256:9781c5f38a40464ed6a83c1b5a895e4701df65940162513e4fb55c8eccb199a8 https://github.com/genspark-ai/genoffice/releases/download/v0.13.886/genoffice_0.13.886_amd64.deb /tmp/genoffice.deb
RUN tar -xzf /tmp/genoffice-source.tar.gz --strip-components=1
COPY runtime/genoffice-worker-api.ts packages/cli/src/worker-api.ts
COPY runtime/genoffice-pdf-api.ts packages/cli/src/worker-pdf-api.ts
COPY runtime/build-genoffice.mjs ./build-worker.mjs
RUN set -eu; mkdir -p /out; \
    if [ "${TARGETARCH:-$(dpkg --print-architecture)}" = amd64 ]; then \
      npm ci --ignore-scripts --no-audit --no-fund; \
      node build-worker.mjs; \
      dpkg-deb --extract /tmp/genoffice.deb /release; \
      cp -a /release/opt/GenOffice/. /out/; \
      rm -f /out/resources/cli/genoffice /out/resources/cli/genoffice.cmd /out/resources/cli/genoffice.cjs; \
      cp packages/cli/dist/worker-api.cjs /out/resources/cli/; \
      cp LICENSE NOTICE /out/; \
    fi

FROM node:22-bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive PLAYWRIGHT_BROWSERS_PATH=/ms-playwright PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pip python3-dev python3-tk build-essential bash xvfb openbox scrot xclip xauth xdotool wmctrl libreoffice poppler-utils tesseract-ocr tesseract-ocr-eng fonts-dejavu ca-certificates python3-gi dbus-x11 at-spi2-core gir1.2-atspi-2.0 gir1.2-gtk-3.0 libnotify4 libxss1 libxtst6 xdg-utils libsecret-1-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/worker
COPY runtime/worker/package*.json ./
RUN npm install --omit=dev && npx playwright install --with-deps chromium
RUN python3 -m pip install --break-system-packages python-docx==1.2.0 openpyxl==3.1.5 python-pptx==1.0.2 reportlab==4.4.4 pypdf==6.1.1 pdfplumber==0.11.7 pandas==2.3.3 matplotlib==3.10.7 Pillow==11.3.0 pypdfium2==4.30.0 pyautogui==0.9.54
COPY --from=computer-use /open-computer-use /usr/local/bin/open-computer-use
COPY --from=computer-use /src/LICENSE /usr/share/doc/open-computer-use/LICENSE
COPY --from=genoffice /out/ /opt/GenOffice/
COPY --chmod=755 runtime/genoffice-render.sh /usr/local/bin/genoffice-render
COPY runtime/worker/ ./
RUN mkdir -p /workspace && chown node:node /workspace /opt/worker && chmod -R a+rX /ms-playwright
USER node
ENV HOME=/home/node
WORKDIR /workspace
EXPOSE 8787
CMD ["node","/opt/worker/index.mjs"]
