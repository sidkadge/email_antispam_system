FROM debian:bookworm-slim

# Install Postfix and dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    postfix \
    postfix-pcre \
    postfix-sqlite \
    postfix-ldap \
    postfix-cdb \
    postfix-mysql \
    postfix-pgsql \
    mailutils \
    iproute2 \
    ca-certificates \
    openssl \
    && rm -rf /var/lib/apt/lists/*

# Create necessary directories
RUN mkdir -p /var/spool/postfix /var/lib/postfix

# Generate self-signed TLS certificates
RUN openssl req -x509 -newkey rsa:2048 -days 365 -nodes \
    -subj "/CN=gateway.errorburner.com" \
    -keyout /etc/ssl/private/ssl-cert-snakeoil.key \
    -out /etc/ssl/certs/ssl-cert-snakeoil.pem

# Set proper permissions on private key
RUN chmod 600 /etc/ssl/private/ssl-cert-snakeoil.key \
    && chown root:root /etc/ssl/private/ssl-cert-snakeoil.key

# Copy configuration files
COPY main.cf /etc/postfix/main.cf
COPY transport /etc/postfix/transport

# Generate transport map and aliases
RUN postmap /etc/postfix/transport && \
    newaliases

# Validate Postfix configuration
RUN postconf -n > /dev/null 2>&1 || (echo "Postfix config validation failed!" && exit 1)

# Set ownership for Postfix directories
RUN chown -R postfix:postfix /var/spool/postfix /var/lib/postfix

# Expose SMTP ports
EXPOSE 25 587

# Start Postfix in foreground
CMD ["postfix", "start-fg"]

