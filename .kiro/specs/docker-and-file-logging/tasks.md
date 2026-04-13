# Implementation Plan: Docker and File Logging

## Overview

Implement file-based logging with rotation via `config.js` and `logger.js`, wire them into `index.js`, add a Dockerfile, and cover all correctness properties with property-based tests using fast-check.

## Tasks

- [x] 1. Create `server/config.js` — config loader
  - Implement `loadConfig(envOverride)` that resolves the config file path from `process.env.CONFIG_FILE` (or `envOverride`), falling back to `./config.json`
  - Parse the JSON file and return `{ logFile, logMaxSize }` with defaults `{ logFile: null, logMaxSize: 5242880 }`
  - If the file is absent or contains invalid JSON, write a warning to stderr and return defaults
  - _Requirements: 2.1, 2.2, 2.10_

- [ ]* 1.1 Write unit tests for `config.js`
  - Test `CONFIG_FILE` env var set vs. not set path resolution
  - Test missing config file returns defaults and warns stderr
  - Test invalid JSON config returns defaults and warns stderr
  - Test valid config returns correct `logFile` and `logMaxSize` values
  - _Requirements: 2.2, 2.10_

- [x] 2. Create `server/logger.js` — logger module
  - [x] 2.1 Implement `createLogger(config)` that returns a logger instance
    - If `config.logFile` is set, open the file in append mode (`'a'`)
    - If the file cannot be opened, emit a warning to stderr and set internal mode to stdout-only
    - _Requirements: 2.3, 2.4, 2.5, 2.6_

  - [x] 2.2 Implement `logger.log(entry)` with rotation logic
    - Serialize entry as `JSON.stringify(entry) + '\n'` and append to the file
    - Before each write, check current file size; if `>= logMaxSize`, rotate: rename current file to `<logFile>.<ISO-timestamp>`, then open a new file at the original path
    - If no `logFile` is configured, write to stdout only
    - If a write or rotation fails, log the error to stderr and continue
    - _Requirements: 2.3, 2.7, 2.8_

  - [x] 2.3 Implement `logger.close()`
    - Flush and close the file handle if open
    - _Requirements: 2.3_

  - [ ]* 2.4 Write property test for `logger.log` — Property 1: audit entry write round-trip
    - **Property 1: Audit entry write round-trip**
    - Generate arbitrary audit entry objects; write via logger to a temp file; read and parse the last line; assert deep equality with the original entry
    - **Validates: Requirements 2.3, 2.5**

  - [ ]* 2.5 Write property test for `logger.log` — Property 2: append preserves existing content
    - **Property 2: Append preserves existing content**
    - Generate a sequence of entries; write a first batch, then open a new logger on the same file and write more; assert all original lines are still present
    - **Validates: Requirements 2.7**

  - [ ]* 2.6 Write property test for `logger.log` — Property 3: log rotation on size threshold
    - **Property 3: Log rotation on size threshold**
    - Generate a small `logMaxSize` (100–500 bytes) and entries whose cumulative size exceeds it; assert a rotated file exists with a timestamp suffix, the original path exists as a new file, and no entry is lost across both files
    - **Validates: Requirements 2.8, 2.9**

  - [ ]* 2.7 Write unit tests for `logger.js`
    - Test stdout-only mode when `logFile` is absent from config
    - Test fallback to stdout when log file path is unwritable
    - Test that `logger.close()` closes the file handle without error
    - _Requirements: 2.4, 2.6_

- [x] 3. Checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Update `server/index.js` to use `config.js` and `logger.js`
  - At startup, call `loadConfig()` and pass the result to `createLogger(config)`
  - Replace all `auditLog(...)` calls with `logger.log(...)`
  - Replace the `console.log` server-start message with `logger.log` or keep as-is (stdout is fine for startup)
  - Remove the inline `auditLog` function
  - Call `logger.close()` on `SIGTERM` / `SIGINT` before exiting
  - Export `logger` alongside existing exports for testability
  - _Requirements: 2.1, 2.3, 2.4_

- [ ]* 4.1 Update `server/index.test.js` to account for logger integration
  - Ensure existing tests still pass after the `auditLog` → `logger.log` refactor
  - Mock or stub `logger.log` where needed to avoid file I/O in existing tests
  - _Requirements: 2.3, 2.4_

- [x] 5. Create `Dockerfile` at `ip-cam-player/Dockerfile`
  - Use `node:20-bookworm-slim` as base image
  - Install `ffmpeg` via `apt-get install -y --no-install-recommends ffmpeg` and clean apt cache
  - Copy `server/` contents into the working directory
  - Run `npm ci --omit=dev`
  - Create a non-root user `appuser` and switch to it with `USER appuser`
  - `EXPOSE 3000`
  - `CMD ["node", "index.js"]`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

- [x] 6. Create example `config.json` for Docker usage
  - Create `ip-cam-player/config.example.json` with `logFile` set to `/logs/app.log` and `logMaxSize` set to `5242880`
  - Add a comment block (or README note) showing the example `docker run` command with a bind mount, `CONFIG_FILE` env var, and the log path
  - _Requirements: 3.1, 3.3_

- [x] 7. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Property tests use `fast-check` (already a dev dependency) with a minimum of 100 iterations each
- Each property test references its property number and the requirements it validates
- The Dockerfile does not require automated tests; Docker/integration checks are manual
