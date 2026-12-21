FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends g++ python3 ca-certificates \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
USER node
