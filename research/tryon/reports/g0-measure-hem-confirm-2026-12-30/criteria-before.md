# 판정 전에 고정한 것 (AI 읽기와 도구 실행 전에 적음)

> **공개본 안내.** 원래 글에서 개인정보와 서버 정보를 빼고 경로를 고쳤다. 숫자와 판정은 그대로다. 글에 나오는 그림·CSV·로그 파일은 저장소에 없다. 자세한 것은 [README](../../README.md).

## 시험하는 규칙
도구로 모두 재고, AI 가 따로 읽는다. 아래 중 하나라도 해당하면 사람이 읽는다.
- 도구 값과 AI 값의 차이가 1.0cm 를 넘음(반올림 전 값)
- 도구가 「모름」을 냄
- AI 가 「애매」로 표시함

전체의 20%(30장이면 6장)는 사람이 확인한다. 걸린 그림이 6장보다 적으면 나머지에서 무작위(씨앗값은 평가가 끝나면 추가)로 더해 6장을 채운다.

## 통과 기준 (지시서 그대로. 바꾸지 않는다. 모두 만족해야 통과)
사람 몫으로 뺀 그림을 제외한 나머지를, 뒤에 하는 독립 읽기(다른 세션)와 사용자의 읽기로 채점한다.
- 도구 값과의 차이 평균 1.0cm 이하, 2cm 넘는 것 0장
- 규칙에 걸려 사람이 꼭 읽어야 하는 그림이 30장 중 6장(20%) 이하

이번 보고서는 작업 세션의 AI 읽기로 임시 결과만 낸다. 최종은 독립 읽기와 사용자 읽기 뒤에 정한다. 불합격이어도 고쳐서 다시 판정하지 않는다.

## 밑단의 정의 (앞 시험과 같음)
- 새로 입힌 겉옷 상의의 밑단. 안에 입은 옷은 세지 않는다.
- 몸판 폭의 25·50·75% 세 자리에서 천이 끝나는 높이를 0.1cm 단위로 읽고, 가운데값을 쓴다.
- 「애매」: 두 겹 밑단이거나, 상의 아래에 다른 천·띠가 있어 밑단으로 볼 수 있는 선이 둘 이상이거나, 선이 안 보여 어느 높이인지 정하기 어려운 그림. 그래도 값은 하나 적는다(겉옷이 끝나는 위쪽 선).
- 한 번만 읽는다. 저장하고 해시를 남긴 뒤 고치지 않는다.

## 그림 고르기 (`code/pick.py`(저장소에 없음), 씨앗값과 코드는 평가가 끝나면 추가)
- 후보 191장(`pool.json`(저장소에 없음)): 앞 시험 `lists.csv`(저장소에 없음) 에 없는 AI 생성 그림. 똑같은 파일(해시)은 하나만 남겼다.
- 앞과 같은 조건으로 뺌: 밑단이 그림 밖(klein p2-g1 L·XXL), 비스듬한 몸·옆모습·팔짱(C1·D1·E1). 옷 대신 회색 마스크만 그려진 IDM-VTON 8장도 뺐다(잴 밑단이 없음).
- 연습용에 있던 사람(p3, 3D 사람 1)도 뺐다.
- 종류별 장수를 먼저 정하고 뽑았다: klein 무늬 8(옷마다 1), klein 실제 무늬옷 2(옷마다 1), klein 단색 p1 4(설정과 옷·크기가 모두 다름), klein 단색 p2 2(남은 전부), FASHN 2, IDM-VTON 2, 3D→klein 6(옷·총장이 모두 다름), klein 부분 다시 그리기 4(사람마다 1, 앞 판정에 없던 길이 쪽).
- 첫 실행은 한 장도 정하기 전에 오류로 멈췄다(뽑힌 옷·크기·설정 조합이 앞 시험에 쓰인 그림이라 남은 후보가 없었음). 남아 있는 설정에서 고르게 고쳐 다시 돌렸다. 나온 30장은 바꾸지 않았다.
- 작업자는 고르기 전에 후보 전체를 작은 크기로 보았다. 뽑은 뒤 p2 두 장은 밑단이 그림 안인지 키워서 확인했다.

## 도구
`tools/hem-measure/` 그대로. 설정을 바꾸지 않는다. 그림과 축척만 준다(`measure.py 결과.csv 그림:축척 ...`).

## 고정한 시각과 해시
2026-12-30 12:14:56

```
(해시는 평가가 끝나면 추가) picked.json
(해시는 평가가 끝나면 추가) picked.csv
(해시는 평가가 끝나면 추가) pool.json
(해시는 평가가 끝나면 추가) read-key.json
(해시는 평가가 끝나면 추가) code/pick.py
(해시는 평가가 끝나면 추가) code/ruler.py
(해시는 평가가 끝나면 추가) code/flag.py
46dcd8031dc43c920c874dcd55ae37483039c72a36f0e1b3fc1ea430a9d70677 *code/near.py
4c4f19faa9d5c99051be05ff16e3f4099d3fed69353873989a30f369d0ede46c *tools/hem-measure/code/cands.py
8bef5558a40fcdb80cf443fdc9e07abfc1286b62da2955ba677c26d166168315 *tools/hem-measure/code/compare.py
ddf42b40029d22761b204180ae3c17766c87b570feccff5b92a2b0db7b03b327 *tools/hem-measure/code/decide.py
b85551b3ce38bc98fe522e295ad07abab1b65418c092956c869ae8677ba69faa *tools/hem-measure/code/dump.py
(해시는 평가가 끝나면 추가) tools/hem-measure/code/lists.py
0647a85fd9a9750a541f89c3ab7bf9abfd243d425b31657ec6bfea0f9efb680b *tools/hem-measure/code/measure.py
0f90e82f204a40b1a159f4ce5038edbf643968810670b8e707adb6a27dc96478 *tools/hem-measure/code/prac.py
f2b4460dd040e296ad091caf2ebdcbffbc67d55c2dd4d272cb72070bf0fe8349 *tools/hem-measure/code/reads.py
(해시는 평가가 끝나면 추가) tools/hem-measure/code/requirements.txt
f0ccb6f1691df7e5c61a08d20bb971564fd1d019dad1b5dc9eb6626bd0df4109 *tools/hem-measure/code/ruler.py
9354f51ed789d5f827ab8d5f117e9848e30563f70f4abafb0dc6b196b053bd67 *tools/hem-measure/code/sheet.py
1f657cc7a3a11d3df10ad16dd66a4425a454fed61e914b85563a8537e925123c *tools/hem-measure/code/zoom.py
eec82c5ab66e16df12a9a212e68ac011779927c2536cf9078658e35d85f0c67a *tools/hem-measure/models/gdino/config.json
1a2412ef99bd74bcd3c2a246fa1e48581f8889a1300c9051974741314fc042f3 *tools/hem-measure/models/gdino/model.safetensors
8454179ba95e2ad22947835aad7b45862a601fc0055ab88bf1ee70892d3aea60 *tools/hem-measure/models/gdino/preprocessor_config.json
b6d346be366a7d1d48332dbc9fdf3bf8960b5d879522b7799ddba59e76237ee3 *tools/hem-measure/models/gdino/special_tokens_map.json
d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66 *tools/hem-measure/models/gdino/tokenizer.json
d40ab645b68211910b9170d22433d43186a6ec8ee6fd10ba170524b25bf4fb56 *tools/hem-measure/models/gdino/tokenizer_config.json
07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3 *tools/hem-measure/models/gdino/vocab.txt
c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0 *tools/hem-measure/models/multiclass.tflite
4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad *tools/hem-measure/models/pose_full.task
6d1aa6f30de5c92224f8172114de081d104bbd23dd9dc5c58996f0cad5dc4d38 *tools/hem-measure/models/sam2.1_hiera_small.pt
7402e0d864fa82708a20fbd15bc84245c2f26dff0eb43a4b5b93452deb34be69 *tools/hem-measure/models/sam2.1_hiera_tiny.pt
```

## 뽑은 30장

```
C01 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 무늬 |
C02 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 무늬 |
C03 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 무늬 |
C04 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 무늬 |
C05 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 무늬 |
C06 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 무늬 |
C07 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 무늬 |
C08 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 무늬 |
C09 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 실제 무늬옷 |
C10 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 실제 무늬옷 |
C11 | (해시와 경로는 평가가 끝나면 추가) | 0.11844525305211373 | klein 단색 |
C12 | (해시와 경로는 평가가 끝나면 추가) | 0.11844525305211373 | klein 단색 |
C13 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | klein 단색 |
C14 | (해시와 경로는 평가가 끝나면 추가) | 0.11844525305211373 | klein 단색 |
C15 | (해시와 경로는 평가가 끝나면 추가) | 0.110823 | klein 단색 p2 |
C16 | (해시와 경로는 평가가 끝나면 추가) | 0.110823 | klein 단색 p2 |
C17 | (해시와 경로는 평가가 끝나면 추가) | 0.14038 | FASHN |
C18 | (해시와 경로는 평가가 끝나면 추가) | 0.14038 | FASHN |
C19 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | IDM-VTON |
C20 | (해시와 경로는 평가가 끝나면 추가) | 0.118445 | IDM-VTON |
C21 | (해시와 경로는 평가가 끝나면 추가) | (평가가 끝나면 추가) | 3D→klein |
C22 | (해시와 경로는 평가가 끝나면 추가) | (평가가 끝나면 추가) | 3D→klein |
C23 | (해시와 경로는 평가가 끝나면 추가) | (평가가 끝나면 추가) | 3D→klein |
C24 | (해시와 경로는 평가가 끝나면 추가) | (평가가 끝나면 추가) | 3D→klein |
C25 | (해시와 경로는 평가가 끝나면 추가) | (평가가 끝나면 추가) | 3D→klein |
C26 | (해시와 경로는 평가가 끝나면 추가) | (평가가 끝나면 추가) | 3D→klein |
C27 | (해시와 경로는 평가가 끝나면 추가) | 0.116835 | klein 부분 다시 그리기 |
C28 | (해시와 경로는 평가가 끝나면 추가) | 0.078645 | klein 부분 다시 그리기 |
C29 | (해시와 경로는 평가가 끝나면 추가) | 0.068086 | klein 부분 다시 그리기 |
C30 | (해시와 경로는 평가가 끝나면 추가) | 0.140556 | klein 부분 다시 그리기 |
```
