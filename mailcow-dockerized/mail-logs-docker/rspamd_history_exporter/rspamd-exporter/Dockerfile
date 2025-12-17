FROM node:20-alpine

WORKDIR /app

# Initialize npm and install express
RUN npm init -y && npm install express

# Copy server file
COPY server.js .

# Create log directories with proper permissions
RUN mkdir -p /logs/rspamd/history && \
    chmod -R 777 /logs/rspamd

# Expose the port
EXPOSE 9000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:9000/health || exit 1

# Start the server
CMD ["node", "server.js"]
