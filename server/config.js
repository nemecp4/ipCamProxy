'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_LOG_MAX_SIZE_MB = 5;
const DEFAULTS = { logFile: null, logMaxSize: DEFAULT_LOG_MAX_SIZE_MB * 1024 * 1024 };

/**
 * Load configuration from a JSON file.
 * @param {string} [envOverride] - Optional path override (used in tests instead of process.env.CONFIG_FILE)
 * @returns {{ logFile: string|null, logMaxSize: number }}
 */
function loadConfig(envOverride) {
  const configPath = envOverride || process.env.CONFIG_FILE || path.resolve('./config.json');

  let raw;
  try {
    raw = fs.readFileSync(configPath, 'utf8');
  } catch (_err) {
    process.stderr.write(`[config] Warning: config file not found at "${configPath}", using defaults\n`);
    return { ...DEFAULTS };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (_err) {
    process.stderr.write(`[config] Warning: config file at "${configPath}" contains invalid JSON, using defaults\n`);
    return { ...DEFAULTS };
  }

  // logMaxSizeMB is specified in megabytes in the config file; convert to bytes internally
  const logMaxSizeMB = typeof parsed.logMaxSizeMB === 'number' ? parsed.logMaxSizeMB : DEFAULT_LOG_MAX_SIZE_MB;

  return {
    logFile: parsed.logFile != null ? parsed.logFile : DEFAULTS.logFile,
    logMaxSize: logMaxSizeMB * 1024 * 1024,
  };
}

module.exports = { loadConfig };
