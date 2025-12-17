const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 9000;
const LOGS_DIR = process.env.LOGS_DIR || '/logs/rspamd';
const HISTORY_DIR = path.join(LOGS_DIR, 'history');
const DEBUG_LOG = path.join(LOGS_DIR, 'debug.log');
const MAX_AGE_DAYS = parseInt(process.env.MAX_AGE_DAYS || '30', 10);

// Body parser middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.text({ limit: '10mb', type: 'text/plain' }));

function log(msg) {
  const ts = new Date().toISOString();
  const line = `${ts} ${msg}\n`;
  console.log(line.trim());
  try {
    fs.appendFileSync(DEBUG_LOG, line);
  } catch (e) {
    console.error('Failed to write debug log:', e.message);
  }
}

// Initialize directories
try {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
  if (!fs.existsSync(HISTORY_DIR)) {
    fs.mkdirSync(HISTORY_DIR, { recursive: true });
  }
  log('Directories initialized');
} catch (e) {
  log('ERROR initializing directories: ' + e.message);
  process.exit(1);
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.post('/export_history', (req, res) => {
  try {
    log('Received POST request to /export_history');
    log('Content-Type: ' + (req.headers['content-type'] || 'not set'));
    log('Content-Length: ' + (req.headers['content-length'] || 'not set'));
    log('Body type: ' + typeof req.body);
    
    let parsedData = null;
    
    // Parse body based on content type
    if (typeof req.body === 'string') {
      try {
        log('Parsing body as JSON string, length: ' + req.body.length);
        parsedData = JSON.parse(req.body);
        log('Successfully parsed JSON from text/plain body');
      } catch (parseError) {
        log('ERROR: Failed to parse body as JSON: ' + parseError.message);
        return res.status(400).json({ 
          error: 'Invalid JSON in request body',
          parseError: parseError.message 
        });
      }
    } else if (typeof req.body === 'object' && req.body !== null) {
      parsedData = req.body;
      log('Body already parsed as object');
    } else {
      log('ERROR: No parseable body received');
      return res.status(400).json({ 
        error: 'No data received',
        contentType: req.headers['content-type'],
        bodyType: typeof req.body 
      });
    }
    
    log('Data parsed successfully, keys: ' + Object.keys(parsedData).join(', '));
    
    // Generate filename based on date (ONE FILE PER DAY)
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD
    const filename = `rspamd_${dateStr}.json`;
    const filepath = path.join(HISTORY_DIR, filename);
    
    // Read existing data for today or start fresh array
    let dailyData = [];
    if (fs.existsSync(filepath)) {
      try {
        const existing = fs.readFileSync(filepath, 'utf8');
        dailyData = JSON.parse(existing);
        if (!Array.isArray(dailyData)) {
          log('WARN: Existing file is not an array, starting fresh');
          dailyData = [];
        }
        log('Loaded existing file with ' + dailyData.length + ' entries');
      } catch (e) {
        log('WARN: Could not parse existing file, starting fresh: ' + e.message);
        dailyData = [];
      }
    } else {
      log('Creating new daily file');
    }
    
    // Add timestamp to the entry
    parsedData._timestamp = now.toISOString();
    
    // APPEND new data to array
    dailyData.push(parsedData);
    
    // Write prettified JSON (null, 2 makes it pretty)
    fs.writeFileSync(filepath, JSON.stringify(dailyData, null, 2));
    log('Saved entry #' + dailyData.length + ' to ' + filename + ', total size: ' + fs.statSync(filepath).size + ' bytes');
    
    // Cleanup old files
    cleanupOldFiles();
    
    res.json({ 
      success: true, 
      filename,
      entryNumber: dailyData.length,
      date: dateStr,
      timestamp: now.toISOString()
    });
    
  } catch (e) {
    log('ERROR processing request: ' + e.message);
    log('Stack: ' + e.stack);
    res.status(500).json({ 
      error: 'Failed to process data',
      message: e.message 
    });
  }
});

function cleanupOldFiles() {
  try {
    const now = Date.now();
    const maxAge = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
    const files = fs.readdirSync(HISTORY_DIR);
    let deleted = 0;
    
    for (const file of files) {
      const filepath = path.join(HISTORY_DIR, file);
      const stat = fs.statSync(filepath);
      const age = now - stat.mtimeMs;
      
      if (age > maxAge) {
        fs.unlinkSync(filepath);
        deleted++;
        log('Deleted old file: ' + file + ' (age: ' + Math.round(age / 86400000) + ' days)');
      }
    }
    
    if (deleted > 0) {
      log('Cleanup complete: deleted ' + deleted + ' old files');
    }
  } catch (e) {
    log('ERROR during cleanup: ' + e.message);
  }
}

app.get('/logs/debug', (req, res) => {
  try {
    if (fs.existsSync(DEBUG_LOG)) {
      res.type('text/plain').send(fs.readFileSync(DEBUG_LOG, 'utf8'));
    } else {
      res.status(404).send('No debug log');
    }
  } catch (e) {
    res.status(500).send('Error reading debug log: ' + e.message);
  }
});

app.get('/logs/stats', (req, res) => {
  try {
    if (!fs.existsSync(HISTORY_DIR)) {
      return res.json({ message: 'No history directory', logsDir: LOGS_DIR });
    }
    
    const files = fs.readdirSync(HISTORY_DIR);
    let totalSize = 0;
    let totalEntries = 0;
    
    for (const file of files) {
      const filepath = path.join(HISTORY_DIR, file);
      const stat = fs.statSync(filepath);
      totalSize += stat.size;
      
      try {
        const content = fs.readFileSync(filepath, 'utf8');
        const data = JSON.parse(content);
        if (Array.isArray(data)) {
          totalEntries += data.length;
        }
      } catch (e) {
        log('Error reading file ' + file + ': ' + e.message);
      }
    }
    
    res.json({
      files: files.length,
      totalSizeBytes: totalSize,
      totalEntries,
      logsDir: LOGS_DIR,
      historyDir: HISTORY_DIR
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/logs/list', (req, res) => {
  try {
    if (!fs.existsSync(HISTORY_DIR)) {
      return res.json({ files: [], message: 'No history directory' });
    }
    
    const files = fs.readdirSync(HISTORY_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        const filepath = path.join(HISTORY_DIR, f);
        const stat = fs.statSync(filepath);
        let entryCount = 0;
        
        try {
          const content = fs.readFileSync(filepath, 'utf8');
          const data = JSON.parse(content);
          if (Array.isArray(data)) {
            entryCount = data.length;
          }
        } catch (e) {
          // ignore
        }
        
        return {
          name: f,
          size: stat.size,
          entries: entryCount,
          modified: stat.mtime.toISOString()
        };
      })
      .sort((a, b) => new Date(b.modified) - new Date(a.modified));
    
    res.json({ files, count: files.length });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.use((err, req, res, next) => {
  log('Express error middleware: ' + err.message);
  log('Stack: ' + err.stack);
  res.status(500).json({ error: 'Server error', message: err.message });
});

app.listen(PORT, '0.0.0.0', () => {
  log('Server listening on 0.0.0.0:' + PORT);
  log('Logs directory: ' + LOGS_DIR);
  log('History directory: ' + HISTORY_DIR);
  log('Max age for files: ' + MAX_AGE_DAYS + ' days');
});
