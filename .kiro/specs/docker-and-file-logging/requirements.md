# Requirements Document

## Introduction

This feature adds two capabilities to the ip-cam-player server:

1. A Debian-based Docker image that packages the Node.js server with all its runtime dependencies (including FFmpeg), so the application can be deployed as a container without any host-level setup.
2. File-based logging, where the application writes log entries to a configurable file path instead of (or in addition to) stdout. When running in Docker, the log file path points to a mounted host directory so logs persist outside the container filesystem.

## Glossary

- **Server**: The Node.js/Express application defined in `server/index.js`.
- **Docker_Image**: The OCI-compliant container image built from the project's Dockerfile.
- **Log_File**: The file on disk to which the Server writes structured log entries.
- **Log_Path**: The filesystem path of the Log_File, read from the Config_File.
- **Config_File**: A JSON configuration file read by the Server at startup, containing settings such as `logFile` and `logMaxSize`. Its location is resolved from the `CONFIG_FILE` environment variable, falling back to `./config.json` relative to the Server working directory.
- **Log_Max_Size**: The maximum size in bytes a Log_File may reach before the Server rotates it, read from the Config_File. Defaults to 5 MB (5,242,880 bytes) when not specified.
- **Audit_Entry**: A structured JSON object written by the Server for each significant event (stream registration, rejection, error, etc.).
- **Mount_Path**: A host directory bind-mounted into the Docker container at the Log_Path location.

## Requirements

### Requirement 1: Debian-Based Docker Image

**User Story:** As a developer, I want a Docker image for the ip-cam-player server, so that I can deploy the application in a container without manually installing Node.js or FFmpeg on the host.

#### Acceptance Criteria

1. THE Docker_Image SHALL be built from an official Debian base image.
2. THE Docker_Image SHALL include Node.js and all npm production dependencies required to run the Server.
3. THE Docker_Image SHALL include FFmpeg, available on the PATH inside the container.
4. WHEN the Docker_Image is started without additional arguments, THE Server SHALL start and listen on port 3000.
5. THE Docker_Image SHALL expose port 3000.
6. THE Docker_Image SHALL run the Server as a non-root user.

### Requirement 2: Configurable File-Based Logging

**User Story:** As an operator, I want the server to write logs to a configurable file path, so that I can persist and inspect log output independently of the process lifecycle.

#### Acceptance Criteria

1. THE Server SHALL read the Config_File at startup to obtain the Log_Path and Log_Max_Size settings.
2. THE Server SHALL resolve the Config_File location from the `CONFIG_FILE` environment variable; IF `CONFIG_FILE` is not set, THEN THE Server SHALL fall back to `./config.json` relative to the Server working directory.
3. WHEN the Config_File specifies a `logFile` value, THE Server SHALL write each Audit_Entry as a newline-delimited JSON line to the Log_File at Log_Path.
4. WHEN the Config_File does not specify a `logFile` value, THE Server SHALL write Audit_Entry output to stdout only, preserving existing behaviour.
5. WHEN the Log_File does not exist at startup, THE Server SHALL create the Log_File before writing the first entry.
6. IF the Server cannot open or write to the Log_File, THEN THE Server SHALL log the error to stderr and continue operation writing to stdout.
7. THE Server SHALL append to the Log_File rather than truncate it on startup, so that log entries from previous runs are preserved.
8. WHEN the Log_File size reaches Log_Max_Size, THE Server SHALL rotate the Log_File by renaming the current file with a timestamp suffix and opening a new Log_File at Log_Path.
9. THE Config_File SHALL accept a `logMaxSize` field (integer, bytes) to override the default Log_Max_Size of 5,242,880 bytes (5 MB).
10. IF the Config_File is absent or cannot be parsed, THEN THE Server SHALL log a warning to stderr and apply default values (no log file, Log_Max_Size of 5 MB).

### Requirement 3: Docker Log File Mount

**User Story:** As an operator running the application in Docker, I want to mount a host directory to the container's log path, so that log files are stored outside the container filesystem and survive container restarts.

#### Acceptance Criteria

1. THE Docker_Image SHALL define a volume or document a Mount_Path at which the Log_File is expected to reside when running in Docker.
2. WHEN the container is started with a bind mount at the Mount_Path and the Config_File specifies a `logFile` path within that mount, THE Server SHALL write log entries to the mounted host directory.
3. THE Docker_Image documentation SHALL include an example `docker run` command that demonstrates mounting a host directory, supplying a Config_File via `CONFIG_FILE`, and setting `logFile` within that Config_File to a path inside the Mount_Path.
