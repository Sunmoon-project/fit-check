"""옷 가장자리만 FLUX.2 klein 4B 로 다시 그린다 (Modal A10, 1회용). HF 토큰·Secret·Volume 없음.
python -m modal run klein_app.py --plan first|rest"""
import io, json, os, time
from pathlib import Path
import modal
MODEL = "black-forest-labs/FLUX.2-klein-4B"
REV = "e7b7dc27f91deacad38e78976d1f2b499d76a294"  # Apache-2.0
CPU, MEM_MIB = 2.0, 20480
PROMPT = ("A real photograph of a person wearing a top and trousers. Repaint only the masked edges so they look like an untouched photo: "
          "clean continuous side seams and sleeve edges, the same fabric, colour, pattern and stripes continuing naturally across the edge, "
          "natural trousers just below the hem, and the same background right next to the clothes. "
          "No jagged edges, no leftover fragments, no doubled lines, no smears. "
          "Keep the hands, fingers, skin, framing, pose, lighting and film grain exactly as they are. "
          "Keep the garment's silhouette exactly as it is: the bottom hem stays at exactly the same height, the same width.")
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
app = modal.App("fitcheck-edge-repaint", image=image)
@app.function(gpu="A10", cpu=CPU, memory=MEM_MIB, timeout=400, scaledown_window=2, max_containers=1)
def repaint(jobs):
    """한 장씩 돌려준다(중간에 끊겨도 만든 그림이 남게)"""
    t0 = time.time()
    import diffusers, torch
    from diffusers import Flux2KleinInpaintPipeline
    from huggingface_hub import snapshot_download
    from PIL import Image
    path = snapshot_download(MODEL, revision=REV, local_files_only=True, ignore_patterns=["flux-2-klein-4b.safetensors", "*.jpg"])
    pipe = Flux2KleinInpaintPipeline.from_pretrained(path, torch_dtype=torch.bfloat16).to("cuda"); load = time.time()-t0
    for j in jobs:
        t = time.time(); img = Image.open(io.BytesIO(j["image"])).convert("RGB"); mask = Image.open(io.BytesIO(j["mask"])).convert("L")
        r = pipe(prompt=j["prompt"], image=img, mask_image=mask, strength=j["strength"], guidance_scale=1.0, num_inference_steps=4, generator=torch.Generator("cuda").manual_seed(0)).images[0]
        b = io.BytesIO(); r.save(b, "PNG"); yield dict(key=j["key"], png=b.getvalue(), seconds=round(time.time()-t, 2))
    yield dict(gpu=torch.cuda.get_device_name(0), load_seconds=round(load, 1), function_seconds=round(time.time()-t0, 1), torch=str(torch.__version__), diffusers=diffusers.__version__)
@app.local_entrypoint()
def main(plan: str):
    N = Path(__file__).resolve().parent.parent; led = N/"runs.json"; runs = json.loads(led.read_text(encoding="utf-8")) if led.exists() else []
    spent = sum(r["cost_estimate_usd"] for r in runs); assert spent < float(os.environ['COST_LIMIT_USD']), f"누적 추정 {spent}"
    names = [f"{k}_{c}" for k in "T04 T05 T08 T14 T21 T22 T23 T31 T32".split() for c in ("-3", "+3")]
    names = names[:1] if plan == "first" else names[1:]
    jobs = [dict(key=[s, n], strength=v, prompt=PROMPT, image=(N/f"crop/{n}.png").read_bytes(), mask=(N/f"crop/{n}_mask.png").read_bytes())
            for s, v in (("S075", .75), ("S100", 1.0)) for n in names if not (N/f"raw/{s}/{n}.png").exists()]
    assert jobs and len(jobs) <= 36
    t = time.time(); res = []; info = {}
    for r in repaint.remote_gen(jobs):
        if "png" not in r: info = r; continue
        res.append(r); p = N/"raw"/r["key"][0]/f"{r['key'][1]}.png"; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(r["png"])
    wall = time.time()-t
    info.update(plan=plan, at=time.strftime("%Y-%m-%d %H:%M:%S"), images_made=len(res), wall_seconds=round(wall, 1), cost_estimate_usd=round(wall/3600*(0.99+CPU*0.0473+MEM_MIB/1024*0.008), 4), images=[dict(key=r["key"], seconds=r["seconds"]) for r in res], prompt=PROMPT)
    runs.append(info); led.write_text(json.dumps(runs, indent=1, ensure_ascii=False), encoding="utf-8"); print(json.dumps({k: v for k, v in info.items() if k != "prompt"}, ensure_ascii=False))
