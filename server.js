const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const os = require('os');
const media = require('./media');
const { UploadFileUgu, TelegraPh } = require('./uploader');

const app = express();
app.use(cors());
app.use(express.json());

// ── RATE LIMITING ────────────────────────────────────────────
const rateLimits = new Map();
app.use((req, res, next) => {
  if (req.path === '/' || req.path === '/ping' || req.path === '/api/stats') return next();
  
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
  const bot = req.body?.bot || req.headers['x-bot-name'] || 'unknown';
  const key = `${ip}-${bot}`;
  
  const now = Date.now();
  const limitData = rateLimits.get(key) || { count: 0, start: now };
  
  if (now - limitData.start > 60000) {
    limitData.count = 0;
    limitData.start = now;
  }
  
  if (limitData.count >= 60) {
    return res.status(429).json({ error: 'rate limited, try again' });
  }
  
  limitData.count++;
  rateLimits.set(key, limitData);
  next();
});

// ── HTML DASHBOARD ───────────────────────────────────────────
app.get('/', (req, res) => {
  const html = `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>VANGUARD CONVERTER</title>
    <style>
      body { background: #0f0f0f; color: #fff; font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 20px; }
      .container { max-width: 900px; margin: auto; }
      .header { text-align: center; margin-bottom: 30px; }
      .header h1 { margin: 0; color: #25D366; }
      .header p { color: #888; margin: 5px 0; }
      .status-dot { display: inline-block; width: 10px; height: 10px; background: #25D366; border-radius: 50%; margin-right: 5px; box-shadow: 0 0 5px #25D366; }
      .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin-bottom: 30px; }
      .card { background: #1a1a1a; padding: 20px; border-radius: 8px; text-align: center; border: 1px solid #333; }
      .card h3 { margin: 0 0 10px; font-size: 14px; color: #888; text-transform: uppercase; }
      .card .val { font-size: 24px; font-weight: bold; font-family: monospace; }
      .section { background: #1a1a1a; border-radius: 8px; padding: 20px; margin-bottom: 20px; border: 1px solid #333; }
      .section h2 { margin-top: 0; font-size: 18px; border-bottom: 1px solid #333; padding-bottom: 10px; }
      table { width: 100%; border-collapse: collapse; font-size: 14px; }
      th, td { text-align: left; padding: 8px; border-bottom: 1px solid #333; }
      th { color: #888; font-weight: normal; }
      .ok { color: #25D366; }
      .err { color: #ff4444; }
      .bar { height: 4px; background: #25D366; border-radius: 2px; margin-top: 4px; }
      a { color: #25D366; text-decoration: none; }
      a:hover { text-decoration: underline; }
      .footer { text-align: center; color: #555; font-size: 12px; margin-top: 40px; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <h1>VANGUARD CONVERTER</h1>
        <p>Open Source - Free - No API Key</p>
        <div style="margin-top:10px;"><span class="status-dot"></span> Live <span id="uptime" style="font-family:monospace; margin-left:10px;">Loading...</span></div>
      </div>
      
      <div class="grid">
        <div class="card"><h3>Total Conversions</h3><div class="val" id="total">0</div></div>
        <div class="card"><h3>Today</h3><div class="val" id="today">0</div></div>
        <div class="card"><h3>Last Hour</h3><div class="val" id="lastHour">0</div></div>
        <div class="card"><h3>Success Rate</h3><div class="val" id="successRate">100%</div></div>
      </div>

      <div class="section">
        <h2>Conversions by Command</h2>
        <table><tbody id="byCommand"></tbody></table>
      </div>

      <div class="section">
        <h2>Conversions by Bot</h2>
        <table><tbody id="byBot"></tbody></table>
      </div>

      <div class="section">
        <h2>Recent Conversions</h2>
        <table>
          <thead><tr><th>Time</th><th>Bot</th><th>Command</th><th>Mime</th><th>Duration</th><th>Status</th><th>Output</th></tr></thead>
          <tbody id="recent"></tbody>
        </table>
      </div>

      <div class="section">
        <h2>Available Endpoints</h2>
        <ul style="list-style:none; padding:0; font-family:monospace; font-size:13px; line-height:1.8;">
          <li><strong>POST</strong> /api/convert/sticker</li>
          <li><strong>POST</strong> /api/convert/mp4-downscale</li>
          <li><strong>POST</strong> /api/convert/mp4-to-mp3</li>
          <li><strong>POST</strong> /api/convert/mp4-to-webp</li>
          <li><strong>POST</strong> /api/convert/webp-to-jpeg</li>
          <li><strong>POST</strong> /api/convert/webp-to-mp4</li>
          <li><strong>POST</strong> /api/convert/tts</li>
          <li><strong>POST</strong> /api/convert/dynamic</li>
        </ul>
        <p style="color:#888; font-size:12px;">Example: <br><code>curl -X POST https://your-app.onrender.com/api/convert/sticker -H "Content-Type: application/json" -d '{"url":"https://uguu.se/abc.jpg","bot":"VANGUARD-MD"}'</code></p>
      </div>

      <div class="footer">Open Source - Uguu relay - Render Free Tier - Made for VANGUARD MD</div>
    </div>

    <script>
      async function fetchStats() {
        try {
          const res = await fetch('/api/stats');
          const data = await res.json();
          
          document.getElementById('total').innerText = data.total;
          document.getElementById('today').innerText = data.today;
          document.getElementById('lastHour').innerText = data.lastHour;
          document.getElementById('successRate').innerText = data.successRate + '%';
          
          let uptimeStr = '';
          const uptime = data.uptime;
          if (uptime < 3600) uptimeStr = Math.floor(uptime / 60) + 'm';
          else uptimeStr = Math.floor(uptime / 3600) + 'h ' + Math.floor((uptime % 3600) / 60) + 'm';
          document.getElementById('uptime').innerText = 'Uptime: ' + uptimeStr;

          const byCommandHTML = Object.entries(data.byCommand).map(([cmd, count]) => {
            const width = Math.min((count / data.total) * 100, 100);
            return '<tr><td>' + cmd + '</td><td style="text-align:right">' + count + '</td></tr><tr><td colspan="2"><div class="bar" style="width:' + width + '%"></div></td></tr>';
          }).join('');
          document.getElementById('byCommand').innerHTML = byCommandHTML || '<tr><td>No data</td></tr>';

          const byBotHTML = Object.entries(data.byBot).map(([bot, info]) => {
            const last = new Date(info.lastSeen).toLocaleTimeString();
            return '<tr><td>' + bot + '</td><td>' + info.count + '</td><td style="color:#666">' + last + '</td></tr>';
          }).join('');
          document.getElementById('byBot').innerHTML = byBotHTML || '<tr><td>No data</td></tr>';

          const recentHTML = data.recent.map(r => {
            const time = new Date(r.time).toLocaleTimeString();
            const status = r.ok ? '<span class="ok">OK</span>' : '<span class="err">ERR</span>';
            const link = r.url ? '<a href="' + r.url + '" target="_blank">Link</a>' : '-';
            return '<tr><td>' + time + '</td><td>' + r.bot + '</td><td>' + r.command + '</td><td>' + r.mimetype + '</td><td>' + r.ms + 'ms</td><td>' + status + '</td><td>' + link + '</td></tr>';
          }).join('');
          document.getElementById('recent').innerHTML = recentHTML || '<tr><td colspan="7">No recent conversions</td></tr>';
          
        } catch (e) {
          console.error('Failed to fetch stats', e);
        }
      }
      
      fetchStats();
      setInterval(fetchStats, 10000);
    </script>
  </body>
  </html>
  `;
  res.send(html);
});

// ── API ENDPOINTS ────────────────────────────────────────────
app.get('/ping', (req, res) => {
  res.json({ ok: true, status: 'alive', uptime: Math.floor(process.uptime()), total: media.STATS.total });
});

app.get('/api/stats', (req, res) => {
  res.json({ ok: true, uptime: Math.floor(process.uptime()), ...media.getStats() });
});

app.get('/api/status', (req, res) => {
  res.json({ ok: true, uptime: Math.floor(process.uptime()), memory: process.memoryUsage().rss, version: '1.0.0', total: media.STATS.total });
});

// ── CONVERSION HANDLERS ──────────────────────────────────────
async function handleSticker(inputPath, text, options) {
  const outputPath = media.tempFile('webp');
  const packName = options.packName || 'VANGUARD MD';
  const author = options.author || 'Mr Admin Blue';
  await media.stickerFromFile(inputPath, outputPath, packName, author);
  return { filePath: outputPath, mimetype: 'image/webp' };
}

async function handleMp4Downscale(inputPath, text, options) {
  const outputPath = media.tempFile('mp4');
  const width = options.width || 480;
  const height = options.height || 480;
  const fps = options.fps || 15;
  const crf = options.crf || 28;
  
  await media.runFfmpeg([
    '-y', '-i', inputPath,
    '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=${fps}`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-c:a', 'aac', outputPath
  ]);
  return { filePath: outputPath, mimetype: 'video/mp4' };
}

async function handleMp4ToMp3(inputPath) {
  const outputPath = media.tempFile('mp3');
  await media.runFfmpeg(['-y', '-i', inputPath, '-vn', '-c:a', 'libmp3lame', '-q:a', '4', outputPath]);
  return { filePath: outputPath, mimetype: 'audio/mpeg' };
}

async function handleMp4ToWebp(inputPath) {
  const outputPath = media.tempFile('webp');
  await media.runFfmpeg([
    '-y', '-i', inputPath, '-t', '10', '-an',
    '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,fps=10',
    '-loop', '0', '-vcodec', 'libwebp', '-lossless', '0', '-q:v', '48', '-preset', 'default', outputPath
  ]);
  return { filePath: outputPath, mimetype: 'image/webp' };
}

async function handleWebpToJpeg(inputPath) {
  const outputPath = media.tempFile('jpg');
  const sharp = require('sharp');
  await sharp(inputPath).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toFile(outputPath);
  return { filePath: outputPath, mimetype: 'image/jpeg' };
}

async function handleWebpToMp4(inputPath) {
  const outputPath = media.tempFile('mp4');
  await media.runFfmpeg(['-y', '-i', inputPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath]);
  return { filePath: outputPath, mimetype: 'video/mp4' };
}

async function handleTts(inputPath, text, options) {
  const outputPath = media.tempFile('ogg');
  const buf = await media.ttsBuffer(text);
  const tempBufPath = media.tempFile('mp3');
  fs.writeFileSync(tempBufPath, buf);
  await media.toOpus(tempBufPath, outputPath);
  try { fs.unlinkSync(tempBufPath); } catch (e) {}
  return { filePath: outputPath, mimetype: 'audio/ogg; codecs=opus' };
}

async function handleReverse(inputPath) {
  const outputPath = media.tempFile('mp4');
  await media.runFfmpeg(['-y', '-i', inputPath, '-vf', 'reverse', '-af', 'areverse', outputPath]);
  return { filePath: outputPath, mimetype: 'video/mp4' };
}

async function handleSlow(inputPath) {
  const outputPath = media.tempFile('mp4');
  await media.runFfmpeg(['-y', '-i', inputPath, '-vf', 'setpts=2.0*PTS', '-af', 'atempo=0.5', outputPath]);
  return { filePath: outputPath, mimetype: 'video/mp4' };
}

async function handleFast(inputPath) {
  const outputPath = media.tempFile('mp4');
  await media.runFfmpeg(['-y', '-i', inputPath, '-vf', 'setpts=0.5*PTS', '-af', 'atempo=2.0', outputPath]);
  return { filePath: outputPath, mimetype: 'video/mp4' };
}

async function handleBass(inputPath) {
  const outputPath = media.tempFile('mp3');
  await media.runFfmpeg(['-y', '-i', inputPath, '-af', 'bass=g=10', outputPath]);
  return { filePath: outputPath, mimetype: 'audio/mpeg' };
}

async function handleNightcore(inputPath) {
  const outputPath = media.tempFile('mp3');
  await media.runFfmpeg(['-y', '-i', inputPath, '-af', 'asetrate=48000*1.25,aresample=48000,atempo=1.0', outputPath]);
  return { filePath: outputPath, mimetype: 'audio/mpeg' };
}

// ── COMMAND REGISTRY ─────────────────────────────────────────
const COMMANDS = {
  'sticker': handleSticker,
  'mp4-downscale': handleMp4Downscale,
  'mp4-to-mp3': handleMp4ToMp3,
  'mp4-to-webp': handleMp4ToWebp,
  'webp-to-jpeg': handleWebpToJpeg,
  'webp-to-mp4': handleWebpToMp4,
  'tts': handleTts,
  'reverse': handleReverse,
  'slow': handleSlow,
  'fast': handleFast,
  'bass': handleBass,
  'nightcore': handleNightcore,
  'compress': handleMp4Downscale // Overrides options later
};

const ALIASES = {
  's': 'sticker',
  'toimg': 'webp-to-jpeg',
  'toimage': 'webp-to-jpeg',
  'tomp3': 'mp4-to-mp3',
  'toaudio': 'mp4-to-mp3',
  'tovideo': 'webp-to-mp4',
  'tomp4': 'webp-to-mp4'
};

// ── UNIVERSAL CONVERT ROUTE ──────────────────────────────────
async function processConversion(req, res) {
  const start = Date.now();
  const { url, command: rawCommand, text, options, bot } = req.body;
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
  const botName = bot || req.headers['x-bot-name'] || 'unknown';

  if (!url || !rawCommand) {
    return res.status(400).json({ error: 'Missing url or command' });
  }

  const parts = rawCommand.trim().split(/\s+/);
  let cmdName = parts[0].toLowerCase();
  const args = parts.slice(1);

  cmdName = ALIASES[cmdName] || cmdName;

  const handler = COMMANDS[cmdName];
  if (!handler) {
    return res.status(400).json({ error: `unknown command: ${cmdName}`, available: Object.keys(COMMANDS) });
  }

  let inputPath = media.tempFile('bin');
  let outputPath = null;

  try {
    await media.downloadUrlToFile(url, inputPath);

    let finalOptions = options || {};
    if (cmdName === 'compress') {
      finalOptions = { ...finalOptions, crf: 32, width: 480 };
    }

    const result = await handler(inputPath, text, finalOptions, args);
    outputPath = result.filePath;

    const outUrl = await UploadFileUgu(outputPath);
    const ms = Date.now() - start;

    media.recordStats({ bot: botName, ip, command: cmdName, mimetype: result.mimetype, ms, ok: true, url: outUrl });

    res.json({ ok: true, url: outUrl, mimetype: result.mimetype, ms });
  } catch (err) {
    const ms = Date.now() - start;
    media.recordStats({ bot: botName, ip, command: cmdName, mimetype: 'error', ms, ok: false, url: null });
    res.status(500).json({ error: err.message });
  } finally {
    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch (e) {}
    try { if (outputPath && fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch (e) {}
  }
}

// Register static routes that map directly to the registry
app.post('/api/convert/sticker', (req, res) => { req.body.command = 'sticker'; processConversion(req, res); });
app.post('/api/convert/mp4-downscale', (req, res) => { req.body.command = 'mp4-downscale'; processConversion(req, res); });
app.post('/api/convert/mp4-to-mp3', (req, res) => { req.body.command = 'mp4-to-mp3'; processConversion(req, res); });
app.post('/api/convert/mp4-to-webp', (req, res) => { req.body.command = 'mp4-to-webp'; processConversion(req, res); });
app.post('/api/convert/webp-to-jpeg', (req, res) => { req.body.command = 'webp-to-jpeg'; processConversion(req, res); });
app.post('/api/convert/webp-to-mp4', (req, res) => { req.body.command = 'webp-to-mp4'; processConversion(req, res); });
app.post('/api/convert/tts', (req, res) => { req.body.command = 'tts'; processConversion(req, res); });

app.post('/api/convert/dynamic', processConversion);

// ── SERVER START ─────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`VANGUARD CONVERTER running on port ${PORT}`);
});
