FROM public.ecr.aws/docker/library/node:20-alpine

WORKDIR /app

ARG NEXT_PUBLIC_API_URL=/api
ARG NEXT_PUBLIC_BASE_URL=/
ARG BACKEND_INTERNAL_URL=http://backend:5000

ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_BASE_URL=$NEXT_PUBLIC_BASE_URL \
    BACKEND_INTERNAL_URL=$BACKEND_INTERNAL_URL \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

# Install dependencies based on the preferred package manager
COPY package.json package-lock.json* ./
RUN npm ci

# Copy application source. Values for public endpoints come from build args above.
COPY . .

# Build the Next.js app
RUN npm run build

# Expose both local Docker Compose port (3000) and Cloud Run default port (8080)
EXPOSE 3000 8080

# Honor Cloud Run's injected $PORT (defaults to 3000 for local Docker Compose)
CMD ["sh", "-c", "exec npm start -- --hostname 0.0.0.0 --port ${PORT:-3000}"]
