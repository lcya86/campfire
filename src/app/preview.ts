// 临时视觉预览（不进入正式构建；仅用于开发期截图调美术）
import { CHAPTER, STRINGS } from '../content';
import { createInitialState, currentGoal, markEndingSeen, placeWood, recognize, traceDone, type GameState } from '../core';
import { Stage, type StageView } from '../render';

const q = new URLSearchParams(location.search);
const preset = q.get('s') ?? 'cold';
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const stage = new Stage(canvas, { chapters: CHAPTER, strings: STRINGS });
let st: GameState = { ...createInitialState(1000), started: true };
const rec = (id: string) => { st = recognize(st, id, 1001).state; };
if (preset !== 'cold') { rec('huo'); }
if (preset === 'fire') { st = traceDone(st, 'huo', false, 1002).state; }
if (['water', 'campfire', 'lamp', 'all'].includes(preset)) { rec('shui'); }
if (['campfire', 'lamp', 'all'].includes(preset)) { rec('mu'); st = placeWood(st, 1003).state; }
if (['lamp', 'all'].includes(preset)) { rec('deng'); st = markEndingSeen(st, 1004).state; }
if (preset === 'all') { rec('shi'); st = traceDone(st, 'shi', false, 1005).state; rec('ren'); st = traceDone(st, 'ren', false, 1006).state; st = traceDone(st, 'deng', false, 1007).state; st = traceDone(st, 'shui', false, 1008).state; rec('nuan'); st = traceDone(st, 'nuan', false, 1009).state; }
stage.syncFromState(st, true);
if (preset === 'all') stage.endCutscene();
const view = (): StageView => {
  const g = currentGoal(st, CHAPTER.scene.goals);
  return { goal: g, overlayOpen: false, trayHotspotId: null, dim: 0, paused: false, lift: 0 };
};
function loop(ms: number) {
  stage.frame(ms, st, view());
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
(window as unknown as Record<string, unknown>).__preview = { stage, getState: () => st };
