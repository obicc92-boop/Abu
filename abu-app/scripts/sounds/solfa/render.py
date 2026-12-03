# Copied to Music app/tools/soulx-singer to run (it finds the model and its code beside it there).
"""Renders singing with SoulX-Singer on this Mac's processor (no GPU): the model is loaded once, then each job.
   venv/bin/python render.py jobs.json      jobs: [{"prompt_wav", "prompt_meta", "target_meta", "out", "seed"?, "control"?}]
control: "score" (the model makes its own pitch line from the notes; the default) or "melody" (it follows the
target's f0, as sing-score.ts draws it). No automatic transposing, 32 steps as the model's own settings."""
import json, os, sys, time, random
import numpy as np
import torch

HERE = os.path.dirname(os.path.abspath(__file__))
# Where it was run from: the jobs file is found from there (the model's code needs it to work from its own folder).
START = os.getcwd()
sys.path.insert(0, os.path.join(HERE, 'repo'))
os.chdir(os.path.join(HERE, 'repo'))
from soulxsinger.utils.file_utils import load_config
from cli.inference import build_model, process

class Args: pass

def main(jobs_path):
    jobs = json.load(open(os.path.join(START, jobs_path)))
    torch.set_num_threads(os.cpu_count() or 6)
    config = load_config('soulxsinger/config/soulxsinger.yaml')
    if os.environ.get('STEPS'):
        config.infer.n_steps = int(os.environ['STEPS'])
    t = time.time()
    model = build_model(os.path.join(HERE, 'models', 'model.pt'), config, device='cpu')
    print(f'model loaded in {time.time() - t:.0f}s', flush=True)
    for job in jobs:
        t = time.time()
        seed = int(job.get('seed', 12306))
        torch.manual_seed(seed); np.random.seed(seed); random.seed(seed)
        a = Args()
        a.device = 'cpu'
        a.prompt_wav_path = job['prompt_wav']
        a.prompt_metadata_path = job['prompt_meta']
        a.target_metadata_path = job['target_meta']
        a.phoneset_path = 'soulxsinger/utils/phoneme/phone_set.json'
        a.save_dir = os.path.dirname(os.path.abspath(job['out']))
        a.auto_shift = False
        a.pitch_shift = 0
        a.control = job.get('control', 'score')
        a.use_fp16 = False
        process(a, config, model)
        os.replace(os.path.join(a.save_dir, 'generated.wav'), job['out'])
        print(f"{job['out']} in {time.time() - t:.0f}s", flush=True)

if __name__ == '__main__':
    main(sys.argv[1])
