# 西语陪练 — Node 24, no dependencies
FROM node:24-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
COPY data ./data
# GROQ_API_KEY must be set as an environment variable by the host (never baked into the image)
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.js"]
