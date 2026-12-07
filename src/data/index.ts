// JSON 데이터 파일을 읽어 하나의 GameData로 묶는다.
// (게임 규칙 코드는 이 파일을 직접 import하지 않는다. 데이터를 인자로 받는다.)
import type { GameData } from '../core/types';
import rules from './rules.json';
import grades from './grades.json';
import classes from './classes.json';
import skills from './skills.json';
import tactics from './tactics.json';
import mercenaries from './mercenaries.json';
import enemies from './enemies.json';
import monsters from './monsters.json';
import factions from './factions.json';
import terrain from './terrain.json';
import orders from './orders.json';
import stages from './stages.json';
import presets from './presets.json';
import assets from './assets.json';
import progression from './progression.json';
import passives from './passives.json';
import jobs from './jobs.json';
import legendaries from './legendaries.json';
import equipment from './equipment.json';
import world from './world.json';
import hero from './hero.json';
import worldmap from './worldmap.json';

export const gameData = {
  rules,
  grades: grades.items,
  classes: classes.items,
  skills: skills.items,
  tactics: tactics.items,
  mercenaries: mercenaries.items,
  enemies: enemies.items,
  monsters: monsters.items,
  factions: factions.items,
  terrain: terrain.items,
  orders: orders.items,
  stages: stages.items,
  presets,
  assets: assets.entries,
  progression,
  passives: passives.items,
  jobs: jobs.items,
  legendaries: legendaries.items,
  legendaryRules: legendaries.unlock,
  equipment,
  world,
  hero,
  worldmap,
} as unknown as GameData;
