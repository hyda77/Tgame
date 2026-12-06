# 도트(옥토패스풍) 아트 방향 — 결정 기록

결정일: 2026-12-06 (사용자 확정)

## 결정
- 전투 화면은 **옥토패스 트래블러식 HD-2D**: 도트 스프라이트 + 빛·깊이·카메라 연출.
- 유닛 디자인은 **도트 전용으로 단순화**한다. 그림체 분위기(길드 색: 갈색 + 보라 + 진홍, 굵은 윤곽, 3/4 오른쪽 방향)는 유지하되 장식·질감을 버리고 면을 단순하게.
- 비율은 **2.8등신** (머리를 지금의 약 1.3배, 몸은 짧고 굵게). 직업 구분은 무기·망토·모자 실루엣으로.
- 작업 순서: **탱커 1명부터 시험** → 전투에서 확인 → 괜찮으면 6직업 확장.
- 연출 순서(사용자 선택): 가로 화면 전투 무대, 빛 번짐·초점 흐림, 스킬 이펙트, 카메라 움직임.

## 지금 방식의 한계 (검토 결과)
고해상도 AI 그림을 자동으로 줄인 도트는 갑옷 질감이 잡티로 보이고 작게 줄이면 직업이 비슷해 보인다.
머리를 몸에 합쳐 굽는 구조(tools/art/pixelize.py)는 유지한다. 새 그림이 오면 같은 도구로 처리한다.

## 탱커 시험 그림 주문서 (그림 AI용)
> 2D game character sprite sheet, tactical RPG, **chibi 2.8 heads tall**, big head, short thick limbs, **simple flat shading with only 3 tones per color**, bold dark outline, minimal decoration, clean readable silhouette, designed to be pixelated.
> Character: heavy shield tank mercenary, brown leather and dull steel armor, violet purple cape, crimson red scarf, large round shield with a simple emblem, short mace. 3/4 view facing right.
> Sheet: idle pose, attack windup, attack strike, hit reaction. Plain flat green background (#00FF00). Same character in every frame, consistent proportions.
> Headless version (no head) for modular use, and a separate sheet of 8 different heads in the same style (various hair colors).

한 번에 안 맞으면: "less detail, bigger head, flatter colors"로 반복.

## 다음 단계
1. 사용자가 새 탱커 시트를 만든다 → 받으면 정리·정렬 → pixelize.py로 도트화 → 전투에서 확인.
2. 가로 화면 전투 무대 설계 (PC 목표).
3. 빛 번짐·초점 흐림 → 스킬 이펙트 → 카메라 움직임.
