FROM node:24-slim
WORKDIR /app

# Install lightweight Tor daemon for BitChat Lab anonymous blind relay proxy
RUN apt-get update \
  && apt-get install -y --no-install-recommends tor ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /tmp/kombat-tor-data \
  && chmod 700 /tmp/kombat-tor-data

COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV PORT=3000
EXPOSE 3000
CMD ["npm", "start"]
