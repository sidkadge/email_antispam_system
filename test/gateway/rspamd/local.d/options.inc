# DNS configuration
dns {
  nameserver = ["8.8.8.8:53", "1.1.1.1:53"];
  timeout = 1s;
  retransmits = 5;
}

# Enable fuzzy storage
fuzzy_check {
  min_bytes = 1000;
}

# Fuzzy storage
fuzzy_check {
  min_bytes = 1000;
  min_height = 500;
  min_width = 500;
}

# Local networks (trusted)
local_addrs = "127.0.0.0/8, ::1, 93.127.167.172/32";
