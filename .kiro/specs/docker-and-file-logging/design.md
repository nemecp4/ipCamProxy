# Design Document: Docker and File Logging

## Overview

This feature adds two capabilities to the ip-cam-player server:

1. A Debian-based Docker image that bundles Node.js, FFmpeg, and the server application so it can be deployed as a container.
2. File-based logging driven by a `config.json` file, with automatic log rotation when the file reaches a configurable size limit.

The server already writes structured JSON audit entries via `auditLog()` to stdout. This design routes those entries to a file when configured, with a fallback to stdout when file logging is unavailable or unconfigured.

---

## Architecture

```mermaid
graph TD
    A[Server Startup] --> B[Load Config File]
    B --> C{logFile set?}
    C -- Yes --> D[Open/Create Log File in append mode]
    C -- No --> E[Write to stdout only]
    D --> F{File opened OK?}
    F -- Yes --> G[Logger: file + stdout]
    F -- No --> H[Log error to stderr, fallback to stdout]
    G --> I[auditLog writes entry]
    H --> I
    E --> I
    I --> J{File size >= logMaxSize?}
    J -- Yes --> K[Rotate: rename with timestamp, open new file]
    J -- No --> L[Append JSON line to file]
    K --> L
```

```mermaid
graph LR
    subgraph Docker Container
        S[Server :3000]
        C[config.json via CONFIG_FILE]
        L[/logs/app.log]
    end
    subgraph Host
        H[/host/logs/]
    end
    H -- bind mount --> L
    C -- logFile path --> L
```

The `CONFIG_FILE` environment variable points to the config file path. The server reads it once at startup. All log writes go through a single `Logger` module that encapsulates file handle management and rotation logic.

---

## Components and Interfaces

### Logger Module (`server/logger.js`)

Responsible for all log output. Replaces the inline `auditLog` function in `index.js`.

```js
// logger.js public interface
function createLogger(config)  // returns a Logger instance
logger.log(entry)              // writes a JSON line; handles rotation
logger.close()                 // flushes and closes the file handle
```

**Behaviour:**
- If `config.logFile` is set, opens the file in append mode (`'a'`).
- If the file cannot be opened, emits a warning to stderr and falls back to stdout.
- Before each write, checks the current file size. If `>= logMaxSize`, rotates.
- Rotation: renames the current file to `<logFile>.<ISO-timestamp>`, then opens a fresh file at the original path.
- Always writes to stdout as well when no file is configured (preserves existing behaviour).

### Config Loader (`server/config.js`)

Reads and validates the config file at startup.

```js
// config.js public interface
function loadConfig(envOverride)  // returns { logFile, logMaxSize }
```

**Behaviour:**
- Resolves path from `process.env.CONFIG_FILE`, falling back to `./config.json`.
- If the file is absent or unparseable, logs a warning to stderr and returns defaults.
- Default: `{ logFile: null, logMaxSize: 5242880 }`.

### Dockerfile (`ip-cam-player/Dockerfile`)

- Base: `node:20-bookworm-slim` (Debian Bookworm slim with Node.js 20 LTS).
- Installs `ffmpeg` via `apt-get`.
- Copies `server/` contents, runs `npm ci --omit=dev`.
- Creates a non-root user `appuser` and switches to it.
- Exposes port `3000`.
- `CMD ["node", "index.js"]`.

---

## Data Models

### Config File (`config.json`)

```json
{
  "logFile": "/logs/app.log",
  "logMaxSize": 5242880
}
```

| Field        | Type    | Required | Default   | Description                                      |
|--------------|---------|----------|-----------|--------------------------------------------------|
| `logFile`    | string  | No       | `null`    | Absolute or relative path for the log file.      |
| `logMaxSize` | integer | No       | `5242880` | Max file size in bytes before rotation (5 MB).   |

### Rotated Log File Naming

When rotation occurs, the current log file is renamed:

```
/logs/app.log  →  /logs/app.log.2024-06-15T10:30:00.000Z
```

A new empty file is then opened at the original path.

### Audit Entry (unchanged)

```json
{
  "timestamp": "2024-06-15T10:30:00.000Z",
  "remoteIp": "127.0.0.1",
  "id": "cam1",
  "rtspHost": "192.168.1.10",
  "reason": "registered"
}
```

Each entry is written as a single newline-terminated JSON line (`JSON.stringify(entry) + '\n'`).

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*


### Property 1: Audit entry write round-trip

*For any* valid config containing a `logFile` path and any audit entry object, after calling `logger.log(entry)`, reading the log file and parsing the last line should produce an object equivalent to the original entry.

**Validates: Requirements 2.3, 2.5**

### Property 2: Append preserves existing content

*For any* log file with pre-existing content and any new audit entry, after the logger opens the file and writes the new entry, all previously written lines should still be present in the file.

**Validates: Requirements 2.7**

### Property 3: Log rotation on size threshold

*For any* configured `logMaxSize` and any sequence of log entries whose cumulative size causes the file to reach or exceed `logMaxSize`, the logger should rename the original file (with a timestamp suffix) and create a new file at the original path containing only the entries written after rotation.

**Validates: Requirements 2.8, 2.9**

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| `CONFIG_FILE` env var not set | Fall back to `./config.json` |
| Config file absent | Warn to stderr, use defaults (`logFile: null`, `logMaxSize: 5242880`) |
| Config file unparseable JSON | Warn to stderr, use defaults |
| `logFile` not set in config | Write to stdout only (existing behaviour preserved) |
| Log file cannot be opened/created | Log error to stderr, fall back to stdout |
| Log file write fails mid-operation | Log error to stderr, continue; next write attempts file again |
| Rotation rename fails | Log error to stderr, continue writing to existing file |

---

## Testing Strategy

### Dual Testing Approach

Both unit tests and property-based tests are required. Unit tests cover specific examples and error conditions; property tests verify universal correctness across arbitrary inputs.

### Unit Tests (examples and error conditions)

- Config path resolution: `CONFIG_FILE` env var set vs. not set (Requirement 2.2)
- Stdout-only mode when `logFile` is absent from config (Requirement 2.4)
- Fallback to stdout when log file path is unwritable (Requirement 2.6)
- Default values applied when config file is missing (Requirement 2.10)
- Default values applied when config file contains invalid JSON (Requirement 2.10)

### Property-Based Tests

Uses `fast-check` (already a dev dependency). Each test runs a minimum of 100 iterations.

**Property 1: Audit entry write round-trip**
Generate a random audit entry object (arbitrary string fields). Write it via the logger with a temp file path. Read the file, parse the last line. Assert deep equality.
Tag: `Feature: docker-and-file-logging, Property 1: audit entry write round-trip`

**Property 2: Append preserves existing content**
Generate a random sequence of audit entries. Write the first batch, then create a new logger instance pointing to the same file, write more entries. Assert all original lines are still present.
Tag: `Feature: docker-and-file-logging, Property 2: append preserves existing content`

**Property 3: Log rotation on size threshold**
Generate a small `logMaxSize` (e.g., 100–500 bytes) and a sequence of entries whose total size exceeds it. After all writes, assert: (a) a rotated file exists with a timestamp suffix, (b) the original path exists as a new file, (c) no entry is lost across both files.
Tag: `Feature: docker-and-file-logging, Property 3: log rotation on size threshold`

### Docker / Integration

- Build the image and verify `ffmpeg -version` exits 0 inside the container.
- Verify the server process runs as a non-root user (`id` command).
- Verify port 3000 is reachable after `docker run`.
- These are manual or CI shell-script checks, not unit tests.
