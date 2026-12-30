# 모델 받는 방법

모델 파일은 크기와 라이선스 때문에 저장소에 넣지 않았다. 아래 값은 시험할 때 적어 둔 것만 옮겼다. **기록이 없는 것은 「기록 없음」이라고 적었다.** 라이선스 칸은 원문 표기를 옮긴 것이며 법률 자문이 아니다. 근거는 [라이선스 조사](reports/g0-licenses-2026-12-29.md)와 [그 검증](reports/verify-g0-licenses-2026-12-29.md)에 있다.

## 어느 도구에 무엇이 필요한가

| 파일 이름(그대로 써야 함) | `tools/hem-measure` | `tools/erase-top` | 크기(바이트) |
|---|---|---|---|
| `pose_full.task` | 필요 | 필요 | 9,398,198 |
| `multiclass.tflite` | 필요 | 필요 | 16,371,837 |
| `hand.task` | - | 필요 | 7,819,105 |
| `sam2.1_hiera_tiny.pt` | 필요 | 필요 | 156,008,466 |
| `sam2.1_hiera_small.pt` | 해시만 적어 둠(기본 설정은 tiny) | - | 184,416,285 |
| `gdino/` 폴더 | 필요 | - | 기록 없음 |

`hem-measure`는 환경 변수 `HEM_MODELS`, `erase-top`은 `LOC_MODELS`에 모델 폴더를 적는다.

## 받는 곳, 버전, 라이선스

| 모델 | 받는 곳 | 버전 | 라이선스 | 알아 둘 것 |
|---|---|---|---|---|
| MediaPipe Pose Landmarker full (`pose_full.task`) | Google 공식 저장소. 파일의 정확한 주소는 기록 없음 | 기록 없음 | Apache-2.0 ([모델 카드](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf)) | 운동 사진 자료의 권리는 모른다. 옷 자리 찾기 시험(12-28) 때와 해시가 다르다. 아래 참고 |
| MediaPipe SelfieMulticlass 256 (`multiclass.tflite`) | Google 공식 저장소. 정확한 주소는 기록 없음 | 기록 없음 | Apache-2.0 ([모델 카드](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Multiclass%20Segmentation.pdf)) | 배운 자료의 출처는 모른다 |
| MediaPipe Hand (`hand.task`) | 정확한 주소는 기록 없음 | 기록 없음 | Apache-2.0 (모델 카드 문구. [2차 보고서](reports/g0-erase-top-2-2026-12-29.md)) | - |
| SAM 2.1 hiera tiny / small | Meta 공식 `dl.fbaipublicfiles.com`. 내려받기 주소는 [공식 README](https://github.com/facebookresearch/sam2)에 있다 | 2.1 | Apache-2.0 | 사진 읽기 부품이 비상업(CC BY-NC 4.0)으로 공개된 Hiera 가중치에서 시작했다. 판매 전에 전문가에게 묻는다 |
| SAM 2 소스 (`sam2.zip`) | [facebookresearch/sam2](https://github.com/facebookresearch/sam2)의 main 압축 파일 | 라이선스 조사 때 본 커밋은 `2b90b9f5`. 압축 파일의 커밋은 기록 없음 | Apache-2.0, 일부 BSD-3 | main 은 바뀔 수 있어 해시가 다를 수 있다 |
| Grounding DINO tiny (`gdino/`) | [IDEA-Research/grounding-dino-tiny](https://huggingface.co/IDEA-Research/grounding-dino-tiny) | 커밋 기록 없음. 파일 해시로 견준다 | Apache-2.0 | 배운 자료에 연구·비상업 조건이 있는 것이 섞여 있다 |
| FLUX.2 klein 4B | [black-forest-labs/FLUX.2-klein-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) | 커밋 `e7b7dc27f91deacad38e78976d1f2b499d76a294` | Apache-2.0 | `klein_app.py`가 실행할 때 받는다. sha256 은 기록 없음 |
| Blender 5.2.6, Anny 0.6.2 | `setup.ps1`이 공식 주소와 PyPI 에서 받고 Blender 의 sha256 을 확인한다 | 왼쪽과 같음 | GPL / 코드 Apache-2.0·몸 자료 CC0 | 함께 깔리는 `warp-lang`의 CUDA 부품에는 NVIDIA 독점 약관이 있다 |

## sha256

```
4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad *pose_full.task
c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0 *multiclass.tflite
fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1 *hand.task
7402e0d864fa82708a20fbd15bc84245c2f26dff0eb43a4b5b93452deb34be69 *sam2.1_hiera_tiny.pt
6d1aa6f30de5c92224f8172114de081d104bbd23dd9dc5c58996f0cad5dc4d38 *sam2.1_hiera_small.pt
ee2376bdd18ee951f616c151f26fefd4339ab6a20402f93772b5cec06952b747 *sam2.zip
1a2412ef99bd74bcd3c2a246fa1e48581f8889a1300c9051974741314fc042f3 *gdino/model.safetensors
eec82c5ab66e16df12a9a212e68ac011779927c2536cf9078658e35d85f0c67a *gdino/config.json
8454179ba95e2ad22947835aad7b45862a601fc0055ab88bf1ee70892d3aea60 *gdino/preprocessor_config.json
b6d346be366a7d1d48332dbc9fdf3bf8960b5d879522b7799ddba59e76237ee3 *gdino/special_tokens_map.json
d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66 *gdino/tokenizer.json
d40ab645b68211910b9170d22433d43186a6ec8ee6fd10ba170524b25bf4fb56 *gdino/tokenizer_config.json
07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3 *gdino/vocab.txt
```

옷 자리 찾기 시험(12-28)에서 쓴 `pose_full.task`의 해시는 `5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1`이다. 이튿날 다시 받으니 크기는 같고 해시가 위의 값으로 바뀌었다. 배포 파일이 바뀐 것으로 보인다(추정).
