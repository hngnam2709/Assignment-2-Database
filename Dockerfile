FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --chown=node:node web ./web
USER node
EXPOSE 3000
CMD ["node", "web/src/server.cjs"]
