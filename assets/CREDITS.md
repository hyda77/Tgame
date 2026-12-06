# 에셋 출처 기록

모든 외부 에셋은 아래 표에 **출처 / 작가 / 라이선스 / 상업적 이용 가능 여부**를 적는다.
(Steam 출시가 목표이므로 상업 이용이 안 되는 에셋은 쓰지 않는다.)

| 에셋 ID | 파일 | 출처 | 작가 | 라이선스 | 상업 이용 |
|---|---|---|---|---|---|
| unit_warrior_idle | assets/art/unit_warrior_idle.png (원본 보관용, 게임에서는 쓰지 않음) | ChatGPT 이미지 생성 (2026-12-05) | 사용자 제작(프롬프트: docs/class-image-prompts.md) | 생성 도구 약관에 따라 사용자 소유 | 가능 (출시 전 약관 재확인) |
| rig_warrior (부품 10종) | assets/art/rig/warrior/*.png (게임용 아틀라스 public/art/rig/warrior.png) | ChatGPT 이미지 생성 (2026-12-06) | 사용자 제작(docs/rig-parts-prompt.md) | 생성 도구 약관에 따라 사용자 소유 | 가능 (출시 전 약관 재확인) |
| modular 몸·머리 시험 5종 | assets/art/modular/ (게임용 축소본 public/art/modular/) | ChatGPT 이미지 생성 (2026-12-06) | 사용자 제작 | 생성 도구 약관에 따라 사용자 소유 | 가능 (출시 전 약관 재확인) |
| modular 탱커 공격 동작 11프레임 (anim/tank_attack2_*) | assets/art/modular/anim/ (게임용 public/art/modular/anim/) | 사용자가 영상 AI로 만든 mp4에서 배경 제거·정렬 | 사용자 제작 | 영상 생성 도구 약관 확인 필요 (출시 전 재확인) | 가능 (출시 전 약관 재확인) |
| modular 탱커 동작 그림 3장 (준비·타격·피격) | assets/art/modular/body_tank_*.png (축소본 public/art/modular/) | ChatGPT 이미지 생성 (2026-12-06) | 사용자 제작 | 생성 도구 약관에 따라 사용자 소유 | 가능 (출시 전 약관 재확인) |
| modular 머리 부품 10종 (head_05~14) | assets/art/modular/heads/ (축소본 public/art/modular/) | ChatGPT 이미지 생성 (2026-12-06) | 사용자 제작 | 생성 도구 약관에 따라 사용자 소유 | 가능 (출시 전 약관 재확인) |
| modular 클래스 몸 7종 (전사·탱커·창병·도적·궁수·마법사·치유사) | assets/art/modular/body_*.png (축소본 public/art/modular/) | ChatGPT 이미지 생성 (2026-12-06) | 사용자 제작 | 생성 도구 약관에 따라 사용자 소유 | 가능 (출시 전 약관 재확인) |
| unit_warrior_attack | assets/art/unit_warrior_attack.png (원본 보관용, 게임에서는 쓰지 않음) | ChatGPT 이미지 생성 (2026-12-05) | 사용자 제작 | 위와 같음 | 가능 (출시 전 약관 재확인) |

시제품 1차는 그림 없이 네모·글자·막대만 쓴다. 전사 그림 2장은 아직 「연출 시험」 화면에서만 쓴다.
| 도트 변환 스프라이트 (public/art/pix/*) | 기존 몸·머리·동작 그림을 tools/art/pixelize.py로 도트화한 파생물 (원본 출처·약관 동일) | 임시 |
| 도트 탱커 원화 (public/art/pix/native/tank_*, assets/art/pixellab/tank_e/*) | PixelLab(pixellab.ai)로 사용자 구독 계정에서 생성. 약관: https://pixellab.ai/termsofservice (상업 이용 가능·생성물로 다른 AI 학습 금지, 출시 전 재확인) | 임시 |

- PixelLab 생성물 추가: 전사·창병·도적·궁수·마법사·치유사 6직업 도트 원화(시험용, `assets/art/pixellab/<직업>/`). 이용 조건은 위 PixelLab 행과 동일.
- PixelLab 생성물 추가: 전투 배경 후보 6장(`assets/art/pixellab/bg/`), 사용 중: `public/art/bg/battle_dusk.png`(c3). 이용 조건은 위 PixelLab 행과 동일.
- PixelLab 생성물 추가: 밤 숲 전투 배경(`public/art/bg/battle_night.png`, 원본 조각 `assets/art/pixellab/bg/m*.png`을 이어 붙이고 달 하나를 지움). 이용 조건은 위 PixelLab 행과 동일.
- PixelLab 생성물 추가: 안개 낀 평지 전투 배경(`public/art/bg/battle_mist.png`, 원본 조각 `assets/art/pixellab/bg/f1*.png`을 이어 붙임). 이용 조건은 위 PixelLab 행과 동일.

| assets/art/pixellab/warrior_new/ | 전사(남) 시험용: 사용자가 올린 일러스트(`source_illustration_male.png`)를 PixelLab `image_to_pixelart`로 128px 도트 변환, 동작은 `animate_image`(대기)·`animate_with_skeleton_v3`(공격)로 생성 | 출시 전 TODO: 일러스트 제작 도구와 PixelLab의 상업 이용 약관 확인 |
- 7직업 새 일러스트(사용자가 외부 도구에서 제작, `assets/art/pixellab/illust7/illustration/`)와 PixelLab `image_to_pixelart` 128px 변환본(`illust7/pixel/`). 일러스트 제작 도구와 PixelLab의 상업 이용 약관을 출시 전 확인.
- 전투 배경 `public/art/bg/battle_plaza.png`: 사용자가 외부 도구로 만든 광장 일러스트(원본 `assets/art/user_bg/plaza_original.png`)를 640x360으로 줄여 사용. 제작 도구의 상업 이용 약관을 출시 전 확인.
- 전투 배경 `public/art/bg/battle_plaza_pixel.png`: 위 광장 일러스트를 PixelLab `image_to_pixelart`(원본 충실 모드)로 좌우 반쪽씩 320x360 도트 변환해 이어 붙임. 사용 중. 약관 확인 항목은 위와 같음.
- 7직업 동작 그림(`assets/art/pixellab/illust7/anim/`, 게임 사용분 `public/art/pix/native/`): 위 도트 변환본을 PixelLab `animate_image`(대기)와 `animate_with_skeleton_v3`(공격·피격·쓰러짐·회피)로 생성. 약관 확인 항목은 위와 같음.
