import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SKIPPED_DIRS = new Set(['node_modules', 'vendor', '_backups', 'archive']);
const UI_EXTENSIONS = new Set(['.html', '.css', '.js', '.mjs', '.tsx', '.jsx', '.svelte']);
const VALID_VIDEO_CODECS = new Set(['h264', 'av1', 'vp9']);
const VALID_AUDIO_CODECS = new Set(['aac', 'opus']);
const MAX_AV_DURATION_DELTA_SECONDS = 3.5;
const MAX_VTT_UNDERRUN_SECONDS = 0.5;
const MAX_VTT_TRAILING_TAIL_SECONDS = 20;

// Decorative UI emojis: rocket, sparkles, bulb, fire, target, zap, chart.
const DECORATIVE_UI_EMOJI_RE =
  /\u{1F680}|\u{2728}|\u{1F4A1}|\u{1F525}|\u{1F3AF}|\u{26A1}|\u{1F4CA}/u;

const UI_SMELL_RULES = [
  {
    id: 'Smell 1 (decorative eyebrow/kicker class)',
    extensions: new Set(['.html', '.tsx', '.jsx', '.svelte']),
    pattern:
      /class(?:Name)?\s*=\s*["'][^"']*\b(?:eyebrow|kicker|section-kicker|overline|section-label)\b/i,
  },
  {
    id: 'Smell 1 (decorative eyebrow/kicker selector)',
    extensions: new Set(['.css']),
    pattern:
      /(?:^|[\s,{>+~])\.(?:eyebrow|kicker|section-kicker|overline|section-label)(?=[\s.,:{>+~#[\])]|$)/im,
  },
  {
    id: 'Smell 2 (stack/framework leakage in UI copy)',
    extensions: new Set(['.html', '.js', '.mjs', '.tsx', '.jsx', '.svelte']),
    pattern:
      /\b(?:built\s+with\s+(?:react|vite|hugo|next\.?js|svelte|astro|tailwind)|100%\s+client-side\s+webassembly)\b/i,
  },
  {
    id: 'Smell 3 (pulsing badge or fake telemetry)',
    extensions: UI_EXTENSIONS,
    pattern:
      /\b(?:animate-pulse|animate-ping)\b|(?:class(?:Name)?\s*=\s*["'][^"']*|\.)\b(?:status-dot|pulse-dot)\b|\b(?:SYSTEM ONLINE|LIVE TELEMETRY)\b/,
  },
  {
    id: 'Smell 4 (generic Tailwind purple/indigo/aurora monoculture)',
    extensions: UI_EXTENSIONS,
    pattern:
      /#(?:6366f1|8b5cf6|7c3aed)\b|\b(?:indigo-500|violet-500|FloatingOrbs|MorphBlob)\b|(?:class(?:Name)?\s*=\s*["'][^"']*|\.)\baurora(?:-[a-z0-9-]+)?\b/i,
  },
  {
    id: 'Smell 7 (performative startup hype copy)',
    extensions: new Set(['.html', '.js', '.mjs', '.tsx', '.jsx', '.svelte']),
    pattern:
      /\b(?:supercharge|unleash|revolutionize|cutting-edge|next-generation)\b|\bit['\u2019]s\s+not\s+just\s+a\b/i,
  },
];

function collectFilesSync(directory, base = directory) {
  if (!fs.existsSync(directory)) return [];
  const results = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      results.push(...collectFilesSync(path.join(directory, entry.name), base));
    } else if (entry.isFile()) {
      const absolute = path.join(directory, entry.name);
      const relative = path.relative(base, absolute).split(path.sep).join('/');
      results.push({ absolute, relative });
    }
  }
  return results;
}

export function validateLandingUiSmellsContent(content, relativePath) {
  const failures = [];
  const ext = path.extname(relativePath).toLowerCase();
  for (const rule of UI_SMELL_RULES) {
    if (!rule.extensions.has(ext)) continue;
    const match = content.match(rule.pattern);
    if (match) {
      failures.push(`${relativePath}: ${rule.id} matched "${match[0].trim()}"`);
    }
  }
  if (ext === '.html') {
    const uiElementRe = /<(h[1-4]|button|nav)\b[^>]*>[\s\S]*?<\/\1>/gi;
    for (const match of content.matchAll(uiElementRe)) {
      if (DECORATIVE_UI_EMOJI_RE.test(match[0])) {
        failures.push(
          `${relativePath}: Smell 6 (decorative UI emoji) inside <${match[1].toLowerCase()}>`
        );
      }
    }
  }
  return failures;
}

export function validateLandingUiSmells(landingDir, options = {}) {
  const failures = [];
  if (!fs.existsSync(landingDir)) {
    if (options.requireLanding) {
      failures.push(`Landing directory is missing: ${landingDir}`);
    }
    return failures;
  }
  const files = collectFilesSync(landingDir);
  for (const file of files) {
    const ext = path.extname(file.relative).toLowerCase();
    if (!UI_EXTENSIONS.has(ext)) continue;
    const content = fs.readFileSync(file.absolute, 'utf8');
    failures.push(...validateLandingUiSmellsContent(content, `landing/${file.relative}`));
  }
  return failures;
}

function readMp4BoxHeader(fd, offset, limit) {
  const header = Buffer.alloc(16);
  const bytesRead = fs.readSync(fd, header, 0, Math.min(16, limit - offset), offset);
  if (bytesRead < 8) return null;
  let size = header.readUInt32BE(0);
  const type = header.toString('ascii', 4, 8);
  let headerSize = 8;
  if (size === 1) {
    if (bytesRead < 16) return null;
    size = Number(header.readBigUInt64BE(8));
    headerSize = 16;
  } else if (size === 0) {
    size = limit - offset;
  }
  if (!Number.isFinite(size) || size < headerSize || offset + size > limit) {
    return { error: `malformed MP4 box "${type}" at offset ${offset}` };
  }
  return { type, size, headerSize };
}

function readMvhdDuration(fd, moovPayloadStart, moovEnd) {
  let offset = moovPayloadStart;
  while (offset + 8 <= moovEnd) {
    const box = readMp4BoxHeader(fd, offset, moovEnd);
    if (!box || box.error) return null;
    if (box.type === 'mvhd') {
      const payloadStart = offset + box.headerSize;
      const payloadLen = Math.min(32, box.size - box.headerSize);
      if (payloadLen < 20) return null;
      const buf = Buffer.alloc(payloadLen);
      fs.readSync(fd, buf, 0, payloadLen, payloadStart);
      const version = buf[0];
      if (version === 0 && payloadLen >= 20) {
        const timescale = buf.readUInt32BE(12);
        const duration = buf.readUInt32BE(16);
        return timescale > 0 ? duration / timescale : null;
      }
      if (version === 1 && payloadLen >= 32) {
        const timescale = buf.readUInt32BE(20);
        const duration = Number(buf.readBigUInt64BE(24));
        return timescale > 0 ? duration / timescale : null;
      }
      return null;
    }
    offset += box.size;
  }
  return null;
}

export function scanMp4Container(filePath) {
  const fileSize = fs.statSync(filePath).size;
  if (fileSize === 0) {
    return {
      size: 0,
      faststart: false,
      moovOffset: -1,
      mdatOffset: -1,
      error: 'MP4 file is empty',
    };
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    let offset = 0;
    let moovOffset = -1;
    let moovPayloadStart = -1;
    let moovEnd = -1;
    let mdatOffset = -1;
    while (offset < fileSize) {
      const box = readMp4BoxHeader(fd, offset, fileSize);
      if (!box) {
        return {
          size: fileSize,
          faststart: false,
          moovOffset,
          mdatOffset,
          error: `truncated MP4 box header at offset ${offset}`,
        };
      }
      if (box.error) {
        return { size: fileSize, faststart: false, moovOffset, mdatOffset, error: box.error };
      }
      if (box.type === 'moov' && moovOffset === -1) {
        moovOffset = offset;
        moovPayloadStart = offset + box.headerSize;
        moovEnd = offset + box.size;
      } else if (box.type === 'mdat' && mdatOffset === -1) {
        mdatOffset = offset;
      }
      offset += box.size;
    }
    const mvhdDuration = moovOffset >= 0 ? readMvhdDuration(fd, moovPayloadStart, moovEnd) : null;
    return {
      size: fileSize,
      moovOffset,
      mdatOffset,
      faststart: moovOffset >= 0 && mdatOffset >= 0 && moovOffset < mdatOffset,
      mvhdDuration,
      error: null,
    };
  } finally {
    fs.closeSync(fd);
  }
}

export function parseVttLastCueEnd(vttContent) {
  const cueRe =
    /(?:(\d{2,}):)?(\d{2}):(\d{2}\.\d{3})\s*-->\s*(?:(\d{2,}):)?(\d{2}):(\d{2}\.\d{3})/g;
  let cueCount = 0;
  let lastEndSeconds = 0;
  for (const match of vttContent.matchAll(cueRe)) {
    cueCount += 1;
    const endSeconds =
      Number(match[4] ?? 0) * 3600 + Number(match[5]) * 60 + Number.parseFloat(match[6]);
    if (endSeconds > lastEndSeconds) lastEndSeconds = endSeconds;
  }
  return cueCount > 0 ? { cueCount, lastEndSeconds } : null;
}

function probeMediaStreams(filePath) {
  try {
    const raw = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,codec_name,duration:format=duration,size',
        '-of',
        'json',
        filePath,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const parsed = JSON.parse(raw);
    return {
      available: true,
      streams: Array.isArray(parsed.streams) ? parsed.streams : [],
      format: parsed.format ?? {},
      error: null,
    };
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return { available: false, streams: [], format: {}, error: null };
    }
    return { available: true, streams: [], format: {}, error: error.message };
  }
}

export function validateExplainerMedia(videoDir, options = {}) {
  const failures = [];
  const labelPrefix = options.labelPrefix ?? 'video';
  if (!fs.existsSync(videoDir)) {
    if (options.requireExplainerVideo) {
      failures.push(`Explainer video directory is missing: ${videoDir}`);
    }
    return failures;
  }
  const mp4Files = collectFilesSync(videoDir).filter((file) =>
    file.relative.toLowerCase().endsWith('.mp4')
  );
  if (options.requireExplainerVideo && mp4Files.length === 0) {
    failures.push(`${labelPrefix}: no shipped explainer .mp4 found in ${videoDir}`);
    return failures;
  }
  for (const file of mp4Files) {
    const label = `${labelPrefix}/${file.relative}`;
    const container = scanMp4Container(file.absolute);
    if (container.error) {
      failures.push(`${label}: ${container.error}`);
      continue;
    }
    if (container.moovOffset < 0 || container.mdatOffset < 0) {
      failures.push(`${label}: missing required moov or mdat top-level MP4 atom`);
    } else if (!container.faststart) {
      failures.push(
        `${label}: MP4 is not faststart (moov at ${container.moovOffset} after mdat at ${container.mdatOffset}); remux with -movflags +faststart`
      );
    }

    let mediaDuration = container.mvhdDuration;
    const probe = probeMediaStreams(file.absolute);
    if (probe.available) {
      if (probe.error) {
        failures.push(`${label}: ffprobe failed (${probe.error})`);
      } else {
        const videoStream = probe.streams.find((stream) => stream.codec_type === 'video');
        const audioStream = probe.streams.find((stream) => stream.codec_type === 'audio');
        if (!videoStream || !VALID_VIDEO_CODECS.has(videoStream.codec_name)) {
          failures.push(
            `${label}: expected h264/av1/vp9 video stream, found ${videoStream?.codec_name ?? 'none'}`
          );
        }
        if (!audioStream || !VALID_AUDIO_CODECS.has(audioStream.codec_name)) {
          failures.push(
            `${label}: expected aac/opus audio stream, found ${audioStream?.codec_name ?? 'none'}`
          );
        }
        const videoDuration = Number.parseFloat(videoStream?.duration ?? '');
        const audioDuration = Number.parseFloat(audioStream?.duration ?? '');
        const formatDuration = Number.parseFloat(probe.format?.duration ?? '');
        if (Number.isFinite(formatDuration) && formatDuration > 0) {
          mediaDuration = formatDuration;
        } else if (Number.isFinite(videoDuration) && videoDuration > 0) {
          mediaDuration = videoDuration;
        }
        if (
          Number.isFinite(videoDuration) &&
          Number.isFinite(audioDuration) &&
          Math.abs(videoDuration - audioDuration) > MAX_AV_DURATION_DELTA_SECONDS
        ) {
          failures.push(
            `${label}: audio duration (${audioDuration.toFixed(2)}s) differs from video duration (${videoDuration.toFixed(2)}s) by more than ${MAX_AV_DURATION_DELTA_SECONDS}s`
          );
        }
      }
    }

    const vttPath = file.absolute.replace(/\.mp4$/i, '.vtt');
    if (fs.existsSync(vttPath)) {
      const vtt = parseVttLastCueEnd(fs.readFileSync(vttPath, 'utf8'));
      if (!vtt) {
        failures.push(`${label}: companion VTT has no valid timed cues`);
      } else if (Number.isFinite(mediaDuration) && mediaDuration > 0) {
        if (mediaDuration < vtt.lastEndSeconds - MAX_VTT_UNDERRUN_SECONDS) {
          failures.push(
            `${label}: MP4 duration (${mediaDuration.toFixed(2)}s) truncates companion VTT end (${vtt.lastEndSeconds.toFixed(2)}s)`
          );
        } else if (mediaDuration > vtt.lastEndSeconds + MAX_VTT_TRAILING_TAIL_SECONDS) {
          failures.push(
            `${label}: MP4 duration (${mediaDuration.toFixed(2)}s) exceeds companion VTT end (${vtt.lastEndSeconds.toFixed(2)}s) by more than ${MAX_VTT_TRAILING_TAIL_SECONDS}s`
          );
        }
      }
    }
  }
  return failures;
}

export function validateLandingAndExplainerGuards(root, options = {}) {
  const failures = [];
  const publicLandingDir = path.join(root, 'public', 'landing');
  const publicVideoDir = path.join(root, 'public', 'video');
  const distVideoDir = path.join(root, 'dist', 'video');

  if (options.requireLanding || fs.existsSync(publicLandingDir)) {
    failures.push(...validateLandingUiSmells(publicLandingDir, options));
  }
  if (options.requireExplainerVideo || fs.existsSync(publicVideoDir)) {
    failures.push(
      ...validateExplainerMedia(publicVideoDir, { ...options, labelPrefix: 'public/video' })
    );
  }
  if (fs.existsSync(distVideoDir)) {
    failures.push(
      ...validateExplainerMedia(distVideoDir, {
        ...options,
        requireExplainerVideo: false,
        labelPrefix: 'dist/video',
      })
    );
  }
  return failures;
}

export function assertLandingAndExplainerGuards(root, options = {}) {
  const failures = validateLandingAndExplainerGuards(root, options);
  if (failures.length > 0) {
    throw new Error(
      `Landing UI and explainer media guards failed:\n${failures.map((item) => `- ${item}`).join('\n')}`
    );
  }
}
