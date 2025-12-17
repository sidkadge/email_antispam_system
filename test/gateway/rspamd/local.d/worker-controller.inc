# Web UI bind address
bind_socket = "*:11334";

# Password for web UI (will be set after container starts)
# Generate with: docker exec gateway-rspamd rspamadm pw
password = "$2$HASH_WILL_BE_GENERATED";

# Enable password for read-only access
enable_password = "$2$4o4hz7ufbwqjn78d6g9t5n99qgrutqe3$mfhhh7tetsgdt7hxu7sf1ugb1yneh151wg6rrsa8q94qhrhixx4y";

# Secure IP (trusted networks)
secure_ip = "127.0.0.1";

# Enable history
enable_history = true;
