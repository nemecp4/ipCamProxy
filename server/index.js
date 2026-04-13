'use strict';

const express = require('express');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const { loadConfig } = require('./config');
const { createLogger } = require('./logger');

const app = express();
app.use(express.json());

const HLS_DIR = path.join(__dirname, 'hls');
const streams = {}; // { id: { process, rtspUrl } }

if (!fs.existsSync(HLS_DIR)) fs.mkdirSync(HLS_DIR);

// Allow embedding from any page
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// Serve HLS segments
app.use('/hls', express.static(HLS_DIR));

// Load config and create logger at startup
const config = loadConfig();
const logger = createLogger(config);

// --- Task 1: isLocalhost helper ---
function isLocalhost(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

// --- Task 1: localhostGuard middleware ---
function localhostGuard(req, res, next) {
  const remoteIp = req.socket.remoteAddress;
  if (!isLocalhost(remoteIp)) {
    const { id } = req.body || {};
    logger.log({
      timestamp: new Date().toISOString(),
      remoteIp,
      ...(id !== undefined ? { id } : {}),
      reason: 'forbidden',
    });
    return res.status(403).json({ error: 'forbidden: registration only allowed from localhost' });
  }
  next();
}

// --- Task 3: POST /streams with guard and audit logging ---
app.post('/streams', localhostGuard, (req, res) => {
  const { id, rtspUrl, username, password } = req.body;
  const remoteIp = req.socket.remoteAddress;

  if (!id || !rtspUrl) {
    logger.log({
      timestamp: new Date().toISOString(),
      remoteIp,
      reason: 'bad request',
    });
    return res.status(400).json({ error: 'id and rtspUrl required' });
  }

  if (Object.prototype.hasOwnProperty.call(streams, id)) {
    logger.log({
      timestamp: new Date().toISOString(),
      remoteIp,
      id,
      reason: 'conflict',
    });
    return res.status(409).json({ error: 'stream already exists' });
  }

  const streamDir = path.join(HLS_DIR, id);
  if (!fs.existsSync(streamDir)) fs.mkdirSync(streamDir);

  // Inject credentials into RTSP URL if provided
  let url = rtspUrl;
  if (username && password) {
    const parsed = new URL(rtspUrl);
    parsed.username = username;
    parsed.password = password;
    url = parsed.toString();
  }

  const rtspHost = new URL(rtspUrl).hostname;

  const ffmpeg = spawn('ffmpeg', [
    '-rtsp_transport', 'tcp',
    '-i', url,
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-f', 'hls',
    '-hls_time', '2',
    '-hls_list_size', '5',
    '-hls_flags', 'delete_segments',
    path.join(streamDir, 'index.m3u8')
  ]);

  ffmpeg.stderr.on('data', (_data) => {
    // Uncomment to debug: console.error(`[${id}]`, _data.toString());
  });

  ffmpeg.on('close', (_code) => {
    delete streams[id];
  });

  streams[id] = { process: ffmpeg, rtspUrl };

  logger.log({
    timestamp: new Date().toISOString(),
    remoteIp,
    id,
    rtspHost,
    reason: 'registered',
  });

  res.json({ id, hlsUrl: `/hls/${id}/index.m3u8` });
});

// DELETE /streams/:id
app.delete('/streams/:id', (req, res) => {
  const { id } = req.params;
  if (!Object.prototype.hasOwnProperty.call(streams, id)) return res.status(404).json({ error: 'not found' });
  streams[id].process.kill('SIGTERM');
  delete streams[id];
  fs.rmSync(path.join(HLS_DIR, id), { recursive: true, force: true });
  res.json({ ok: true });
});

// GET /streams
app.get('/streams', (_req, res) => {
  res.json(Object.keys(streams).map(id => ({ id, hlsUrl: `/hls/${id}/index.m3u8` })));
});

// Graceful shutdown
function shutdown() {
  logger.close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

// Only start listening when run directly (not when required/imported for testing)
if (require.main === module) {
  app.listen(3000, () => console.log('Server running on http://localhost:3000'));
}

module.exports = { app, isLocalhost, logger, streams };
