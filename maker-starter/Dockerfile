FROM node:22.21.1-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY common.mjs maker.mjs server.mjs quote-protocol.mjs market.json ./
RUN install -d -o node -g node -m 0700 /data
ENV MERAK_DATA=/data
USER node
EXPOSE 8787
CMD ["node", "server.mjs"]
