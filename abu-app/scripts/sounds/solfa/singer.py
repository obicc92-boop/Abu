"""SolfaScores' singer: sings songs' words on this Mac for the app, one job at a time (abu-api/src/domain/singing.ts;
the owner, 3 December 2026: "you can now integrate it into the app… it has to also pass through the admin for each
change"). The singing model can't run on Cloudflare, so the songs wait there and this takes them.

Run from the singing model's folder (Music app/tools/soulx-singer, as README.md says), with its Python:
   venv/bin/python <repo>/abu-app/scripts/sounds/solfa/singer.py [--api https://solfascores.com] [--once]
It asks the API for the oldest song waiting (every minute while there's none) and for each:
 1. makes its parts' scores (sing-score.ts, bundled once with esbuild): each part's voice, and the tempo the app plays
    it at. A song it can't sing (tagged Igbo, Yoruba, Hausa, Latin or Pidgin; no words; words not English) goes back
    as failed, saying why, for the admin;
 2. sings each part twice with the model (render.py's, loaded once): from the notes (the clearest words), then along
    that pass's own pitch line, put on the notes and made to flow (refine.py);
 3. levels each part, makes it an AAC .m4a (afconvert, as the app's click-aac-24000.m4a was made), sends it, and says
    the job is done: it waits for an admin to hear it on the song's page.
Its token is SINGER_TOKEN, kept in singer-token beside the model (and as the API's secret). While it sings, the Mac is
kept from sleeping (caffeinate). About 20 minutes a part.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.request

import numpy as np
import soundfile as sf

HERE = os.getcwd()
SOLFA = os.path.dirname(os.path.abspath(__file__))
APP = os.path.abspath(os.path.join(SOLFA, '..', '..', '..'))
ESBUILD = os.path.join(APP, '..', 'abu-api', 'node_modules', '.bin', 'esbuild')
WORK = os.path.join(HERE, 'work')
VOICES = os.path.join(HERE, 'voices')
CMUDICT = os.path.join(HERE, 'cmudict.dict')
TOKEN_FILE = os.path.join(HERE, 'singer-token')
# Languages the model can't say yet: a song tagged with one isn't sung (see the top).
NOT_YET = {'igbo': 'Igbo', 'yoruba': 'Yoruba', 'hausa': 'Hausa', 'latin': 'Latin', 'pidgin': 'Pidgin'}
# Each part's level: its sung stretches' loudness, as the app's other recordings are levelled.
TARGET_DB = -20.0
PEAK = 0.95


def log(*args):
    print(time.strftime('%d-%m-%Y %H:%M:%S'), *args, flush=True)


class Api:
    def __init__(self, base, token):
        self.base = base.rstrip('/') + '/api'
        self.token = token

    def call(self, method, path, body=None, content_type='application/json'):
        data = body if isinstance(body, (bytes, bytearray)) else (json.dumps(body).encode() if body is not None else None)
        headers = {'authorization': 'Bearer ' + self.token, 'user-agent': 'solfascores-singer'}
        if data is not None:
            headers['content-type'] = content_type
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        with urllib.request.urlopen(req, timeout=300) as r:
            raw = r.read()
            return json.loads(raw) if r.status != 204 and raw else None


def bundle():
    """sing-score.ts, bundled with the app's code (its "@/" paths), for node."""
    out = os.path.join(WORK, 'sing-score.js')
    os.makedirs(WORK, exist_ok=True)
    subprocess.run([ESBUILD, os.path.join(SOLFA, 'sing-score.ts'), '--bundle', '--platform=node', '--format=cjs', f'--tsconfig={os.path.join(APP, "tsconfig.json")}', f'--outfile={out}', '--log-level=warning'], check=True)
    return out


def level(src, dst):
    """The part at TARGET_DB over its sung stretches (not its silences), its peaks kept under PEAK."""
    y, sr = sf.read(src, dtype='float32')
    if y.ndim > 1:
        y = y.mean(axis=1)
    hop = sr // 50
    frames = y[: len(y) // hop * hop].reshape(-1, hop)
    rms = np.sqrt((frames ** 2).mean(axis=1) + 1e-12)
    sung = rms[rms > 10 ** (-45 / 20)]
    loud = 20 * np.log10(np.sqrt((sung ** 2).mean())) if len(sung) else TARGET_DB
    gain = 10 ** ((TARGET_DB - loud) / 20)
    peak = float(np.abs(y).max() or 1)
    gain = min(gain, PEAK / peak)
    sf.write(dst, y * gain, sr, subtype='PCM_16')
    return len(y) / sr


class Singer:
    def __init__(self, api):
        self.api = api
        self.score = bundle()
        sys.path.insert(0, HERE)
        import render  # the model's own runner: it works from the model's folder

        from soulxsinger.utils.file_utils import load_config

        self.render = render
        self.config = load_config('soulxsinger/config/soulxsinger.yaml')
        t = time.time()
        self.model = render.build_model(os.path.join(HERE, 'models', 'model.pt'), self.config, device='cpu')
        log(f'model loaded in {time.time() - t:.0f}s')

    def sing(self, voice, target, out, control, seed=12306):
        import random

        import torch

        torch.manual_seed(seed)
        np.random.seed(seed)
        random.seed(seed)
        a = self.render.Args()
        a.device = 'cpu'
        a.prompt_wav_path = os.path.join(VOICES, f'{voice}_voice.wav')
        a.prompt_metadata_path = os.path.join(SOLFA, f'{voice}_voice.json')
        a.target_metadata_path = target
        a.phoneset_path = 'soulxsinger/utils/phoneme/phone_set.json'
        a.save_dir = os.path.dirname(out)
        a.auto_shift = False
        a.pitch_shift = 0
        a.control = control
        a.use_fp16 = False
        self.render.process(a, self.config, self.model)
        os.replace(os.path.join(a.save_dir, 'generated.wav'), out)

    def failed(self, job, why):
        log('cannot sing', job['title'], '-', why)
        self.api.call('POST', f"/singer/{job['song_id']}/{job['job']}/failed", {'note': why})

    def job(self, job):
        song, jid = job['song_id'], job['job']
        log(f"singing {job['title']} ({song}, job {jid})")
        tags = [t.strip().lower() for t in job.get('tags', [])]
        lang = next((NOT_YET[t] for t in tags if t in NOT_YET), None)
        if lang:
            return self.failed(job, f'Its words are {lang}: the singing model sings English only for now.')
        d = os.path.join(WORK, jid)
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(os.path.join(d, 'scores'))
        with open(os.path.join(d, 'song.solfa'), 'w', encoding='utf-8') as f:
            f.write(job['solfa'])
        r = subprocess.run(['node', self.score, os.path.join(d, 'song.solfa'), CMUDICT, os.path.join(d, 'scores'), str(job['doh'])], capture_output=True, text=True)
        if r.returncode == 3:
            return self.failed(job, json.loads(r.stderr.strip().splitlines()[-1])['error'])
        if r.returncode:
            raise RuntimeError(f'The scores weren’t made: {r.stderr.strip()[-300:]}')
        meta = json.load(open(os.path.join(d, 'scores', 'meta.json')))
        sent = []
        for p in meta['parts']:
            part, voice = p['part'], p['voice']
            t = time.time()
            score = os.path.join(d, 'scores', p['file'])
            first, line, last = (os.path.join(d, f'{part}{x}') for x in ('-score.wav', '-line.json', '.wav'))
            self.sing(voice, score, first, 'score')
            subprocess.run([sys.executable, os.path.join(SOLFA, 'refine.py'), score, first, line], check=True, capture_output=True)
            self.sing(voice, line, last, 'melody')
            levelled, m4a = os.path.join(d, f'{part}-level.wav'), os.path.join(d, f'{part}.m4a')
            seconds = level(last, levelled)
            subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000', levelled, m4a], check=True)
            with open(m4a, 'rb') as f:
                up = self.api.call('PUT', f'/singer/{song}/{jid}/{part}', f.read(), 'audio/mp4')
            sent.append({'part': part, 'key': up['key'], 'bytes': up['bytes'], 'seconds': round(seconds, 2)})
            log(f'  {part} ({voice}) sung and sent in {(time.time() - t) / 60:.1f} min')
        r = self.api.call('POST', f'/singer/{song}/{jid}/done', {'tempo': meta['tempo'], 'lead_in': meta['lead_in'], 'parts': sent})
        log('  done' + (': the music changed meanwhile, so it’s queued again' if r and r.get('stale') else ': waiting for an admin'))
        shutil.rmtree(d, ignore_errors=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--api', default='https://solfascores.com')
    ap.add_argument('--once', action='store_true', help='sing what is waiting, then stop')
    args = ap.parse_args()
    # SINGER_TOKEN in the environment (a test against `wrangler dev`), else the real one kept here.
    token = os.environ.get('SINGER_TOKEN') or open(TOKEN_FILE).read().strip()
    api = Api(args.api, token)
    singer = Singer(api)
    log('waiting for songs to sing from', args.api)
    while True:
        try:
            job = api.call('GET', '/singer/next')
        except Exception as e:  # the connection, or the API down: try again in a minute
            log('could not ask for a song:', e)
            job = None
            if args.once:
                break
        if not job:
            if args.once:
                break
            time.sleep(60)
            continue
        awake = subprocess.Popen(['caffeinate', '-i', '-w', str(os.getpid())])
        try:
            singer.job(job)
        except urllib.error.HTTPError as e:
            log(f"  stopped: {e.code} {e.read()[:200]!r}" + (' (no longer the job: the song changed or was asked again)' if e.code == 409 else ''))
        except Exception as e:
            traceback.print_exc()
            try:
                singer.failed(job, f'Something went wrong singing it on the Mac ({str(e)[:150]}). Try again.')
            except Exception:
                pass
        finally:
            awake.terminate()


if __name__ == '__main__':
    main()
