#!/usr/bin/env python3
"""Reproducible MillOS explainer audio synthesis, mixing, and audio-bound VTT pipeline.

Credentials are read transiently from macOS Keychain into memory and never logged or written.
"""
import argparse
import base64
import hashlib
import json
import pathlib
import re
import runpy
import subprocess
import sys
import time
import wave

import requests

ROOT = pathlib.Path(__file__).resolve().parent
publish_metadata = runpy.run_path(str(ROOT.parents[1] / "scripts" / "metadata_snapshot.py"))["publish_metadata"]
SCRATCH = pathlib.Path('/Users/nellwatson/.gemini/antigravity/brain/ba1644bf-e677-44de-96ba-99556dad50a9/scratch/millos-explainer')
SCRATCH.mkdir(parents=True, exist_ok=True)
API = 'https://openrouter.ai/api/v1'
FFMPEG = '/opt/homebrew/bin/ffmpeg'
FFPROBE = '/opt/homebrew/bin/ffprobe'
RATE = 48000
NARRATION_OFFSET_S = 2.0
OUTRO_TAIL_S = 3.5


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def write_json(path: pathlib.Path, obj) -> None:
    publish_metadata(path, json.dumps(obj, indent=2) + '\n')


def get_openrouter_key() -> str:
    for svc, acct in [
        ('openrouter', 'api-key'),
        ('OPENROUTER_API_KEY', 'nellwatson'),
        ('aiguardians-openrouter', 'api-key'),
    ]:
        for cmd in (
            ['security', 'find-generic-password', '-s', svc, '-a', acct, '-w'],
            ['security', 'find-generic-password', '-s', svc, '-w'],
        ):
            p = subprocess.run(cmd, capture_output=True, text=True)
            if p.returncode == 0 and p.stdout.strip():
                return p.stdout.strip()
    raise RuntimeError('OpenRouter API key not found in macOS Keychain')


def make_session() -> requests.Session:
    s = requests.Session()
    s.headers.update({'Authorization': 'Bearer ' + get_openrouter_key()})
    return s


def generation_cost(s: requests.Session, gid: str | None):
    if not gid:
        return None
    r = s.get(API + '/generation', params={'id': gid}, timeout=30)
    if r.ok:
        d = r.json()
        safe_id = re.sub(r'[^a-zA-Z0-9_-]', '_', gid)
        write_json(SCRATCH / f'{safe_id}.generation.json', d)
        return d.get('data', {}).get('total_cost')
    return None


def probe_duration(path: pathlib.Path) -> float:
    out = subprocess.check_output(
        [FFPROBE, '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', str(path)],
        text=True,
    ).strip()
    return float(out)


def synthesize_narration(s: requests.Session) -> None:
    wav_path = SCRATCH / 'narration.wav'
    receipt_path = SCRATCH / 'narration.receipt.json'
    text = (ROOT / 'narration.txt').read_text(encoding='utf-8').strip()
    script_hash = sha256_bytes(text.encode('utf-8'))

    if wav_path.exists() and receipt_path.exists():
        prev = json.loads(receipt_path.read_text(encoding='utf-8'))
        if prev.get('script_sha256') == script_hash:
            print(f'Narration already generated ({prev["duration"]:.2f}s, cost={prev.get("cost_usd")})', flush=True)
            return

    style = (
        'Narrate like a thoughtful engineering documentary host in clear, warm British English. '
        'Fluent connected sentences, genuine curiosity and craft pride, steady unhurried cadence around 155 words per minute, '
        'with natural breathing pauses between paragraphs. Slight wonder in the opening, crisp clarity when describing the four production zones '
        'and SCADA telemetry, warm humane emphasis for the bilateral workplace laboratory, and a calm inviting close. '
        'Explain rather than advertise. Read every single word of the input verbatim with no extra words and no spoken directions.'
    )
    payload = {
        'model': 'google/gemini-3.8-flash-tts',
        'input': text,
        'voice': 'Charon',
        'response_format': 'pcm',
        'provider': {
            'options': {
                'google-ai-studio': {
                    'speech_metadata': {'style': style},
                }
            }
        },
    }
    print('Requesting narration synthesis from google/gemini-3.8-flash-tts (voice Charon)...', flush=True)
    r = s.post(API + '/audio/speech', json=payload, timeout=(30, 600))
    if not r.ok:
        raise RuntimeError(f'TTS HTTP {r.status_code}: {r.text[:800]}')

    ct = r.headers.get('content-type', '')
    gid = r.headers.get('x-generation-id')
    if 'pcm' not in ct.lower():
        raise RuntimeError(f'Expected PCM audio response, received content-type: {ct}')

    rate_m = re.search(r'rate=(\d+)', ct)
    ch_m = re.search(r'channels=(\d+)', ct)
    rate = int(rate_m.group(1)) if rate_m else 24000
    channels = int(ch_m.group(1)) if ch_m else 1

    (SCRATCH / 'narration.raw').write_bytes(r.content)
    with wave.open(str(wav_path), 'wb') as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(r.content)

    dur = len(r.content) / (rate * channels * 2)
    cost = generation_cost(s, gid)
    receipt = {
        'model': payload['model'],
        'voice': payload['voice'],
        'content_type': ct,
        'generation_id': gid,
        'cost_usd': cost,
        'raw_sha256': sha256_bytes(r.content),
        'wav_sha256': sha256_bytes(wav_path.read_bytes()),
        'format': 'signed 16-bit little-endian PCM',
        'rate': rate,
        'channels': channels,
        'duration': dur,
        'script_sha256': script_hash,
        'style': style,
    }
    write_json(receipt_path, receipt)
    print(f'Narration generated: {dur:.2f}s ({len(r.content)} bytes, cost={cost})', flush=True)


def synthesize_music(s: requests.Session) -> None:
    mp3_path = SCRATCH / 'music.mp3'
    receipt_path = SCRATCH / 'music.receipt.json'
    if mp3_path.exists() and receipt_path.exists() and mp3_path.stat().st_size > 10000:
        dur = probe_duration(mp3_path)
        print(f'Instrumental score already generated ({dur:.2f}s)', flush=True)
        return

    prompt = (
        'Compose a continuous three-minute-twenty-second instrumental documentary score for a serene, modern '
        'industrial engineering film about a glass-walled 3D grain mill set in a sunlit valley. '
        'Instrumental only: absolutely no vocals, no singing, no humming, no spoken words, no choir. '
        'Warm acoustic felt piano, delicate wooden marimba arpeggios evoking rhythmic machinery and flowing grain, '
        'warm restrained cello and chamber strings, and a gentle organic brushed pulse at 86 BPM. '
        'Midnight maritime atmosphere with warm harvest-gold sunlight highlights. '
        'Curious, welcoming opening, crisp rhythmic middle for industrial precision, warm humane reflective passage, '
        'and a calmly luminous ending resolving on a warm major piano chord. '
        'Keep the midrange sparse and airy so a British documentary narrator stays effortlessly clear. '
        'No heavy drums, no trailer booms, no brass blasts. Instrumental music only.'
    )
    payload = {
        'model': 'google/lyria-3-pro-preview',
        'messages': [{'role': 'user', 'content': prompt}],
        'modalities': ['text', 'audio'],
        'audio': {'format': 'mp3'},
        'stream': True,
    }
    print('Requesting instrumental score from google/lyria-3-pro-preview...', flush=True)
    r = s.post(API + '/chat/completions', json=payload, stream=True, timeout=(30, 600))
    if not r.ok:
        raise RuntimeError(f'Music HTTP {r.status_code}: {r.text[:800]}')

    chunks = []
    usage = None
    gid = None
    for line in r.iter_lines():
        if not line.startswith(b'data: '):
            continue
        if line == b'data: [DONE]':
            break
        d = json.loads(line[6:])
        gid = d.get('id', gid)
        usage = d.get('usage', usage)
        if d.get('error'):
            raise RuntimeError(json.dumps(d['error']))
        for ch in d.get('choices', []):
            audio = ch.get('delta', {}).get('audio', {})
            b64 = audio.get('data')
            if b64:
                chunks.append(base64.b64decode(b64))

    raw = b''.join(chunks)
    if not raw:
        raise RuntimeError('No music audio bytes received from Lyria')
    mp3_path.write_bytes(raw)
    dur = probe_duration(mp3_path)
    cost = usage.get('cost') if isinstance(usage, dict) else generation_cost(s, gid)
    write_json(
        receipt_path,
        {
            'model': payload['model'],
            'generation_id': gid,
            'usage': usage,
            'cost_usd': cost,
            'bytes': len(raw),
            'duration': dur,
            'sha256': sha256_bytes(raw),
            'prompt': prompt,
        },
    )
    print(f'Instrumental score generated: {dur:.2f}s ({len(raw)} bytes, cost={cost})', flush=True)


def run_ffmpeg(args: list[str]) -> str:
    p = subprocess.run([FFMPEG, '-hide_banner', '-nostdin', '-nostats', *args], capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(p.stderr)
    return p.stderr


def normalize_track(source: pathlib.Path, output: pathlib.Path, pre: str, target_i: float, target_tp: float, samples: int):
    spec = f'I={target_i}:TP={target_tp}:LRA=8'
    log = run_ffmpeg(['-i', str(source), '-af', f'{pre},loudnorm={spec}:print_format=json', '-f', 'null', '-'])
    stats = json.JSONDecoder().raw_decode(log[log.rfind('{'):])[0]
    params = ':'.join(
        f'{k}={stats[v]}'
        for k, v in [
            ('measured_I', 'input_i'),
            ('measured_TP', 'input_tp'),
            ('measured_LRA', 'input_lra'),
            ('measured_thresh', 'input_thresh'),
            ('offset', 'target_offset'),
        ]
    )
    filters = (
        f'{pre},loudnorm={spec}:{params}:linear=true,'
        f'aresample={RATE},apad=whole_len={samples},atrim=end_sample={samples},asetpts=N/SR/TB'
    )
    run_ffmpeg(['-y', '-i', str(source), '-af', filters, '-ar', str(RATE), '-ac', '2', '-c:a', 'pcm_s24le', str(output)])
    return stats


def mix_audio() -> None:
    narr_wav = SCRATCH / 'narration.wav'
    music_mp3 = SCRATCH / 'music.mp3'
    narr_dur = probe_duration(narr_wav)
    music_dur = probe_duration(music_mp3)

    # Round total duration cleanly to an exact 30fps frame boundary.
    raw_total = NARRATION_OFFSET_S + narr_dur + OUTRO_TAIL_S
    total_frames = int(round(raw_total * 30.0))
    total_dur = total_frames / 30.0
    total_samples = int(round(total_dur * RATE))
    narr_samples = int(round((narr_dur + 0.5) * RATE))
    offset_samples = int(round(NARRATION_OFFSET_S * RATE))

    # Build a smooth music bed that spans total_dur (looping cleanly with crossfade only if needed, plus fade-in/out).
    bed_wav = SCRATCH / 'music-bed.wav'
    fade_out_start = max(0.0, total_dur - 3.2)
    if music_dur >= total_dur + 0.5:
        run_ffmpeg([
            '-y', '-i', str(music_mp3),
            '-af', f'aresample={RATE},atrim=duration={total_dur:.4f},afade=t=in:st=0:d=1.4,afade=t=out:st={fade_out_start:.4f}:d=3.2,asetpts=N/SR/TB',
            '-ar', str(RATE), '-ac', '2', '-c:a', 'pcm_s24le', str(bed_wav),
        ])
    else:
        # Crossfade two copies seamlessly to cover total_dur without any harsh seam.
        xfade = min(6.0, music_dur * 0.2)
        run_ffmpeg([
            '-y', '-i', str(music_mp3), '-i', str(music_mp3),
            '-filter_complex',
            f'[0:a][1:a]acrossfade=d={xfade:.2f}:c1=tri:c2=tri,'
            f'aresample={RATE},atrim=duration={total_dur:.4f},afade=t=in:st=0:d=1.4,afade=t=out:st={fade_out_start:.4f}:d=3.2,asetpts=N/SR/TB[out]',
            '-map', '[out]', '-ar', str(RATE), '-ac', '2', '-c:a', 'pcm_s24le', str(bed_wav),
        ])

    voice_stats = normalize_track(
        narr_wav,
        SCRATCH / 'normalized-voice.wav',
        f'aresample={RATE},pan=stereo|c0=c0|c1=c0',
        -17.0,
        -2.0,
        narr_samples,
    )
    bed_stats = normalize_track(
        bed_wav,
        SCRATCH / 'normalized-music.wav',
        'equalizer=f=1800:t=o:w=2:g=-3',
        -28.0,
        -7.0,
        total_samples,
    )

    final_wav = SCRATCH / 'final-audio.wav'
    fc = (
        f'[0:a]adelay={offset_samples}S|{offset_samples}S,apad=whole_len={total_samples},'
        f'atrim=end_sample={total_samples},asetpts=N/SR/TB,asplit=2[v][key];'
        '[1:a][key]sidechaincompress=threshold=0.025:ratio=6:attack=60:release=900:makeup=1[duck];'
        f'[v][duck]amix=inputs=2:duration=longest:normalize=0,'
        f'alimiter=limit=0.891:level=false:latency=true,'
        f'apad=whole_len={total_samples},atrim=end_sample={total_samples},asetpts=N/SR/TB[out]'
    )
    run_ffmpeg([
        '-y',
        '-i', str(SCRATCH / 'normalized-voice.wav'),
        '-i', str(SCRATCH / 'normalized-music.wav'),
        '-filter_complex', fc,
        '-map', '[out]', '-ar', str(RATE), '-ac', '2', '-c:a', 'pcm_s24le', str(final_wav),
    ])

    # Measure final integrated loudness & true peak via loudnorm pass
    meas_log = run_ffmpeg(['-i', str(final_wav), '-af', 'loudnorm=I=-16:TP=-1.5:LRA=8:print_format=json', '-f', 'null', '-'])
    final_loudness = json.JSONDecoder().raw_decode(meas_log[meas_log.rfind('{'):])[0]

    manifest = {
        'duration': total_dur,
        'total_frames_30fps': total_frames,
        'samples': total_samples,
        'sample_rate': RATE,
        'narration_duration': narr_dur,
        'music_source_duration': music_dur,
        'narration_offset_seconds': NARRATION_OFFSET_S,
        'narration_offset_samples': offset_samples,
        'voice_normalization': voice_stats,
        'music_normalization': bed_stats,
        'final_loudness': final_loudness,
        'sha256': {
            n: sha256_bytes((SCRATCH / n).read_bytes())
            for n in ['narration.wav', 'music.mp3', 'music-bed.wav', 'normalized-voice.wav', 'normalized-music.wav', 'final-audio.wav']
        },
    }
    write_json(SCRATCH / 'audio-mix-manifest.json', manifest)
    write_json(ROOT / 'audio-mix-manifest.json', manifest)
    print(
        f'Mixed final-audio.wav: {total_dur:.3f}s ({total_frames} frames @ 30fps), '
        f'I={final_loudness["input_i"]} LUFS, TP={final_loudness["input_tp"]} dBTP',
        flush=True,
    )


def format_vtt_ts(sec: float) -> str:
    sec = max(0.0, sec)
    ms = int(round(sec * 1000))
    h = ms // 3600000
    m = (ms % 3600000) // 60000
    s = (ms % 60000) // 1000
    rem = ms % 1000
    return f'{h:02d}:{m:02d}:{s:02d}.{rem:03d}'


def align_and_build_vtt(s: requests.Session) -> None:
    asr_path = SCRATCH / 'narration-asr.json'
    narr_wav = SCRATCH / 'narration.wav'
    narr_mp3 = SCRATCH / 'narration-for-asr.mp3'

    if not asr_path.exists():
        # Compress clean narration to 128k MP3 for fast OpenRouter Whisper-1 transcription
        run_ffmpeg(['-y', '-i', str(narr_wav), '-ar', '24000', '-ac', '1', '-b:a', '96k', str(narr_mp3)])
        raw = narr_mp3.read_bytes()
        payload = {
            'model': 'openai/whisper-1',
            'input_audio': {
                'data': base64.b64encode(raw).decode('ascii'),
                'format': 'mp3',
            },
            'language': 'en',
            'response_format': 'verbose_json',
            'timestamp_granularities': ['word', 'segment'],
        }
        print('Running measured word-level ASR alignment via openai/whisper-1...', flush=True)
        r = s.post(API + '/audio/transcriptions', json=payload, timeout=(30, 300))
        if not r.ok:
            raise RuntimeError(f'ASR HTTP {r.status_code}: {r.text[:800]}')
        d = r.json()
        write_json(asr_path, d)
        gid = r.headers.get('x-generation-id')
        cost = (d.get('usage') or {}).get('cost') or generation_cost(s, gid)
        print(f'ASR aligned {len(d.get("words", []))} words (cost={cost})', flush=True)
    else:
        d = json.loads(asr_path.read_text(encoding='utf-8'))
        print(f'Using cached ASR alignment ({len(d.get("words", []))} words)', flush=True)

    words = d.get('words', [])
    if not words:
        raise RuntimeError('No measured word timings returned by ASR')

    mix_manifest = json.loads((SCRATCH / 'audio-mix-manifest.json').read_text(encoding='utf-8'))
    offset = float(mix_manifest['narration_offset_seconds'])
    total_dur = float(mix_manifest['duration'])

    # Reconcile recognized text against approved script and group measured word timings into crisp readable VTT cues.
    script_text = (ROOT / 'narration.txt').read_text(encoding='utf-8').strip()
    paragraphs = [p.strip() for p in re.split(r'\n\s*\n', script_text) if p.strip()]

    # Build normalized token stream from approved script for paragraph boundary matching
    def norm_tok(w: str) -> str:
        return re.sub(r'[^a-z0-9]+', '', w.lower())

    asr_words = [
        {
            'word': w['word'].strip(),
            'norm': norm_tok(w['word']),
            'start': float(w['start']) + offset,
            'end': float(w['end']) + offset,
        }
        for w in words
        if w.get('word', '').strip()
    ]

    # Locate paragraph start times in the measured ASR word stream using fuzzy anchor matching
    chapter_anchors = [
        ('01-opening', ['working', 'grain', 'mill']),
        ('02-zones', ['follow', 'flow', 'raw', 'storage']),
        ('03-dispatch', ['every', 'shift', 'connects', 'commercial']),
        ('04-scada', ['beneath', 'factory', 'floor', 'sits']),
        ('05-partner', ['working', 'alongside', 'you']),
        ('06-workplace', ['also', 'houses', 'local', 'workplace']),
        ('07-firstperson', ['any', 'moment', 'step', 'out']),
        ('08-architecture', ['engineered', 'with', 'react']),
        ('09-closing', ['step', 'onto', 'milling', 'floor']),
    ]

    chapters = []
    search_from = 0
    for cid, anchor in chapter_anchors:
        best_idx = search_from
        best_score = -1
        for i in range(search_from, max(search_from + 1, len(asr_words) - len(anchor))):
            window = [asr_words[j]['norm'] for j in range(i, min(len(asr_words), i + len(anchor) + 4))]
            score = sum(1 for a in anchor if a in window)
            if score > best_score:
                best_score = score
                best_idx = i
                if score == len(anchor):
                    break
        t_start = asr_words[best_idx]['start'] if cid != '01-opening' else 0.0
        chapters.append({'id': cid, 'start': round(t_start, 3), 'word_index': best_idx, 'matched': best_score})
        search_from = best_idx + 3

    for i in range(len(chapters)):
        chapters[i]['end'] = round(chapters[i + 1]['start'] if i + 1 < len(chapters) else total_dur, 3)

    write_json(SCRATCH / 'chapters.json', {'duration': total_dur, 'total_frames': mix_manifest['total_frames_30fps'], 'chapters': chapters})
    write_json(ROOT / 'chapters.json', {'duration': total_dur, 'total_frames': mix_manifest['total_frames_30fps'], 'chapters': chapters})

    # Build readable phrase-level VTT cues directly from Whisper segments (using measured word start/end bounds)
    # and clean up any ASR spelling quirks for product proper nouns (MillOS, ISA-18.2, R.M., WebGPU, Semco, Mondragon, millos.net).
    def polish_caption_text(s_txt: str) -> str:
        s_txt = re.sub(r'\bMill\s*OS\b', 'MillOS', s_txt, flags=re.I)
        s_txt = re.sub(r'\bMilos\b', 'MillOS', s_txt, flags=re.I)
        s_txt = re.sub(r'\bmill\s+o\s+s\s+dot\s+net\b', 'millos.net', s_txt, flags=re.I)
        s_txt = re.sub(r'\bmillos\s+dot\s+net\b', 'millos.net', s_txt, flags=re.I)
        s_txt = re.sub(r'\bISA\s*18\.2\b', 'ISA-18.2', s_txt, flags=re.I)
        s_txt = re.sub(r'\bRM\s*101\b', 'R.M. 101', s_txt)
        s_txt = re.sub(r'\bWeb\s*GPU\b', 'WebGPU', s_txt, flags=re.I)
        s_txt = re.sub(r'\bThree\.js\b', 'Three.js', s_txt, flags=re.I)
        s_txt = re.sub(r'\bThree\s+JS\b', 'Three.js', s_txt, flags=re.I)
        s_txt = re.sub(r'\s+', ' ', s_txt).strip()
        return s_txt

    # Group measured words into balanced 2-line captions (<= 42 chars/line, max ~78 chars/cue, break on punctuation/pauses)
    cues = []
    cur = []
    for idx, w in enumerate(asr_words):
        cur.append(w)
        joined = polish_caption_text(' '.join(x['word'] for x in cur))
        next_gap = (asr_words[idx + 1]['start'] - w['end']) if idx + 1 < len(asr_words) else 9.9
        ends_sentence = bool(re.search(r'[.?!:;]$', w['word']))
        ends_clause = bool(re.search(r'[,]$', w['word'])) and len(joined) >= 36
        too_long = len(joined) >= 70 or (w['end'] - cur[0]['start']) >= 4.6
        if ends_sentence or ends_clause or next_gap >= 0.48 or too_long or idx == len(asr_words) - 1:
            # Wrap cleanly into <= 2 balanced lines
            text_out = joined
            if len(text_out) > 42:
                mid = len(text_out) // 2
                spaces = [m.start() for m in re.finditer(r' ', text_out)]
                if spaces:
                    split_at = min(spaces, key=lambda pos: abs(pos - mid))
                    text_out = text_out[:split_at] + '\n' + text_out[split_at + 1:]
            cues.append({
                'start': max(0.0, cur[0]['start'] - 0.04),
                'end': min(total_dur - 0.05, w['end'] + 0.14),
                'text': text_out,
            })
            cur = []

    # Ensure strictly monotonic non-overlapping positive-duration cues
    for i in range(len(cues) - 1):
        if cues[i]['end'] > cues[i + 1]['start'] - 0.02:
            cues[i]['end'] = max(cues[i]['start'] + 0.25, cues[i + 1]['start'] - 0.02)

    vtt_lines = ['WEBVTT', '']
    for i, c in enumerate(cues, 1):
        vtt_lines.append(str(i))
        vtt_lines.append(f"{format_vtt_ts(c['start'])} --> {format_vtt_ts(c['end'])}")
        vtt_lines.append(c['text'])
        vtt_lines.append('')

    vtt_content = '\n'.join(vtt_lines)
    vtt_pub = pathlib.Path('/Users/nellwatson/Documents/GitHub/MillOS/public/video/millos-explainer.vtt')
    vtt_pub.parent.mkdir(parents=True, exist_ok=True)
    vtt_pub.write_text(vtt_content, encoding='utf-8')

    receipt = {
        'audio_analyzed': str(narr_wav),
        'narration_wav_sha256': mix_manifest['sha256']['narration.wav'],
        'final_audio_wav_sha256': mix_manifest['sha256']['final-audio.wav'],
        'narration_offset_seconds': offset,
        'duration_seconds': total_dur,
        'asr_model': 'openai/whisper-1',
        'measured_word_count': len(asr_words),
        'cue_count': len(cues),
        'vtt_path': 'public/video/millos-explainer.vtt',
        'vtt_sha256': sha256_bytes(vtt_content.encode('utf-8')),
        'chapters': chapters,
    }
    write_json(ROOT / 'captions-receipt.json', receipt)
    print(f'Wrote {vtt_pub} ({len(cues)} cues, {len(asr_words)} measured words)', flush=True)
    print('Chapters:', json.dumps(chapters, indent=2), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('step', choices=['all', 'narration', 'music', 'mix', 'align'])
    args = ap.parse_args()
    s = make_session() if args.step in ('all', 'narration', 'music', 'align') else None
    if args.step in ('all', 'narration'):
        synthesize_narration(s)
    if args.step in ('all', 'music'):
        synthesize_music(s)
    if args.step in ('all', 'mix'):
        mix_audio()
    if args.step in ('all', 'align'):
        align_and_build_vtt(s)


if __name__ == '__main__':
    main()
