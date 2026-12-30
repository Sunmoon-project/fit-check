# 2차(마지막) 미리 정한 것 — AI 그림을 1장도 만들기 전에 적음

> **공개본 안내.** 원래 글에서 개인정보와 서버 정보를 빼고 경로를 고쳤다. 숫자와 판정은 그대로다. 글에 나오는 그림·CSV·로그 파일은 저장소에 없다. 자세한 것은 [README](../../README.md).

## 시험
- 깨진 부분을 AI에게 보여 주지 않고 다시 그린다. 1차와 같은 공개 사진 정면 9장의 -3, +3(18장) × 가리는 방법 2가지 = 36장. **두 번째 시도이고 이미 본 9장이라 탐색 시험이다. 통과해도 앱에 넣을 근거는 아니다.**
- 입력 그림 `before/`(저장소에 없음) 는 1차와 같은 파일이다(늘이기 코드를 다시 돌리지 않음).

## 가리는 방법 (`code/blank.py`)
- 다시 그릴 자리에 조금이라도 걸친 픽셀을 모두 지운다. 손과 얼굴은 원본 픽셀을 남긴다. 자리 밖 픽셀은 합칠 때 그대로 남는 것이라 보여 준다(새 밑단 선이 보여야 길이를 지킬 수 있다).
- **GRAY**: 회색(128) 한 가지. **BLUR**: 자리 밖 주변 색을 부드럽게 퍼뜨림.
- 두 방법 모두 같은 자리의 **원본 사진**을 두 번째 참고 그림(`image_reference`)으로 준다. 원본 밑단 위치를 따라갈 위험이 있어 밑단을 잰다.
- 도구 확인(diffusers 0.43.0, pipeline_flux2_klein_inpaint.py): `image` 는 시작 그림(prepare_latents), 참고 그림(1136~1140행), 자리 밖을 되돌리는 그림(1215행 아래)에 쓰인다. 세 곳이 모두 같은 `image` 이므로 `image` 자체를 가린다. 공식 문서 API 쪽에는 klein 다시 그리기 설명이 따로 없어 코드의 설명글로 확인했다.
- 강도 1.0(시작이 순수한 잡음), 4단계, guidance 1.0, 시드 0, FLUX.2 klein 4B 같은 판, Modal A10.

## 다시 그릴 자리 (1차 규칙에서 한 번만 넓힘. 모든 사진 같은 규칙)
1. 소매뿐 아니라 옷 앞에 있는 것 **전부**(맨팔, 소지품)의 외곽선 ±1.5cm. 이유: T14 팔 윗선의 분홍 띠(1차 자리에 0~1%)와 T21 손 옆 점선이 자리 밖이었다.
2. 줄일 때 옛 밑단 아래를 0.9cm 에서 **2.0cm** 로. 이유: T08 -3 의 떠 있는 뒤판 조각(67%)과 바지 거울 무늬의 접힌 선이 자리 끝에 걸렸다.
3. 모델이 새로 그리는 16픽셀 칸은 자리가 조금이라도 들면 켠다(1차는 15%). 합치기는 1차와 같다(자리 밖 = 입력, 손 안쪽·얼굴 = 원본, 자리 안쪽 0.2cm 에서 섞기).
- 흠마다 자리에 든 비율은 `flaws.csv`(저장소에 없음).

## 합격 기준 (방법 하나가 모두 만족하면 합격)
| 항목 | 기준 | 판정 |
|---|---|---|
| 깨짐 | 18장 중 3장 이하 | 다른 세션의 가린 판정 |
| 밑단 오차 | 장마다 1.0cm 이하 | `measure.py` (1차와 같은 방법) |
| 손·얼굴 | 눈에 띄는 변화 0장. 전부터 있던 테두리와 AI 가 새로 바꾼 것을 나눠 적음 | 확대해서 눈으로 |
| 옷 색 | 장마다 ΔE00 5 이하 | `measure.py` (1차와 같은 방법) |
| **추가** 짝 비교 | 같은 사진의 전·후에서 나아진 장이 18장 중 **3장 이상** | 다른 세션 (`pair-pack/`(저장소에 없음)) |
| **추가** 지어낸 것 | 손가락, 옷 무늬·단추를 새로 지어낸 장 **0장** | 다른 세션. 작업자는 참고로 셈(소매·주머니·상표도 따로) |

- 추가 두 줄은 2026-12-29 11:36 쯤 더했다. **그때까지 만든 그림은 0장이다.**
- 참고로만 적는 값: 자리 경계 안쪽의 전·후 차이(`seam_step`), 새 밑단 바로 아래 색 변화(`under_hem_dE00`: 옷이 아래로 번졌는지), 옆선 근처 밑단, 가장 큰 색 칸.
- 밑단 가운데는 1차처럼 다시 그리지 않는다. 밑단 통과는 길이가 망가지지 않았다는 확인일 뿐이다.
- 재는 도구 확인: 「전」 18장에서 평균 0.056, 최대 0.326cm 로 1차와 같다.

## 만들기와 비용
- 첫 장은 T04 -3(두 방법). 연결과 합성만 보고 나머지 34장을 한 번에 만든다. **결과가 나빠도 다시 뽑거나 프롬프트를 바꾸지 않는다. 미달이면 여기서 끝낸다.**
- 비용 기준(따로 관리)을 넘으면 멈추고 묻는다. 서버 쪽 시간 한도를 걸고, 배경에서 돌리고, 한 장씩 저장한다.

프롬프트(두 방법, 모든 장 공통):
> Image 1 is a real photograph of a person, but some strips along the edges of the clothes, sleeves, arms and hands have been erased: they are covered with flat gray or a soft blur. Image 2 is the same person in the same place, with nothing erased. Fill in only the erased strips of image 1 so that it becomes a complete, sharp, natural photograph with no gray and no blur left. Continue what is visible in image 1 on both sides of each strip: clean continuous side seams and sleeve edges, the same fabric, colour, pattern and stripes, natural trousers just below the hem, the same background, natural arms. Use image 2 only to see what the cloth, sleeves, arms, trousers and background look like. The top in image 1 has a different length from image 2: keep the bottom hem exactly where it is in image 1 and never copy the hem position of image 2. Do not invent anything: no extra fingers, sleeves, buttons, pockets, labels, prints or seams. Keep hands, fingers, skin, pose, framing, lighting and film grain exactly as they are.

---
## 생성 뒤에 덧붙인 기록 (위의 내용은 바꾸지 않음)
- 11:42 첫 장(T04 -3, 두 방법)을 만들었다. 연결·합치기·비용은 정상. **두 방법 모두 원본 참고 그림의 옛 밑단을 따라가, 줄인 길이가 되돌아갔다**(새 밑단 자리에 가는 선이 남음). 미리 적은 위험이고 기술 오류가 아니다. 규칙대로 프롬프트·입력·방법을 바꾸지 않고 나머지 34장을 만든다.
- 장당 9.5초라 서버 시간 한도만 300→345초(함수 340→365초)로 바꿨다. 다 만들어도 비용 기준(따로 관리) 안이다. PNG 저장은 손실 없는 빠른 설정으로 바꿨다. 모델·프롬프트·시드·입력은 그대로다.
