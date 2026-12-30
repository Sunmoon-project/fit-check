"""3D 옷 그림을 FLUX.2 klein 4B 로 사진처럼 바꾼다 (Modal A10, 1회용). HF 토큰·Secret·Volume 없음.
python -m modal run klein_app.py --plan one|p1a-base|p1a-sizes|rest-base|rest-sizes [--setting S1]
"""
import io, json, os, sys, time
from pathlib import Path
import modal
MODEL = "black-forest-labs/FLUX.2-klein-4B"
REV = "e7b7dc27f91deacad38e78976d1f2b499d76a294"  # Apache-2.0
CPU, MEM_MIB = 2.0, 20480
WHO = {"p1": "man", "p2": "woman"}
CLOTH = {"A": ("blue", "slim dark charcoal grey trousers"), "B": ("beige", "straight dark charcoal grey trousers")}
def prompt(c):
    col, pants = CLOTH[c[2]]
    return (f"Turn this 3D render into a real full-body studio photograph of a real {WHO[c[:2]]} with very short cropped hair, "
            f"wearing a plain {col} short-sleeved cotton t-shirt and {pants}, barefoot, standing in front of a plain light grey studio wall. "
            "Real human skin with natural texture, real woven cotton fabric with fine wrinkles, stitched hems and a ribbed crew neckline, "
            "soft natural studio light, soft shadow under the feet, shot on a full-frame camera. "
            "Keep the framing, pose, body shape, face direction, hands and camera exactly as they are. "
            "Keep the garment's size and silhouette exactly as they are: the bottom hem stays at exactly the same height, "
            "the sleeves end at exactly the same place, the same width.")
def bake():
    """이미지를 만들 때(CPU) 가중치를 받고, 한 번 읽어 봐서 버전 문제를 GPU 를 켜기 전에 찾는다."""
    import torch
    from diffusers import Flux2KleinInpaintPipeline, Flux2KleinPipeline
    from huggingface_hub import snapshot_download

    p = snapshot_download(MODEL, revision=REV, ignore_patterns=["flux-2-klein-4b.safetensors", "*.jpg"])
    pipe = Flux2KleinPipeline.from_pretrained(p, torch_dtype=torch.bfloat16)
    Flux2KleinInpaintPipeline(**pipe.components)
    print("bake ok", p)
image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install("torch", "torchvision", "diffusers==0.43.0", "transformers", "accelerate", "safetensors", "pillow", "numpy")
    .run_function(bake, cpu=4.0, memory=32768, timeout=1800)
)
app = modal.App("fitcheck-garment3d-klein", image=image)
@app.function(gpu="A10", cpu=CPU, memory=MEM_MIB, timeout=600, scaledown_window=2, max_containers=1, retries=0)
def refine(jobs):
    t0 = time.time()
    import diffusers, torch
    from diffusers import Flux2KleinInpaintPipeline, Flux2KleinPipeline
    from huggingface_hub import snapshot_download
    from PIL import Image
    path = snapshot_download(MODEL, revision=REV, local_files_only=True, ignore_patterns=["flux-2-klein-4b.safetensors", "*.jpg"])
    edit = Flux2KleinPipeline.from_pretrained(path, torch_dtype=torch.bfloat16).to("cuda")
    inpaint = Flux2KleinInpaintPipeline(**edit.components); load = time.time()-t0; out = []
    for j in jobs:
        t = time.time(); img = Image.open(io.BytesIO(j["image"])).convert("RGB")
        kw = dict(prompt=j["prompt"], guidance_scale=1.0, num_inference_steps=4, generator=torch.Generator("cuda").manual_seed(j["seed"]))
        if j["mode"] == "edit": r = edit(image=img, width=img.width, height=img.height, **kw).images[0]
        else: r = inpaint(image=img, mask_image=Image.open(io.BytesIO(j["mask"])).convert("L"), strength=j["strength"], **kw).images[0]
        b = io.BytesIO(); r.save(b, "PNG"); out.append(dict(key=j["key"], png=b.getvalue(), seconds=round(time.time()-t, 2)))
    return out, dict(gpu=torch.cuda.get_device_name(0), load_seconds=round(load, 1), function_seconds=round(time.time()-t0, 1), started=t0, torch=str(torch.__version__), diffusers=diffusers.__version__)
@app.local_entrypoint()
def main(plan: str, setting: str = ""):
    sys.path.insert(0, str(Path(__file__).parent))
    import numpy as np
    from PIL import Image
    from measure import OUT, SRC, LENS, SLV, rgb
    from prep import init, region, paste, save
    png = lambda a: (lambda b: (Image.fromarray(np.uint8(np.round(a))).save(b, "PNG"), b.getvalue())[1])(io.BytesIO())
    led = OUT/"runs.json"; runs = json.loads(led.read_text(encoding="utf-8")) if led.exists() else []
    spent = sum(r["cost_estimate_usd"] for r in runs); assert spent < float(os.environ['COST_LIMIT_USD']), f"누적 추정 {spent}"
    ST = {"S1": ("edit", None, .75), "S2": ("edit", None, .5), "S3": ("inpaint", .75, .75)}
    def base_dir(s): return OUT/"klein"/("S1" if s == "S2" else s)
    def bjob(s, c):
        m, st, _ = ST[s]
        return dict(key=[s, c, "base"], image=png(rgb(SRC/f"front/{c}_base.png")), mask=png(np.full((1024, 768), 255)), mode=m, strength=st, seed=0, prompt=prompt(c))
    def sjob(s, c, l):
        a, r = init(rgb(base_dir(s)/f"{c}_base.png"), c, l); save(a, OUT/"init"/s/f"{c}_{l}.png")
        return dict(key=[s, c, l], image=png(a), mask=png(r*255), mode="inpaint", strength=ST[s][2], seed=0, prompt=prompt(c))
    O = ("p2A", "p1B", "p2B")
    if plan == "one": jobs = [bjob("S1", "p1A")]
    elif plan == "p1a-base": jobs = [bjob("S3", "p1A")]
    elif plan == "p1a-sizes": jobs = [sjob(s, "p1A", l) for s in ST for l in LENS if l != "base"]
    elif plan == "rest-base": jobs = [bjob("S1" if setting == "S2" else setting, c) for c in O]
    elif plan == "rest-sizes": jobs = [sjob(setting, c, l) for c in O for l in LENS+SLV if l != "base"]+[sjob(setting, "p1A", l) for l in SLV]
    else: raise SystemExit(plan)
    t = time.time(); res, info = refine.remote(jobs); wall = time.time()-t
    for r in res:
        s, c, l = r["key"]; a = np.asarray(Image.open(io.BytesIO(r["png"])).convert("RGB")).astype(float); assert a.shape == (1024, 768, 3), a.shape
        if l != "base": a = paste(a, rgb(base_dir(s)/f"{c}_base.png"), region(c))
        save(a, OUT/"klein"/s/f"{c}_{l}.png")
    info.update(plan=plan, setting=setting, wall_seconds=round(wall, 1), cost_estimate_usd=round(wall/3600*(0.99+CPU*0.0473+MEM_MIB/1024*0.008), 4),
                images=[dict(key=r["key"], seconds=r["seconds"]) for r in res], prompt=jobs[0]["prompt"])
    runs.append(info); led.write_text(json.dumps(runs, indent=1, ensure_ascii=False), encoding="utf-8"); print(json.dumps(info, ensure_ascii=False))
