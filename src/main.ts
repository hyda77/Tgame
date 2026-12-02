import Phaser from 'phaser';
import { BattleScene } from './view/scenes/BattleScene';
import { FormationScene } from './view/scenes/FormationScene';
import { ResultScene } from './view/scenes/ResultScene';
import { H, SCALE, W } from './view/theme';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#14110f',
  width: W * SCALE,
  height: H * SCALE,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 2 },
  scene: [FormationScene, BattleScene, ResultScene],
});
