# Zanvas çevrimiçi (çok hesaplı) sunucu
# Hesap verileri /data klasöründedir: barındırma servisinde buraya KALICI DİSK bağlanmalı.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production HOSTED_DIR=/data TRUST_PROXY=1 PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY public ./public
# server/app.js scripts/updater.js dosyasını kullanır; bu klasör olmadan sunucu açılmaz
COPY scripts ./scripts
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "server/hosted.js"]
