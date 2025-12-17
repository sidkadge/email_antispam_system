<?php
/**
 * Rspamd History Export - All Messages
 * WITH DETAILED CONSOLE LOGGING for debugging
 * Writes to /web (which is definitely writable)
 */

// Open log file for writing - use /web which is definitely writable
$debugLog = '/web/export_debug.log';
$logHandle = @fopen($debugLog, 'a');

function logDebug($message) {
    global $logHandle;
    $timestamp = date('Y-m-d H:i:s');
    $output = "[$timestamp] $message\n";
    if ($logHandle) {
        fwrite($logHandle, $output);
        fflush($logHandle);
    }
}

logDebug("=== EXPORT_HISTORY.PHP CALLED ===");

// Get input
$input = file_get_contents('php://input');
logDebug("Input length: " . strlen($input) . " bytes");

if (empty($input)) {
    logDebug("ERROR: Empty input received");
    fclose($logHandle);
    exit(0);
}

$data = json_decode($input, true);
if (!$data) {
    logDebug("ERROR: Failed to decode JSON. Raw input: " . substr($input, 0, 200));
    fclose($logHandle);
    exit(0);
}

logDebug("Successfully decoded JSON. Data keys: " . implode(", ", array_keys($data)));

// Try different potential mount paths
$potentialDirs = [
    '/var/lib/rspamd/history',
    '/var/lib/rspamd',
    '/logs/rspamd/history',
    '/logs/rspamd',
    '/opt/rspamd/history',
    '/data/rspamd/history'
];

logDebug("Testing potential mount directories:");
$historyDir = null;

foreach ($potentialDirs as $dir) {
    $exists = is_dir($dir);
    $writable = is_writable($dir);
    logDebug("  $dir - Exists: " . ($exists ? 'YES' : 'NO') . ", Writable: " . ($writable ? 'YES' : 'NO'));
    
    if ($writable && $exists) {
        $historyDir = $dir;
        logDebug("  ^^^ SELECTED THIS ONE ^^^");
        break;
    }
}

if (!$historyDir) {
    logDebug("ERROR: No writable directory found!");
    logDebug("Attempting to check /var/lib/rspamd parent:");
    
    if (is_dir('/var/lib')) {
        logDebug("  /var/lib exists and is writable: " . (is_writable('/var/lib') ? 'YES' : 'NO'));
    }
    if (is_dir('/var')) {
        logDebug("  /var exists and is writable: " . (is_writable('/var') ? 'YES' : 'NO'));
    }
    if (is_dir('/logs')) {
        logDebug("  /logs exists and is writable: " . (is_writable('/logs') ? 'YES' : 'NO'));
    }
    
    logDebug("Trying to create /var/lib/rspamd/history anyway...");
    $mkdirResult = @mkdir('/var/lib/rspamd/history', 0777, true);
    logDebug("mkdir result: " . ($mkdirResult ? 'SUCCESS' : 'FAILED'));
    
    if (!$mkdirResult) {
        logDebug("FATAL: Cannot create or write to any directory. Aborting.");
        fclose($logHandle);
        exit(0);
    }
    
    $historyDir = '/var/lib/rspamd/history';
}

logDebug("Using directory: $historyDir");

// Ensure directory exists with proper permissions
if (!is_dir($historyDir)) {
    logDebug("Creating directory: $historyDir");
    $mkdirResult = @mkdir($historyDir, 0777, true);
    logDebug("mkdir result: " . ($mkdirResult ? 'SUCCESS' : 'FAILED'));
    
    if (!$mkdirResult) {
        logDebug("ERROR: Failed to create directory $historyDir");
        fclose($logHandle);
        exit(0);
    }
}

logDebug("Directory writable: " . (is_writable($historyDir) ? 'YES' : 'NO'));

// Check if directory is writable
if (!is_writable($historyDir)) {
    logDebug("WARNING: Directory not writable, attempting chmod");
    $chmodResult = @chmod($historyDir, 0777);
    logDebug("chmod result: " . ($chmodResult ? 'SUCCESS' : 'FAILED'));
}

// Get directory permissions
$perms = substr(sprintf('%o', fileperms($historyDir)), -4);
logDebug("Directory permissions: " . $perms);

// Create filename
$date = date('Y-m-d');
$filename = $historyDir . '/rspamd_' . $date . '.jsonl';
logDebug("Target filename: $filename");
logDebug("File exists: " . (file_exists($filename) ? 'YES' : 'NO'));

// Add metadata
$data['exported_timestamp'] = time();
$data['exported_datetime'] = date('Y-m-d H:i:s');

// Encode and write
$line = json_encode($data) . "\n";
logDebug("JSON line length: " . strlen($line) . " bytes");
logDebug("First 100 chars of JSON: " . substr($line, 0, 100));

$bytesWritten = @file_put_contents($filename, $line, FILE_APPEND | LOCK_EX);

if ($bytesWritten === false) {
    logDebug("ERROR: file_put_contents returned FALSE - write FAILED");
    logDebug("Checking file permissions and disk space:");
    logDebug("  - Space available: " . (disk_free_space($historyDir) / 1024 / 1024) . " MB");
    logDebug("  - PHP open_basedir: " . ini_get('open_basedir'));
    logDebug("  - PHP disable_functions: " . ini_get('disable_functions'));
} else {
    logDebug("SUCCESS: Wrote $bytesWritten bytes to $filename");
    if (file_exists($filename)) {
        logDebug("File size after write: " . filesize($filename) . " bytes");
    }
}

// Cleanup old files
logDebug("Starting cleanup of files older than 30 days");
$files = glob($historyDir . '/rspamd_*.jsonl');
logDebug("Found " . count($files) . " history files");

if ($files) {
    $cleaned = 0;
    foreach ($files as $file) {
        $fileAge = time() - filemtime($file);
        if ($fileAge > (30 * 86400)) { // 30 days in seconds
            $deleted = @unlink($file);
            logDebug("Deleted old file: " . basename($file) . " (age: " . floor($fileAge / 86400) . " days)");
            $cleaned++;
        }
    }
    logDebug("Cleanup complete: Deleted $cleaned old files");
}

logDebug("=== EXPORT_HISTORY.PHP FINISHED ===\n");
fclose($logHandle);

exit(0);
?>
