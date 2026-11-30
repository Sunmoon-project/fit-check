# 가상 피팅 모델 직접 운영 (Leffa)

Hugging Face 무료 Space는 하루 GPU 쿼터가 있어 토큰이 모자라면 막혀요. Leffa(MIT 라이선스)를 우리 GPU 서버에 직접 띄우면 쿼터가 없고 하의·원피스·긴 아우터도 돼요.

- 라이선스: Leffa는 MIT(모델 카드 기준, 상업 이용 전 GitHub LICENSE와 학습 데이터·SCHP/DensePose 의존성 약관을 따로 확인).
  IDM-VTON은 CC BY-NC-SA 4.0(비상업)이라 서비스로 내놓으려면 쓰면 안 돼요.
- 필요 사양: NVIDIA GPU 16GB 이상 VRAM 권장.

## 띄우기
```
git clone https://huggingface.co/spaces/franciszzj/Leffa   # Space 코드(app.py)와 체크포인트 받는 스크립트 포함
cd Leffa && pip install -r requirements.txt
python app.py --server_name 0.0.0.0 --server_port 7860
```
## 연결
`.env`에 `TRYON_URL=http://GPU서버:7860` 한 줄만 넣으면 돼요. 서버가 `/api/tryon`에서 자동으로 Leffa를 쓰고 토큰·쿼터를 쓰지 않아요.
하의는 `dress_code/lower_body`, 롱코트·롱패딩 같은 긴 아우터는 `dress_code/dresses`로 그려서 짧게 합성되지 않아요.
