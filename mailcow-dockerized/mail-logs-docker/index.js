require("dotenv").config();
const express = require("express");
const app = express();

app.use(express.json());
app.use(express.static("public"));

app.use("/api", require("./routes/logs"));

const PORT = process.env.PORT || 3000;

app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log("🚀 Server running on port", PORT);
  console.log("📊 Open http://localhost:" + PORT + "/logs.html");
  console.log("🔍 API endpoints:");
  console.log("  - /api/containers-status");
  console.log("  - /api/rspamd-history-dates");
  console.log("  - /api/rspamd-history?date=2025-12-11");
  console.log("  - /api/rspamd-logs?limit=200");
  console.log("  - /api/postfix-logs?limit=200");
  console.log("  - /api/clamd-logs?limit=200");
  console.log("  - /api/simplelogin");
});
