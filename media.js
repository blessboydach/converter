const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const sharp = require('sharp');
const { Image } = require('node-webpmux');
const axios = require('axios');
const googleTTS = require('google-tts-api');
const { UploadFileUgu, TelegraPh } = require('./uploader');

// ── STATS MANAGER ─────────────────────────────────────────────
const STATS_FILE = path.join(os.tmpdir(), 'vanguard_stats.json');
let STATS = {
  total: 0,
  today: 0,
  date: new Date().toISOString().split('T')[0],
  byCommand: {},
  byBot: {},
  recent: []
};

// Load stats on startup
try {
  if (fs.existsSync(STATS_FILE)) {
    const data = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
    STATS = { ...STATS, ...data };
  }
} catch (e) {
  console.error('Failed to load stats:', e.message);
}

function recordStats({ bot, ip, command, mimetype, ms, ok, url }) {
  const todayStr = new Date().toISOString().split('T')[0];
  if (STATS.date !== todayStr) {
    STATS.date = todayStr;
    STATS.today = 0;
  }

  STATS.total++;
  STATS.today++;

  if (!STATS.byCommand[command]) STATS.byCommand[command] = 0;
  STATS.byCommand[command]++;

  const botName = bot || 'unknown';
  if (!STATS.byBot[botName]) STATS.byBot[botName] = { count: 0, lastSeen: 0 };
  STATS.byBot[botName].count++;
  STATS.byBot[botName].lastSeen = Date.now();

  STATS.recent.unshift({ time: Date.now(), bot: botName, ip, command, mimetype, ms, ok, url });
  if (STATS.recent.length > 50) STATS.recent = STATS.recent.slice(0, 50);

  // Async save
  fs.writeFile(STATS_FILE, JSON.stringify(STATS), (err) => {
    if (err) console.error('Failed to save stats:', err.message);
  });
}

function getStats() {
  const oneHourAgo = Date.now() - 3600000;
  const lastHour = STATS.recent.filter(r => r.time > oneHourAgo).length;
  const okCount = STATS.recent.filter(r => r.ok).length;
  const successRate = STATS.recent.length > 0 ? Math.round((okCount / STATS.recent.length) * 100) : 100;

  return { ...STATS, lastHour, successRate };
}

// ── HELPERS ──────────────────────────────────────────────────
function tempFile(ext) {
  const rand = crypto.randomBytes(8).toString('hex');
  return path.join(os.tmpdir(), `vanguard_${rand}.${ext}`);
}

async function downloadUrlToFile(url, dest) {
  const writer = fs.createWriteStream(dest);
  const response = await axios({
    url,
    method: 'GET',
    responseType: 'stream',
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    timeout: 60000
  });
  response.data.pipe(writer);
  return new Promise((resolve, reject) => {
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(ffmpegPath || 'ffmpeg', args);
    let stderr = '';
    ffmpeg.stderr.on('data', (data) => { stderr += data.toString(); });
    ffmpeg.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg failed with code ${code}: ${stderr}`));
    });
  });
}

async function addStickerExif(filePath, packName = 'VANGUARD MD', author = 'Mr Admin Blue') {
  const img = new Image();
  await img.load(filePath);
  
  const json = {
    'sticker-pack-id': `VANGUARD-MD-${crypto.randomBytes(4).toString('hex')}`,
    'sticker-pack-name': packName,
    'sticker-pack-publisher': author,
    'emojis': ['🔊']
  };

  const exifAttr = Buffer.from([0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
  const jsonBuff = Buffer.from(JSON.stringify(json), 'utf-8');
  const exif = Buffer.concat([exifAttr, jsonBuff]);
  exif.writeUIntLE(jsonBuff.length, 14, 4);

  img.exif = exif;
  await img.save(filePath);
}

async function ttsBuffer(text) {
  const base64 = await googleTTS.getAudioBase64(text, { lang: 'en', slow: false, host: 'https://translate.google.com' });
  return Buffer.from(base64, 'base64');
}

async function toOpus(inputPath, outputPath) {
  await runFfmpeg([
    '-y', '-i', inputPath, '-vn', '-c:a', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000', outputPath
  ]);
}

async function stickerFromFile(inputPath, outputPath, packName, author) {
  const sharpImg = sharp(inputPath);
  const meta = await sharpImg.metadata();
  let process = sharpImg;
  
  if (meta.pages > 1 || meta.format === 'gif' || meta.format === 'webp') {
    process = sharpImg.resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  } else {
    process = sharpImg.resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
  }

  await process.webp({ quality: 82 }).toFile(outputPath);
  await addStickerExif(outputPath, packName, author);
}

module.exports = {
  tempFile,
  downloadUrlToFile,
  runFfmpeg,
  addStickerExif,
  ttsBuffer,
  toOpus,
  stickerFromFile,
  UploadFileUgu,
  TelegraPh,
  recordStats,
  getStats,
  STATS
};
