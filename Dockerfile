# India Short Editor Guru — production image (Node API + FFmpeg worker + built SPA)
#
# Two stages so the shipping image has no Vite/TypeScript build tooling.
# Node 24 is pinned because `node:sqlite` is a release-candidate module there
# (unflagged since 22.13, but tested here on 24).

# ------------------------------- build (SPA) --------------------------------
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ------------------------------ runtime (app) -------------------------------
FROM node:24-bookworm-slim AS runtime

# FFmpeg from Debian ships libass + HarfBuzz (HarfBuzz is a libass dependency),
# which is what shapes Telugu/Devanagari subtitles correctly. gosu lets the
# entrypoint hand a fresh volume to the non-root `node` user.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates fonts-dejavu-core gosu \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production \
    API_PORT=8787 \
    SQLITE_PATH=/data/app.sqlite \
    STORAGE_DIR=/data/storage \
    FFMPEG_PATH=ffmpeg

# Runtime deps only: express, nodemailer, tsx (the server runs TypeScript directly), react-free server code.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY server ./server
COPY tsconfig.json tsconfig.server.json ./
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
  && mkdir -p /data/storage \
  && chown -R node:node /app

# /data holds the SQLite database, uploads and rendered videos: mount a volume here
# (Fly "iseg_data", Render disk "iseg-data", or `-v iseg-data:/data`).
VOLUME ["/data"]
EXPOSE 8787
STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||process.env.API_PORT||8787)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node_modules/.bin/tsx", "server/index.ts"]
