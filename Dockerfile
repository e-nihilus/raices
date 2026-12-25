FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl libgomp1 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/mobile/package.json apps/mobile/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --omit=dev --workspace @raices/server
COPY apps/server apps/server
ENV VOICE_MODEL_DIR=/opt/voice
RUN sh apps/server/voice-models.sh
COPY packages/shared packages/shared
RUN mkdir -p /app/apps/server/.data && chown -R node:node /app/apps/server/.data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001
USER node
EXPOSE 3001
CMD ["npm", "run", "start", "--workspace", "@raices/server"]
