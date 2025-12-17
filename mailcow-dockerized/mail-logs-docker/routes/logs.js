console.log("USING ROUTES FILE:", __filename);

const bcrypt = require("bcrypt");
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("child_process");
const router = require("express").Router();

// ====== Configuration ======
const RSPAMD_HISTORY_FOLDER = "/opt/mailcow-dockerized/logs/rspamd/history";

const CONTAINER_NAMES = {
  rspamd: "rspamd-mailcow",
  postfix: "postfix-mailcow",
  clamd: "clamd-mailcow",
};

// Container ID cache
let containerCache = {};
let cacheTime = 0;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

// ===============================================================
// Helper: Get Docker Container ID by name
// ===============================================================
function getContainerID(containerName) {
  try {
    const id = execSync(
      `docker ps --filter "name=${containerName}" --format "{{.ID}}"`,
      { encoding: "utf8" },
    ).trim();

    return id || null;
  } catch (error) {
    console.error(`Docker ID error (${containerName})`, error.message);
    return null;
  }
}

// ===============================================================
// Helper: Cache container IDs
// ===============================================================
function getCachedContainerIDs() {
  const now = Date.now();

  if (Object.keys(containerCache).length && now - cacheTime < CACHE_DURATION) {
    return containerCache;
  }

  containerCache = {};
  for (const [key, name] of Object.entries(CONTAINER_NAMES)) {
    const id = getContainerID(name);
    if (id) containerCache[key] = id;
  }

  cacheTime = now;
  return containerCache;
}

// ===============================================================
// Helper: Docker log folder
// ===============================================================
function findContainerFolder(containerID) {
  const base = "/var/lib/docker/containers";
  if (!containerID || !fs.existsSync(base)) return null;

  return fs.readdirSync(base).find((f) => f.startsWith(containerID))
    ? path.join(
        base,
        fs.readdirSync(base).find((f) => f.startsWith(containerID)),
      )
    : null;
}

// ===============================================================
// Helper: Read Docker Logs
// ===============================================================
function readDockerLogs(containerName, limit = 200) {
  const ids = getCachedContainerIDs();
  const containerID = ids[containerName];
  if (!containerID) return { status: false, message: "Container not running" };

  const folder = findContainerFolder(containerID);
  if (!folder) return { status: false, message: "Log folder not found" };

  const logFile = fs.readdirSync(folder).find((f) => f.endsWith("-json.log"));
  if (!logFile) return { status: false, message: "No log file" };

  const content = fs.readFileSync(path.join(folder, logFile), "utf8");
  const lines = content
    .trim()
    .split("\n")
    .slice(-limit)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return { log: l };
      }
    });

  return {
    status: true,
    container: containerName,
    count: lines.length,
    lines,
  };
}

// ===============================================================
// Helper: Extract Date
// ===============================================================
function extractDateFromFilename(filename) {
  const match = filename.match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : "unknown";
}

// ===============================================================
// API: Containers Status
// ===============================================================
router.get("/containers-status", (req, res) => {
  const ids = getCachedContainerIDs();
  const result = {};

  for (const [k, v] of Object.entries(CONTAINER_NAMES)) {
    result[k] = {
      name: v,
      running: !!ids[k],
      containerID: ids[k] || null,
    };
  }

  res.json({ status: true, containers: result });
});

// ===============================================================
// API: History Dates
// ===============================================================
router.get("/rspamd-history-dates", (req, res) => {
  if (!fs.existsSync(RSPAMD_HISTORY_FOLDER)) {
    return res.json({ status: false, message: "History folder missing" });
  }

  const files = fs
    .readdirSync(RSPAMD_HISTORY_FOLDER)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .reverse();

  const dates = {};
  files.forEach((f) => {
    const d = extractDateFromFilename(f);
    if (!dates[d]) dates[d] = [];
    dates[d].push(f);
  });

  res.json({ status: true, count: files.length, dates, files });
});

// ===============================================================
// API: History Data
// ===============================================================
router.get("/rspamd-history", (req, res) => {
  const { date, file } = req.query;

  if (!fs.existsSync(RSPAMD_HISTORY_FOLDER)) {
    return res.json({ status: false, message: "History folder missing" });
  }

  let files = fs
    .readdirSync(RSPAMD_HISTORY_FOLDER)
    .filter((f) => f.endsWith(".json"));

  if (file) files = files.filter((f) => f === file);
  else if (date) files = files.filter((f) => f.includes(date));

  const rows = [];

  files.forEach((f) => {
    try {
      const data = JSON.parse(
        fs.readFileSync(path.join(RSPAMD_HISTORY_FOLDER, f), "utf8"),
      );

      (Array.isArray(data) ? data : [data]).forEach((e) => {
        rows.push({
          from: e.header_from?.[0] || "N/A",
          to: Array.isArray(e.rcpt) ? e.rcpt.join(", ") : "N/A",
          subject: e.header_subject?.[0] || "(no subject)",
          ip: e.ip || "N/A",
          action: e.action || "N/A",
          score: e.score ?? 0,
          timestamp: e._timestamp || null,
          _fullData: e,
          filename: f,
        });
      });
    } catch (err) {
      console.error("Parse error:", err.message);
    }
  });

  res.json({ status: true, count: rows.length, rows });
});

// ===============================================================
// ✅ API: DOWNLOAD HISTORY FILE
// ===============================================================
router.get("/rspamd-history-download", (req, res) => {
  const file = req.query.file;

  if (!file || file.includes("..") || file.includes("/")) {
    return res.status(400).json({ status: false, message: "Invalid filename" });
  }

  const filePath = path.join(RSPAMD_HISTORY_FOLDER, file);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ status: false, message: "File not found" });
  }

  res.download(filePath, file);
});

// ===============================================================
// Docker Logs APIs
// ===============================================================
router.get("/rspamd-logs", (req, res) =>
  res.json(readDockerLogs("rspamd", +req.query.limit || 200)),
);
router.get("/postfix-logs", (req, res) =>
  res.json(readDockerLogs("postfix", +req.query.limit || 200)),
);
router.get("/clamd-logs", (req, res) =>
  res.json(readDockerLogs("clamd", +req.query.limit || 200)),
);

// ===============================================================
// Simple Login
// ===============================================================
router.post("/simplelogin", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ success: false });

  const users = JSON.parse(process.env.SIMPLE_USERS || "[]");
  const user = users.find((u) => u.username === username);
  if (!user) return res.status(401).json({ success: false });

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(401).json({ success: false });

  res.json({ success: true, user: username });
});

module.exports = router;
