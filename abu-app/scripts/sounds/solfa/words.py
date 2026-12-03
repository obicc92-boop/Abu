"""How many of a song's words a speech recogniser (Whisper small, English, on this computer) understands in a render:
venv/bin/python words.py SONG.solfa RENDER.wav...
The words come from the sol-fa file's W lines (the first verse), never typed. Word accuracy = 1 - word error rate."""
import re, sys, os
import numpy as np, librosa, torch
from transformers import WhisperProcessor, WhisperForConditionalGeneration

# Run from the singing model's folder (as render.py is): Whisper is kept in its models folder.
CACHE = os.path.join(os.getcwd(), 'models', 'whisper')
NAME = 'openai/whisper-small.en'
proc = WhisperProcessor.from_pretrained(NAME, cache_dir=CACHE)
model = WhisperForConditionalGeneration.from_pretrained(NAME, cache_dir=CACHE).eval()
torch.set_num_threads(2)

norm = lambda s: re.findall(r"[a-z']+", s.lower().replace('-', '').replace('’', "'"))
song = open(sys.argv[1]).read()
want = norm(' '.join(l[1:].strip() for l in song.splitlines() if re.match(r'^W\s', l)))

def heard(path):
    y, _ = librosa.load(path, sr=16000)
    # Whisper hears 30 s at a time: a longer render is cut at its quietest moment near the middle.
    cuts = [0, len(y)]
    if len(y) > 16000 * 30:
        r = librosa.feature.rms(y=y, frame_length=1600, hop_length=160)[0]
        a, b = int(len(r) * 0.35), int(len(r) * 0.65)
        cuts = [0, (a + int(np.argmin(r[a:b]))) * 160, len(y)]
    out = []
    for i, j in zip(cuts, cuts[1:]):
        feats = proc(y[i:j], sampling_rate=16000, return_tensors='pt').input_features
        with torch.no_grad():
            ids = model.generate(feats, max_new_tokens=120, num_beams=5)
        out.append(proc.batch_decode(ids, skip_special_tokens=True)[0])
    return ' '.join(out)

def wer(ref, hyp):
    d = np.zeros((len(ref) + 1, len(hyp) + 1), int)
    d[:, 0] = range(len(ref) + 1); d[0, :] = range(len(hyp) + 1)
    for i in range(1, len(ref) + 1):
        for j in range(1, len(hyp) + 1):
            d[i, j] = min(d[i - 1, j] + 1, d[i, j - 1] + 1, d[i - 1, j - 1] + (ref[i - 1] != hyp[j - 1]))
    return d[-1, -1] / len(ref)

for path in sys.argv[2:]:
    text = heard(path)
    got = norm(text)
    print(f'{os.path.basename(path)}: word accuracy {100 * (1 - wer(want, got)):.0f}% ({len(got)} words heard, {len(want)} sung)')
    print('   heard:', text.strip())
