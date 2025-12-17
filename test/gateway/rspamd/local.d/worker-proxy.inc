# Milter protocol listening address
bind_socket = "*:11332";

# Milter timeout
timeout = 120s;

# Upstream (rspamd normal worker)
upstream "local" {
  default = yes;
  hosts = "localhost:11333";
}

# Self-scan mode
self_scan = yes;
