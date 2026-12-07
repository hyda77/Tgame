import Phaser from 'phaser';
import { BattleScene } from './view/scenes/BattleScene';
import { FormationScene } from './view/scenes/FormationScene';
import { WorldScene } from './view/scenes/WorldScene';
import { HeroScene } from './view/scenes/HeroScene';
import { ShopScene } from './view/scenes/ShopScene';
import { ArtTestScene } from './view/scenes/ArtTestScene';
import { WorldMapScene } from './view/scenes/WorldMapScene';
import { ResultScene } from './view/scenes/ResultScene';
import { H, SCALE, W } from './view/theme';

const game = new Phaser.Game({
  type: location.search.includes('canvas') ? Phaser.CANVAS : Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#14110f',
  render: { roundPixels: true },
  width: W * SCALE,
  height: H * SCALE,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 2 },
  scene: [WorldScene, HeroScene, FormationScene, BattleScene, ResultScene, ShopScene, ArtTestScene, WorldMapScene],
});

// 개발 중에만: 브라우저 자동 점검에서 화면 상태를 읽을 수 있게 한다 (배포 빌드에는 포함되지 않는다).
if (import.meta.env.DEV) (window as unknown as { __tgame: Phaser.Game }).__tgame = game;
