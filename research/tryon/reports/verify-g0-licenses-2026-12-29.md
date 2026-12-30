# 라이선스 목록 따로 확인 (2026-12-29)

> **공개본 안내.** 원래 글에서 개인정보와 서버 정보를 빼고 경로를 고쳤다. 숫자와 판정은 그대로다. 글에 나오는 그림·CSV·로그 파일은 저장소에 없다. 자세한 것은 [README](../README.md).

대상: `g0-licenses-2026-12-29.md`

## 판정: **합격** (단, 아래 「고칠 곳」은 반영해야 한다)

- 「써도 됨」 12개의 원문에서 **판매나 학습을 금지하는 문장은 찾지 못했다.**
- 「조건부」 SAM 2 가중치에서 **보고서에 빠진 위험**을 찾았다. 사진 읽기 부품(Hiera)의 사전 학습 가중치가 **비상업(CC BY-NC 4.0)** 으로 공개돼 있다. 금지라고 단정할 수는 없지만, 반드시 적어야 한다.
- 직접 연 주소 108개. 원문만 받아 읽었고 설치, 실행, 로그인, 가입, 결제는 하지 않았다.
- 이 문서는 원문 대조이며 법률 자문이 아니다.

---

## 1. 「써도 됨」 12개

| # | 항목 | 내가 본 원문 | 원문의 핵심 | 같음·다름 |
|---|---|---|---|---|
| 1 | klein base 4B | 모델 카드, LICENSE.md, 코드 LICENSE | "Outputs can be used for commercial purposes", LICENSE는 Apache 2.0. 금지 용도 목록은 라이선스를 바꾸지 않는다고 적음 | 같음 |
| 2 | klein 4B | 모델 카드, LICENSE.md | "Open weights available for commercial use under the Apache 2.0 license". LICENSE는 1번과 같은 파일 | 같음 |
| 3 | 글 인코더 | klein `text_encoder/config.json`, Qwen3-4B LICENSE와 카드 | `Qwen3ForCausalLM`, Apache 2.0. 카드에 자료 목록 없음 | 같음 |
| 4 | VAE | 두 klein 저장소의 `vae/config.json`, 제작사 README | 원본 이름은 `FLUX.2-dev`. README: "The autoencoder is released under Apache 2.0" | 같음 |
| 5 | DiffSynth-Studio | LICENSE, `pyproject.toml`, PyPI 2.2.5 의존 목록, klein 학습 예제, `83ded292` 소스 | Apache 2.0. 기본 설치에 `controlnet_aux`, `insightface` 없음. 둘 다 선택 설치 | 같음 (2-4번 참고) |
| 7 | diffusers 0.43.0 | LICENSE | Apache 2.0 | 같음. 「따로 받는 부분 없음」은 코드를 확인하지 않음 |
| 9 | SAM 2 코드 | LICENSE, README | 체크포인트·시연·학습 코드는 Apache 2.0, 시연 글꼴은 OFL | 같음 |
| 11 | MediaPipe Pose | LICENSE, npm 정보, 모델 카드 PDF | Apache 2.0. 동의받은 사진 3만 장, 운동 자세 8.5만 장. 후자의 동의는 적혀 있지 않음 | 같음 |
| 18 | Blender | COPYING, README, 공식 설명서 | GPL은 프로그램에만 적용되고 만든 작품에는 적용되지 않음 | 같음 |
| 20 | Poly Haven | 라이선스 페이지 | 자료는 CC0, 상업 이용 가능 | 자료 라이선스는 같음. **약관 설명이 틀림** (2-2번) |
| 21 | ambientCG | 라이선스 문서 | CC0, 상업 이용 가능 | 같음 |
| 27 | OpenCV · PyMatting | 두 LICENSE | Apache 2.0 · MIT | 같음 |

## 2. 고칠 곳

### 2-1. SAM 2 (10번): 배운 것이 하나 빠졌다 — **가장 중요**

| 확인한 것 | 원문 |
|---|---|
| SAM 2의 사진 읽기 부품은 처음부터 배운 것이 아니다 | [논문](https://arxiv.org/html/2408.00714): "The image encoder is initialized from MAE pre-trained Hiera" |
| 그 Hiera 가중치는 비상업이다 | [Hiera README](https://raw.githubusercontent.com/facebookresearch/hiera/main/README.md), [LICENSE.models](https://raw.githubusercontent.com/facebookresearch/hiera/main/LICENSE.models): 코드는 Apache 2.0, **모델 가중치는 CC BY-NC 4.0** |
| Hiera의 학습 자료 | 같은 README의 체크포인트 이름 `mae_in1k`. ImageNet-1K로 보인다. ImageNet 약관은 접속이 안 돼 **확인 못 함** |

- Hiera와 SAM 2는 모두 Meta가 냈고, Meta는 SAM 2 가중치를 Apache 2.0으로 냈다. 권리자가 자기 것을 다른 조건으로 낼 수 있으므로 **「SAM 2를 쓰면 안 된다」는 뜻은 아니다.**
- 그러나 SA-1B와 같은 종류의 위험이다. 2장 10번, 4장 표, 6장 질문 2번에 넣어야 한다.

### 2-2. Poly Haven 약관: 「주소를 찾지 못함」이 틀렸다

- 약관 전문(Terms of Service)은 **보고서가 인용한 [라이선스 페이지](https://polyhaven.com/license) 아래에 그대로 있다.**
- 3.2: 허락 없는 "Web scraping or data mining" 금지. 5: 공개 API는 별도 약관. 4: 로고, 예시 렌더, 글은 CC0가 아니다.
- 고칠 곳: 2-5의 마지막 점, 5장의 해당 줄. **할 일: 화면을 긁어 받지 않는다. API로 받으려면 API 약관을 먼저 읽는다.**

### 2-3. MakeHuman (15번): 「AI 도구에 써도 된다고 직접 적음」이 근거보다 세다

- [원문](https://static.makehumancommunity.org/mpfb/faq/ai_use_legally.html)은 한 문장이다. "Yes. The GPL license does not prevent you from using MPFB somewhere in an AI toolchain."
- **프로그램(MPFB)의 GPL** 이야기다. 자료나 AI 학습을 따로 말하지 않는다.
- 학습 가능의 근거는 「핵심 자료가 CC0」로 적는 것이 맞다. 결론(써도 됨)은 바뀌지 않는다.

### 2-4. DiffSynth-Studio: 적어 둘 것 두 가지

- klein 예제는 기본값으로 **Hugging Face가 아니라 ModelScope**에서 받는다(`diffsynth/core/loader/config.py`). ModelScope의 두 klein 저장소도 `apache-2.0` 표시를 확인했다. 보고서의 판 번호는 Hugging Face 것이므로 `DIFFSYNTH_DOWNLOAD_SOURCE=HuggingFace`를 정하는 것이 좋다.
- 소스 안에 OpenPose를 부르는 `Annotator`가 있다. `controlnet` 선택 설치를 하고 그 기능을 골라야만 불러온다. 보고서의 「선택 설치를 하지 않는다」를 지키면 된다.

### 2-5. GarmentCode (17번)

| 고칠 것 | 원문 |
|---|---|
| `smpl` 이름의 예제 몸은 저장소가 **CC BY 4.0**(SMPL 평균 몸)이라고 적었다. 「비상업 파일」이라는 분류는 근거가 다르다. 빼는 결정은 그대로 둬도 안전하다 | [assets/bodies/Readme.md](https://raw.githubusercontent.com/maria-korosteleva/GarmentCode/main/assets/bodies/Readme.md) |
| **빠짐:** `pygarment`를 설치하면 `cgal`(**GPL-3.0 이상**)과 `CairoSVG`(LGPL-3.0 이상)가 함께 깔린다 | [setup.cfg](https://raw.githubusercontent.com/maria-korosteleva/GarmentCode/main/setup.cfg), PyPI 등록 정보 |

내부에서 옷 패턴을 만드는 데만 쓰면 부담이 작다. 프로그램째 남에게 줄 때 소스 공개 의무를 따져야 한다.

### 2-6. Unsplash (25번): 오늘 열렸다

- [약관](https://unsplash.com/terms)이 열렸고(200), 이미지를 "training any machine learning and/or artificial intelligence models"에 쓰지 말라고 적었다. 「확인 못 함」을 **「학습 금지 확인」**으로 바꿀 수 있다.
- 같은 약관은 자동 도구 접속도 금지한다. 나는 약관과 라이선스 페이지를 한 번씩 연 뒤에야 그 문장을 읽었고, 더 열지 않았다.

### 2-7. 결론의 말이 근거보다 센 곳

| 위치 | 지금 | 고칠 말 |
|---|---|---|
| 결론 5 | 「남는 위험은 모델이 배운 자료다」 | 「가장 큰 남는 위험」. warp-lang의 NVIDIA 약관, 사진 동의, 상표도 남아 있다 |
| 결론 5, 1장 아래 | 자료 위험을 klein·Qwen3·SAM 2로만 적음 | MediaPipe Pose(11번)의 운동 사진 권리도 모름. SAM 2에는 Hiera 사전 학습을 더함 |
| 4장 끝 | 「klein 계열로 정한 이상 없앨 수 없다」 | SAM 2와 MediaPipe의 위험은 klein과 상관없다. 나눠 적는다 |

결론 1~4는 원문과 맞는다.

## 3. 「조건부」 6개

| 항목 | 내가 본 원문 | 같음·다름 |
|---|---|---|
| 10 SAM 2 가중치 | 모델 카드, README, 논문, SA-V·SA-1B 페이지 | 적힌 내용은 같음. **Hiera 빠짐** (2-1) |
| 13 Anny | LICENSE, README, `paths.py`, `smpl.py`, `retopology.py`, `pyproject.toml` | 같음 |
| 15 MakeHuman 핵심 자료 | 라이선스 안내, MPFB LICENSE, AI 답변 | 라이선스는 같음. AI 답변 해석이 셈 (2-3) |
| 17 GarmentCode | LICENSE, 설치 문서, 시뮬레이터 LICENSE, 파일 목록, setup.cfg | MIT와 시뮬레이터 비상업은 같음. **예제 몸 분류 다름, GPL 부품 빠짐** (2-5) |
| 6 ai-toolkit | LICENSE, 설치 목록, OpenPose LICENSE, `controlnet_aux` 0.0.10 배포 파일 | 같음 |
| 23 Wikimedia Commons | 재사용 안내, 파일 4개 페이지 | 같음. 4장은 CC0 또는 퍼블릭 도메인. 위키미디어는 저작권 표시를 보증하지 않음 |

## 4. 주장 다섯 개를 근거 파일로 확인

| 주장 | 결과 | 근거 |
|---|---|---|
| ai-toolkit이 비상업 OpenPose가 든 `controlnet_aux`를 설치 | **맞음** | `requirements_base.txt` 23번째 줄 `controlnet_aux==0.0.10`. 배포 파일(wheel)에 `open_pose` 코드가 있고 라이선스 파일은 Apache 것 하나뿐. `__init__.py`가 `OpenposeDetector`를 바로 불러옴. OpenPose LICENSE: "NONCOMMERCIAL RESEARCH USE ONLY" |
| DiffSynth 기본 설치에 비상업 부품 없음 | **직접 적힌 기본 의존 12개에서는 맞음** | 간접 패키지까지는 확인 못 함 |
| klein VAE는 원본 이름이 dev여도 Apache-2.0 | **맞음** | `_name_or_path: black-forest-labs/FLUX.2-dev`, 제작사 README의 autoencoder 항목 |
| SAM 2가 배운 SA-1B는 연구 목적만 | **맞음** | 논문 "trained on SA-V manual + Internal and SA-1B". SA-1B 페이지 "Research purposes only". 전체 Data License 문서는 읽지 않음 |
| Anny가 비상업 파일을 자동으로 받는 조건 | **맞음** | 캐시에 파일이 없을 때 `smpl`·`smplx` 모양(topology)이나 SMPL 변환을 부르면 `noncommercial.zip`을 받음. 동의를 묻지 않고 받은 뒤 로그에 라이선스를 출력 |

## 5. 빠진 것 (계획서 2장·4장과 비교)

| 빠진 것 | 계획서 | 판단 |
|---|---|---|
| Newton | 4-1 (3월에는 안 씀) | 한 줄 추가 |
| VITON-HD, DressCode, 쇼핑몰 사진 | 4-5 「불가」 | 「쓰지 않음」에 추가 |
| FitVTON, FitControler | 2-2 (생각만 참고) | 「코드·자료를 쓰지 않음」에 추가 |
| **학습 때 깔리는 묶음** (torch, transformers, accelerate, peft, modelscope, entropack, imageio-ffmpeg 등) | 3장·4장의 학습 | 19번은 3D 시험 묶음만 다룬다. 학습 환경 항목이 따로 필요. `imageio-ffmpeg`에 함께 든 ffmpeg 실행 파일의 라이선스는 **확인 못 함** |
| GarmentCode의 `cgal`, `CairoSVG` | 4-1 | 2-5 참고 |

계획서의 핵심 모델과 도구(klein, DiffSynth, ai-toolkit, SAM 2, Anny, MakeHuman, Blender, GarmentCode, Warp, SMPL, FASHN 분할기, 실제 사진 출처)는 목록에 있다.

## 6. 확인 못 한 것

| 항목 | 이유 |
|---|---|
| Pexels 라이선스 | 403 |
| Blender 공식 라이선스 페이지 | 403 (설명서와 소스로 확인) |
| Smithsonian 사이트 | 403. AWS 등록부의 CC0 표시는 확인 |
| ImageNet 약관 | 접속 안 됨 |
| SA-1B 전체 Data License | 읽지 않음 |
| 모델 판 번호(`a3b4f484`, `e7b7dc27`, `14338668`) | 대조하지 않음. `main`의 내용을 읽음 |
| ai-toolkit에서 `controlnet_aux`를 부르는 코드 네 곳, diffusers 실행 코드, 앱의 `poseRuntime.js` | 이번에 열지 않음 |
| 간접으로 깔리는 모든 패키지 | 설치하지 않아 전체 목록이 없음 |
| 「쓰지 않음」의 FitDiT, CtrlVTON, Leffa, FIT 자료, FASHN 분할기 | 다시 열지 않음. IDM-VTON, CatVTON, SMPL-X, SegFormer, AI Hub는 확인했고 같음 |
