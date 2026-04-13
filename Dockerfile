FROM node:20-bookworm-slim

# Install ffmpeg and clean up apt cache to keep image lean
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy server source and install production dependencies
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

COPY server/ ./

# Copy application config
COPY config/config.json /config/config.json

# Create non-root user and switch to it
RUN useradd --system --no-create-home appuser
USER appuser

EXPOSE 3000

ENV CONFIG_FILE=/config/config.json

CMD ["node", "index.js"]
