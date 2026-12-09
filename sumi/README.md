# 고기처럼0819 · 여백과 먹빛 홈페이지

공개 홈페이지: https://gogicheoreom0819.cook595200.chatgpt.site

공식 메뉴 36개와 사진 7개, 가게 소개·소식·오시는 길을 담은 반응형 홈페이지입니다. 작은 안내 글씨는 16–18px 이상으로 키웠으며 제목과 메뉴 가격의 큰 글씨, 사진 움직임을 유지했습니다.

- `dist/`: 공개용 HTML·CSS·JavaScript·메뉴 데이터·사진.
- `index.template.html`, `build.py`: 메뉴 데이터를 읽어 `dist/index.html`을 만드는 원본.
- 실행: `python build.py`, 미리보기: `python -m http.server 8000 --directory dist`.
- 주문·결제 기능과 관리자 수정 화면은 아직 포함하지 않습니다. 사진 연결을 빼거나 바꾼 뒤 다시 배포하면 됩니다.

이 폴더는 새 홈페이지의 보관본입니다. 저장소 루트의 기존 홈페이지와 CNAME은 유지했습니다. 깃허브 파일 저장과 실제 서비스 배포는 구분합니다.
