# ip-cam-player

Embeddable IP camera player. RTSP → HLS proxy via FFmpeg + Node.js.

## Requirements

- Node.js
- FFmpeg installed and on PATH

## Setup

```bash
cd server
npm install
npm start
```

## API

### Start a stream
```
POST /streams
{ "id": "cam1", "rtspUrl": "rtsp://192.168.1.10/stream", "username": "admin", "password": "pass" }
```
Returns: `{ "id": "cam1", "hlsUrl": "/hls/cam1/index.m3u8" }`

### Stop a stream
```
DELETE /streams/cam1
```

### List streams
```
GET /streams
```

## Docker

Build the image:

```bash
docker build -t ip-cam-player .
```

Run with a mounted log directory (config is baked into the image from `config/config.json`):

```bash
docker run -d \
  -p 3000:3000 \
  -v $(pwd)/logs:/logs \
  ip-cam-player
```

To override the config at runtime, mount your own config file:

```bash
docker run -d \
  -p 3000:3000 \
  -v $(pwd)/logs:/logs \
  -v $(pwd)/config/config.json:/config/config.json \
  ip-cam-player
```

The `CONFIG_FILE` environment variable (set to `/config/config.json` by default) tells the server where to find its config. Set `logFile` to a path inside the mounted directory (e.g. `/logs/app.log`) so log files are written to the host and survive container restarts. Use `logMaxSizeMB` to control when the log file rotates — the default is `5` (5 MB).

## Embedding

**Option 1 – data attribute (auto-init):**
```html
<div data-cam-player="http://yourserver:3000/hls/cam1/index.m3u8"
     style="width:640px;height:360px;"></div>
<script src="player.js"></script>
```

**Option 2 – programmatic:**
```html
<div id="player" style="width:640px;height:360px;"></div>
<script src="player.js"></script>
<script>
  CamPlayer.createPlayer(
    document.getElementById('player'),
    'http://yourserver:3000/hls/cam1/index.m3u8'
  );
</script>
```
