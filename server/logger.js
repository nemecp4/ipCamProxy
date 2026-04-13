'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Create a logger instance.
 * @param {{ logFile: string|null, logMaxSize: number }} config
 * @returns {{ log: (entry: object) => void, close: () => void }}
 */
function createLogger(config) {
  const logFile = config.logFile || null;
  const logMaxSize = typeof config.logMaxSize === 'number' ? config.logMaxSize : 5242880;

  let fd = null;
  let rotationCounter = 0;

  if (logFile) {
    try {
      fd = fs.openSync(logFile, 'a');
    } catch (err) {
      process.stderr.write(`[logger] Warning: cannot open log file "${logFile}": ${err.message}\n`);
      fd = null;
    }
  }

  function rotate() {
    // Use a counter suffix to guarantee uniqueness when multiple rotations
    // happen within the same millisecond.
    const timestamp = new Date().toISOString().replace(/:/g, '-');
    const rotatedPath = `${logFile}.${timestamp}.${rotationCounter++}`;
    try {
      fs.closeSync(fd);
      fd = null;
      fs.renameSync(logFile, rotatedPath);
      fd = fs.openSync(logFile, 'a');
    } catch (err) {
      process.stderr.write(`[logger] Warning: rotation failed: ${err.message}\n`);
      // Try to re-open original if fd is null
      if (fd === null) {
        try {
          fd = fs.openSync(logFile, 'a');
        } catch (_e) {
          // give up on file logging
        }
      }
    }
  }

  function log(entry) {
    const line = JSON.stringify(entry) + '\n';

    if (fd !== null) {
      try {
        // Check current file size before writing
        const stat = fs.fstatSync(fd);
        if (stat.size >= logMaxSize) {
          rotate();
        }
        if (fd !== null) {
          fs.writeSync(fd, line);
        } else {
          // rotation failed, fall through to stdout
          process.stdout.write(line);
        }
      } catch (err) {
        process.stderr.write(`[logger] Error writing to log file: ${err.message}\n`);
        process.stdout.write(line);
      }
    } else {
      process.stdout.write(line);
    }
  }

  function close() {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch (err) {
        process.stderr.write(`[logger] Warning: error closing log file: ${err.message}\n`);
      }
      fd = null;
    }
  }

  return { log, close };
}

module.exports = { createLogger };
