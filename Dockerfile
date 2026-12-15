FROM node:24-alpine

ENV NODE_ENV=production PORT=3000
WORKDIR /app

# Production dependencies only (sharp is only used by the card import script).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY data ./data
COPY public ./public
COPY src ./src

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz > /dev/null || exit 1
CMD ["node", "src/index.js"]
