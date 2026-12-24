/**
 * GameController：把 core 状态机、Canvas 舞台、WebAudio、DOM UI、本地存档装配成完整可玩流程。
 * 规则：UI 不改状态；状态变化只经由 core 的纯函数；事件驱动舞台演出与音频；每次变化防抖存档。
 */
import { AUDIO, CHAPTER, CHARS_BY_ID, STRINGS, t } from '../content';
import type { CharId, GameEvent, GameState } from '../core';
import {
  answerMiniGame,
  countRecognized,
  createInitialState,
  currentGoal,
  finishMiniGame,
  hintLevel,
  hotspotUnlocked,
  markEndingSeen,
  markSummarySeen,
  pickResidentLine,
  placeWood,
  recognize,
  registerSkip,
  registerTap,
  registerWrongPick,
  resetState,
  residentView,
  setSettings,
  startGame,
  startMiniGame,
  traceDone,
  warmthOf,
  type GoalLike,
  type HotspotLike,
  type ResidentLike,
} from '../core';
import { AudioEngine } from '../audio/engine';
import { Stage, type HitResult, type StageView } from '../render';
import { Ui } from '../ui/ui';
import { SaveStore } from './storage';

type Overlay = 'start' | 'none' | 'quiz' | 'invite' | 'trace' | 'ending' | 'minigame' | 'summary' | 'pause';

const GOAL_ICON: Record<string, string> = {
  firePit: 'fire',
  spring: 'water',
  woodRack: 'wood',
  lamp: 'lamp',
  stones: 'stone',
  paperDoll: 'people',
};

const HOTSPOT_RESIDENT: Record<string, string> = {
  firePit: 'anuo',
  spring: 'ali',
  woodRack: 'ahe',
  lamp: 'xiaoman',
  stones: 'ali',
  paperDoll: 'xiaoman',
};

const HOTSPOT_CHAR: Record<string, CharId> = {
  firePit: 'huo',
  spring: 'shui',
  woodRack: 'mu',
  lamp: 'deng',
  stones: 'shi',
  paperDoll: 'ren',
};

const CHAR_RESIDENT: Record<CharId, string> = {
  huo: 'anuo',
  shui: 'ali',
  mu: 'ahe',
  shi: 'ali',
  deng: 'xiaoman',
  ren: 'xiaoman',
  nuan: 'ahe',
};

function res(id: string): ResidentLike {
  return CHAPTER.residents.find((r) => r.id === id) as ResidentLike;
}

function def(id: string) {
  return CHAPTER.residents.find((r) => r.id === id)!;
}

export class GameController {
  readonly stage: Stage;
  readonly audio: AudioEngine;
  readonly ui: Ui;
  private store = new SaveStore();
  state: GameState;
  private overlay: Overlay = 'start';
  private cutsceneActive = false;
  private dim = 0;
  private dimTarget = 0;

  private trayHotspotId: string | null = null;
  private quizCtx: { charId: CharId; hotspotId: string | null; returnTo: 'none' | 'ending' } | null = null;
  private inviteCtx: { charId: CharId; returnTo: 'none' | 'ending' } | null = null;
  private traceCtx: { charId: CharId; returnTo: 'none' | 'ending' } | null = null;

  private logCarried = false;
  private logPointer: { id: number; startX: number; startY: number; dragging: boolean } | null = null;

  private charClicks: Record<string, number> = {};
  private bubbleRotation: Record<string, number> = {};
  private timers: { id: number; gen: number }[] = [];
  private gen = 0;
  private saveTimer = 0;
  private lastActionAt = 0;
  private nudgeCount = 0;

  private lastMs = 0;
  private lastHudKey = '';
  private lastHudVisible: boolean | null = null;
  private startedAtMs = 0;

  constructor(stage: Stage, audio: AudioEngine, ui: Ui) {
    this.stage = stage;
    this.audio = audio;
    this.ui = ui;
    this.state = createInitialState();
    this.bindInput();
    this.stage.onCutsceneDone = () => this.onCutsceneDone();
  }

  /* ============================ 启动 ============================ */

  boot(): void {
    const loaded = this.store.load();
    this.audio.applySettings({ muted: loaded.state?.settings.muted ?? false, volume: loaded.state?.settings.volume ?? 0.8 });
    if (loaded.state && loaded.state.started) {
      this.state = loaded.state;
      this.stage.syncFromState(this.state, true);
      this.overlay = 'none';
      this.ui.hideStart();
      this.applyMix();
      this.lastActionAt = performance.now();
      if (this.state.flags.lampLit && !this.state.flags.endingSeen) {
        this.schedule(0.8, () => this.beginEndingSequence());
      }
      if (loaded.source === 'backup') this.ui.toast('存档已自动恢复', 'check', 2000);
      this.saveNow();
    } else {
      this.state = loaded.state ? { ...loaded.state, started: false } : createInitialState();
      this.stage.syncFromState(this.state, true);
      this.overlay = 'start';
      this.ui.showStart({ hasSave: false });
      this.audio.setMix({ warmth: warmthOf(this.state, CHAPTER.scene.warmth), fireLit: false, campfire: false, waterOut: false, lampLit: false, afterglow: false });
    }
    this.setupDebug();
    this.lastMs = performance.now();
    requestAnimationFrame(this.loop);
  }

  /* ============================ 布局 ============================ */

  onResize(cssW: number, cssH: number, dpr: number): void {
    this.stage.resize(cssW, cssH, dpr);
  }

  /* ============================ 主循环 ============================ */

  private loop = (ms: number): void => {
    const dt = this.lastMs ? Math.min(0.05, Math.max(0, (ms - this.lastMs) / 1000)) : 1 / 60;
    this.lastMs = ms;
    this.dim += (this.dimTarget - this.dim) * Math.min(1, dt * 8);
    const paused = this.overlay === 'pause' || (typeof document !== 'undefined' && document.hidden);
    const goal = this.goalDef();
    const view: StageView = {
      goal,
      overlayOpen: this.overlay !== 'none' || this.cutsceneActive,
      trayHotspotId: this.overlay === 'quiz' ? this.trayHotspotId : null,
      dim: this.dim,
      paused,
      lift: !this.cutsceneActive && (this.overlay === 'quiz' || this.overlay === 'invite') ? 124 : 0,
    };
    this.stage.frame(ms, this.state, view);
    this.syncHud(goal);
    this.maybeNudge(ms);
    requestAnimationFrame(this.loop);
  };

  private goalDef(): GoalLike {
    return currentGoal(this.state, CHAPTER.scene.goals);
  }

  private syncHud(goal: GoalLike): void {
    const iconName = goal.hotspot ? GOAL_ICON[goal.hotspot] ?? 'sparkles' : 'sparkles';
    const text = t(goal.textKey);
    const key = `${goal.id}|${text}|${iconName}|${this.state.settings.muted}`;
    if (key !== this.lastHudKey) {
      this.lastHudKey = key;
      this.ui.setHud({ goalId: goal.id, goalText: text, goalIcon: iconName, muted: this.state.settings.muted });
    }
    const hideForEndingFlow =
      (this.overlay === 'quiz' && this.quizCtx?.returnTo === 'ending') ||
      (this.overlay === 'invite' && this.inviteCtx?.returnTo === 'ending') ||
      (this.overlay === 'trace' && this.traceCtx?.returnTo === 'ending');
    const visible =
      this.state.started &&
      !this.cutsceneActive &&
      (this.overlay === 'none' || this.overlay === 'quiz' || this.overlay === 'invite') &&
      !hideForEndingFlow;
    if (visible !== this.lastHudVisible) {
      this.lastHudVisible = visible;
      this.ui.setHudVisible(visible);
    }
  }

  private maybeNudge(ms: number): void {
    if (this.overlay !== 'none' || this.cutsceneActive || !this.state.started) return;
    const idle = ms - this.lastActionAt;
    const next = this.nudgeCount === 0 ? 11000 : 15000;
    if (idle > next) {
      this.nudgeCount++;
      this.lastActionAt = ms;
      const goal = this.goalDef();
      const rid = goal.resident;
      if (rid) {
        this.stage.showBubble(rid, this.nextLine(rid), 0, 3.0);
        const d = def(rid);
        this.audio.babble(d.voiceBase, d.voiceRange, 3);
      }
    }
  }

  /* ============================ 文案 / 台词 ============================ */

  private nextLine(residentId: string): string {
    const d = def(residentId);
    const idx = this.bubbleRotation[residentId] ?? 0;
    this.bubbleRotation[residentId] = idx + 1;
    return pickResidentLine(d as unknown as ResidentLike, this.state, idx);
  }

  private bubbleText(key: string): string {
    const b = CHAPTER.bubbles[key];
    if (!b) return '';
    const idx = this.bubbleRotation['b_' + key] ?? 0;
    this.bubbleRotation['b_' + key] = idx + 1;
    return b.texts[idx % b.texts.length];
  }

  /* ============================ 输入 ============================ */

  private bindInput(): void {
    const c = this.stage.canvas;
    c.addEventListener('pointerdown', this.onCanvasDown);
    c.addEventListener('pointermove', this.onCanvasMove);
    c.addEventListener('pointerup', this.onCanvasUp);
    c.addEventListener('pointercancel', this.onCanvasUp);
    window.addEventListener('pagehide', () => this.saveNow());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.saveNow();
    });
  }

  private toastSaved(): void {
    this.store.save(this.state);
  }

  private onCanvasDown = (e: PointerEvent): void => {
    if (this.cutsceneActive) return;
    if (this.overlay === 'invite') {
      // 点卡片外：先这样，继续玩
      this.onInviteLater();
      return;
    }
    if (this.overlay !== 'none' || !this.state.started) return;
    if (e.button !== undefined && e.button !== 0) return;
    const [lx, ly] = this.stage.toLogical(e.clientX, e.clientY);
    const hit = this.stage.hitTest(lx, ly, this.state);
    this.lastActionAt = performance.now();
    this.nudgeCount = 0;
    if (hit.kind === 'log') {
      this.logPointer = { id: e.pointerId, startX: e.clientX, startY: e.clientY, dragging: false };
      try {
        this.stage.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      return;
    }
    this.handleHit(hit);
  };

  private onCanvasMove = (e: PointerEvent): void => {
    const lp = this.logPointer;
    if (!lp || e.pointerId !== lp.id) return;
    const dx = e.clientX - lp.startX;
    const dy = e.clientY - lp.startY;
    if (!lp.dragging && Math.hypot(dx, dy) > 9) {
      lp.dragging = true;
      this.stage.setLogDrag(0, 0, true);
      this.audio.sfx('tap');
    }
    if (lp.dragging) {
      const [wx, wy] = this.stage.clientToWorld(e.clientX, e.clientY);
      this.stage.setLogDrag(wx, wy, true);
    }
  };

  private onCanvasUp = (e: PointerEvent): void => {
    const lp = this.logPointer;
    if (!lp || e.pointerId !== lp.id) return;
    this.logPointer = null;
    try {
      this.stage.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (lp.dragging) {
      const [wx, wy] = this.stage.clientToWorld(e.clientX, e.clientY);
      this.stage.setLogDrag(0, 0, false);
      const [fx, fy] = this.stage.hotspotCenter('firePit');
      if (Math.hypot(wx - fx, wy - fy) <= 170) {
        this.doPlaceWood();
      } else {
        this.audio.sfx('bubble');
        this.stage.showBubble('ahe', this.bubbleText('woodReady'), 0, 2.6);
      }
    } else {
      // 点一下 = 把木料拿到火塘上方（再点一次或点火塘放下）
      this.logCarried = !this.logCarried;
      this.stage.setLogCarried(this.logCarried);
      this.audio.sfx('tap');
      if (this.logCarried) {
        this.audio.sfx('bubble');
        this.stage.showBubble('ahe', this.bubbleText('woodReady'), 0, 2.8);
      }
    }
    this.lastActionAt = performance.now();
  };

  private handleHit(hit: HitResult): void {
    switch (hit.kind) {
      case 'char': {
        const id = hit.id;
        const d = def(id);
        this.audio.sfx('bubble');
        this.audio.babble(d.voiceBase, d.voiceRange, 3);
        this.stage.notifyCharacterClick(id);
        this.stage.showBubble(id, this.nextLine(id), 0, 3.0);
        this.state = registerTap(this.state, Date.now());
        this.touchSave();
        // 帮助发现：点到“当前目标居民”时，替孩子把下一步打开
        const goal = this.goalDef();
        if (goal.resident === id) {
          if (goal.id === 'campfire') {
            if (this.state.chars.mu.recognized && !this.state.flags.woodAtPit) {
              this.schedule(0.8, () => {
                if (this.overlay === 'none' && !this.cutsceneActive) this.doPlaceWood();
              });
            }
          } else if (goal.hotspot) {
            const hs = CHAPTER.scene.hotspots.find((h) => h.id === goal.hotspot);
            if (hs && hotspotUnlocked(this.state, hs)) {
              const cp = this.state.chars[hs.charId];
              if (!cp.recognized) {
                this.schedule(0.7, () => {
                  if (this.overlay === 'none' && !this.cutsceneActive) this.openQuiz(hs.charId, hs.id);
                });
              } else if (!cp.traced) {
                this.schedule(0.7, () => {
                  if (this.overlay === 'none' && !this.cutsceneActive) this.openInvite(hs.charId, 'none');
                });
              }
            }
          }
        }
        break;
      }
      case 'hotspot':
        this.handleHotspot(hit.id);
        break;
      case 'boat': {
        this.stage.notifyBoatClick();
        this.audio.sfx('splash');
        this.audio.babble(320, 60, 2);
        this.state = registerTap(this.state, Date.now());
        this.touchSave();
        break;
      }
      case 'ground':
      default: {
        if (this.logCarried) {
          this.logCarried = false;
          this.stage.setLogCarried(false);
        }
        break;
      }
    }
  }

  private handleHotspot(id: string): void {
    const h = CHAPTER.scene.hotspots.find((x) => x.id === id);
    if (!h) return;
    this.state = registerTap(this.state, Date.now());
    this.touchSave();
    const goal = this.goalDef();
    if (!hotspotUnlocked(this.state, h as unknown as HotspotLike)) {
      const b = CHAPTER.bubbles[h.lockedBubble];
      if (b) {
        this.stage.showBubble(b.resident, this.bubbleText(h.lockedBubble), 0, 3.0);
        const d = def(b.resident);
        this.audio.babble(d.voiceBase, d.voiceRange, 3);
        this.audio.sfx('bubble');
      }
      return;
    }
    // 收尾之后点码头灯：重新打开收尾卡片（方便“再玩一会儿 / 保存 / 结束”）
    if (id === 'lamp' && this.state.flags.lampLit && this.state.flags.endingSeen) {
      this.openEndingCard();
      return;
    }
    const charId = h.charId;
    const cp = this.state.chars[charId];
    if (!cp.recognized) {
      this.openQuiz(charId, id);
      return;
    }
    // 已认读：木料可拿/可放
    if (id === 'woodRack' && !this.state.flags.woodAtPit) {
      this.logCarried = true;
      this.stage.setLogCarried(true);
      this.audio.sfx('tap');
      this.audio.sfx('bubble');
      this.stage.showBubble('ahe', this.bubbleText('woodReady'), 0, 2.8);
      return;
    }
    if (id === 'firePit' && goal.id === 'campfire' && this.state.chars.mu.recognized && !this.state.flags.woodAtPit) {
      this.doPlaceWood();
      return;
    }
    if (!cp.traced) {
      if (charId === 'nuan') return;
      this.openInvite(charId, 'none');
      return;
    }
    // 已经描过：小惊喜（闪光 + 一句台词）
    this.audio.sfx('sparkle');
    const rid = HOTSPOT_RESIDENT[id] ?? 'anuo';
    this.stage.showBubble(rid, this.nextLine(rid), 0, 2.6);
    const d = def(rid);
    this.audio.babble(d.voiceBase, d.voiceRange, 3);
  }

  /* ============================ 认读 ============================ */

  private openQuiz(charId: CharId, hotspotId: string | null, returnTo: 'none' | 'ending' = 'none'): void {
    const ch = CHARS_BY_ID[charId];
    if (!ch) return;
    this.quizCtx = { charId, hotspotId, returnTo };
    this.overlay = 'quiz';
    this.trayHotspotId = hotspotId;
    this.lastActionAt = performance.now();
    this.nudgeCount = 0;
    const hint = hintLevel(this.state.chars[charId].wrongPicks);
    this.ui.showQuiz({ charId, hint, options: ch.quizOptions });
    this.audio.sfx('open');
    this.audio.voice(ch.quizVoice, { delay: 0.38, fallbackSfx: 'star' });
    this.touchSave();
  }

  private onQuizListen(): void {
    const ctx = this.quizCtx;
    if (!ctx || this.overlay !== 'quiz') return;
    const ch = CHARS_BY_ID[ctx.charId];
    this.audio.sfx('tap');
    this.audio.voice(ch.quizVoice, { delay: 0.05, fallbackSfx: 'star' });
  }

  private onQuizPick(glyph: string): void {
    const ctx = this.quizCtx;
    if (!ctx || this.overlay !== 'quiz') return;
    const ch = CHARS_BY_ID[ctx.charId];
    this.lastActionAt = performance.now();
    this.nudgeCount = 0;
    if (glyph !== ch.char) {
      this.state = registerWrongPick(this.state, ctx.charId, Date.now());
      const hint = hintLevel(this.state.chars[ctx.charId].wrongPicks);
      this.ui.quizWrong(glyph, hint);
      this.audio.sfx('wrong');
      this.audio.voice(ch.quizVoice, { delay: 0.5, fallbackSfx: 'star' });
      this.touchSave();
      return;
    }
    this.finishQuizCorrect(ctx, ch.char, glyph);
  }

  private finishQuizCorrect(ctx: { charId: CharId; hotspotId: string | null; returnTo: 'none' | 'ending' }, char: string, glyph: string): void {
    const res = recognize(this.state, ctx.charId, Date.now());
    if (!res.ok) {
      console.warn('[controller] recognize rejected', ctx.charId, res.reason);
      return;
    }
    this.state = res.state;
    this.ui.quizCorrect(glyph);
    this.audio.sfx('cardPick');
    const ch = CHARS_BY_ID[ctx.charId];
    this.audio.voice(ch.voice, { delay: 0.45, fallbackSfx: 'star' });
    this.playEvents(res.events);
    const returnTo = ctx.returnTo;
    this.quizCtx = null;
    this.touchSave();
    this.schedule(0.78, () => {
      if (this.overlay !== 'quiz') return;
      this.ui.hideQuiz();
      this.trayHotspotId = null;
      this.overlay = 'none';
      this.afterRecognized(ctx.charId, returnTo);
    });
    void char;
  }

  private afterRecognized(charId: CharId, returnTo: 'none' | 'ending'): void {
    if (charId === 'deng') {
      // 灯亮 → 收尾镜头由 lampLit 事件排程触发
      return;
    }
    if (charId === 'nuan') {
      this.schedule(0.55, () => {
        if (this.overlay === 'none' && !this.cutsceneActive) this.openInvite('nuan', 'ending');
      });
      return;
    }
    if (returnTo === 'ending') {
      this.schedule(0.3, () => this.openEndingCard());
      return;
    }
    // 认读即可用，世界变化已经开始；稍后温柔邀请描红升级（可拒绝，不拦着玩）
    this.schedule(1.25, () => {
      if (this.overlay !== 'none' || this.cutsceneActive) return;
      if (!this.state.chars[charId].traced) this.openInvite(charId, 'none');
    });
  }

  private onQuizSkip(): void {
    const ctx = this.quizCtx;
    if (!ctx || this.overlay !== 'quiz') return;
    this.quizCtx = null;
    this.state = registerSkip(this.state, Date.now());
    this.ui.hideQuiz();
    this.trayHotspotId = null;
    this.overlay = 'none';
    this.audio.sfx('tap');
    this.touchSave();
    if (ctx.returnTo === 'ending') this.openEndingCard();
  }

  /* ============================ 描红升级 ============================ */

  private openInvite(charId: CharId, returnTo: 'none' | 'ending'): void {
    if (this.overlay !== 'none' && this.overlay !== 'invite') return;
    if (this.state.chars[charId].traced) {
      if (returnTo === 'ending') this.openEndingCard();
      return;
    }
    this.inviteCtx = { charId, returnTo };
    this.overlay = 'invite';
    this.ui.showInvite(charId);
    this.audio.sfx('open');
    this.audio.voice(t('invite.voice'), { delay: 0.42, fallbackSfx: 'star' });
  }

  private onInviteTrace(): void {
    const ctx = this.inviteCtx;
    if (!ctx || this.overlay !== 'invite') return;
    this.inviteCtx = null;
    this.ui.hideInvite();
    this.openTrace(ctx.charId, ctx.returnTo);
  }

  private onInviteLater(): void {
    const ctx = this.inviteCtx;
    if (!ctx || this.overlay !== 'invite') return;
    this.inviteCtx = null;
    this.ui.hideInvite();
    this.overlay = 'none';
    this.audio.sfx('tap');
    if (ctx.returnTo === 'ending') this.schedule(0.25, () => this.openEndingCard());
  }

  private openTrace(charId: CharId, returnTo: 'none' | 'ending'): void {
    this.traceCtx = { charId, returnTo };
    this.overlay = 'trace';
    this.dimTarget = 0.5;
    this.lastActionAt = performance.now();
    this.ui.showTrace(charId);
    this.audio.sfx('page');
  }

  private onTraceFinished(assisted: boolean): void {
    const ctx = this.traceCtx;
    if (!ctx || this.overlay !== 'trace') return;
    this.schedule(1.25, () => {
      if (this.traceCtx !== ctx) return;
      this.completeTrace(ctx, assisted);
    });
  }

  private completeTrace(ctx: { charId: CharId; returnTo: 'none' | 'ending' }, assisted: boolean): void {
    const r = traceDone(this.state, ctx.charId, assisted, Date.now());
    this.traceCtx = null;
    if (this.overlay === 'trace') {
      this.ui.hideTrace();
      this.dimTarget = 0;
      this.overlay = 'none';
    }
    if (!r.ok) {
      console.warn('[controller] traceDone rejected', ctx.charId, r.reason);
      if (ctx.returnTo === 'ending') this.openEndingCard();
      return;
    }
    this.state = r.state;
    this.playEvents(r.events);
    this.touchSave();
    if (ctx.returnTo === 'ending') {
      this.schedule(2.0, () => {
        if (this.overlay === 'none') this.openEndingCard();
      });
    } else {
      this.schedule(1.1, () => {
        if (this.overlay !== 'none' || this.cutsceneActive) return;
        if (ctx.charId === 'deng') return;
        const rid = CHAR_RESIDENT[ctx.charId];
        this.stage.showBubble(rid, this.nextLine(rid), 0, 2.8);
      });
    }
  }

  private onTraceSkip(): void {
    const ctx = this.traceCtx;
    if (!ctx || this.overlay !== 'trace') return;
    this.traceCtx = null;
    this.ui.hideTrace();
    this.dimTarget = 0;
    this.overlay = 'none';
    this.state = registerSkip(this.state, Date.now());
    this.audio.sfx('tap');
    this.touchSave();
    if (ctx.returnTo === 'ending') this.schedule(0.25, () => this.openEndingCard());
  }

  /* ============================ 木 + 火 组合 ============================ */

  private doPlaceWood(): void {
    const r = placeWood(this.state, Date.now());
    if (!r.ok) {
      console.warn('[controller] placeWood rejected', r.reason);
      return;
    }
    this.state = r.state;
    this.logCarried = false;
    this.stage.setLogCarried(false);
    this.stage.setLogDrag(0, 0, false);
    this.playEvents(r.events);
    this.touchSave();
  }

  onTraceStroke(): void {
    this.audio.sfx('stroke');
  }

  onTraceStrokeDone(): void {
    this.audio.sfx('strokeDone');
  }

  /* ============================ 事件 → 音频 / 气泡 / 演出 ============================ */

  private playEvents(events: GameEvent[]): void {
    this.stage.onEvents(events, this.state);
    for (const ev of events) this.handleEvent(ev);
    this.applyMix();
  }

  private handleEvent(ev: GameEvent): void {
    switch (ev.type) {
      case 'fireLit': {
        this.audio.sfx('fireLight');
        this.schedule(2.0, () => {
          this.stage.showBubble('anuo', this.bubbleText('fire'), 0, 3.0);
          this.audio.sfx('characterHappy');
        });
        break;
      }
      case 'waterOut': {
        this.audio.sfx('waterOut');
        this.schedule(3.3, () => {
          this.stage.showBubble('ali', this.bubbleText('water'), 0, 3.0);
          this.audio.sfx('characterHappy');
        });
        break;
      }
      case 'woodPlaced': {
        this.audio.sfx('woodPlace');
        break;
      }
      case 'campfire': {
        this.audio.sfx('campfire');
        this.schedule(0.9, () => this.audio.sfx('characterHappy'));
        this.schedule(1.5, () => this.stage.showBubble('ahe', this.bubbleText('campfire'), 0, 2.6));
        this.schedule(2.2, () => {
          const lg = residentView(def('xiaoman'), this.state).texts;
          this.stage.showBubble('xiaoman', lg[0] ?? '', 0, 3.0);
          this.audio.babble(def('xiaoman').voiceBase, 90, 3);
        });
        break;
      }
      case 'lampLit': {
        this.audio.sfx('lampLight');
        this.schedule(1.4, () => this.stage.showBubble('xiaoman', this.bubbleText('lampLit'), 0, 3.2));
        this.schedule(1.05, () => this.beginEndingSequence());
        break;
      }
      case 'stoneRing': {
        this.audio.sfx('sparkle');
        this.schedule(0.7, () => this.stage.showBubble('ali', this.bubbleText('stones'), 0, 2.8));
        break;
      }
      case 'stoneLantern': {
        this.audio.sfx('sparkle');
        this.schedule(0.9, () => this.stage.showBubble('ahe', this.bubbleText('stoneLantern'), 0, 2.8));
        break;
      }
      case 'dolls': {
        this.audio.sfx('sparkle');
        this.schedule(0.7, () => this.stage.showBubble('xiaoman', this.bubbleText('dolls'), 0, 2.8));
        break;
      }
      case 'bunting': {
        this.audio.sfx('sparkle');
        this.schedule(0.9, () => this.stage.showBubble('anuo', this.bubbleText('bunting'), 0, 2.8));
        break;
      }
      case 'afterglow': {
        this.audio.sfx('characterHappy');
        this.schedule(0.5, () => this.ui.showNarration(CHAPTER.ending.afterglowNarration, true, 3200));
        this.schedule(1.0, () => this.stage.showBubble('ahe', this.bubbleText('afterglow'), 0, 3.0));
        break;
      }
      case 'traceUpgraded': {
        this.audio.sfx('traceDone');
        if (ev.charId === 'huo' || ev.charId === 'shui' || ev.charId === 'mu' || ev.charId === 'deng') {
          const rid = CHAR_RESIDENT[ev.charId];
          this.schedule(0.85, () => {
            this.audio.sfx('characterHappy');
            this.stage.showBubble(rid, this.nextLine(rid), 0, 2.8);
          });
        }
        break;
      }
      default:
        break;
    }
  }

  private applyMix(): void {
    const f = this.state.flags;
    this.audio.setMix({
      warmth: warmthOf(this.state, CHAPTER.scene.warmth),
      fireLit: f.fireLit,
      campfire: f.campfire,
      waterOut: f.waterOut,
      lampLit: f.lampLit,
      afterglow: f.afterglow,
    });
  }

  /* ============================ 收尾 ============================ */

  private beginEndingSequence(): void {
    if (this.cutsceneActive) return;
    const c = CHAPTER.ending.camera;
    this.cutsceneActive = true;
    this.overlay = 'none';
    this.trayHotspotId = null;
    this.ui.hideAllOverlays();
    this.ui.setHudVisible(false);
    this.lastHudVisible = false;
    this.dimTarget = 0;
    this.stage.startCutscene();
    this.ui.showNarration(CHAPTER.ending.narration, false, (c.duration + c.hold + 0.35) * 1000);
    this.audio.voice(CHAPTER.ending.voice, { delay: 0.6, fallbackSfx: 'star' });
    this.schedule(c.duration + c.hold + 0.1, () => this.finishEndingSequence());
    this.touchSave();
  }

  private onCutsceneDone(): void {
    const r = markEndingSeen(this.state, Date.now());
    if (r.ok) {
      this.state = r.state;
      this.touchSave();
    }
  }

  private finishEndingSequence(): void {
    if (this.overlay !== 'none' || !this.state.flags.lampLit) return;
    this.cutsceneActive = false;
    this.ui.hideNarration();
    this.openEndingCard();
  }

  private openEndingCard(): void {
    this.overlay = 'ending';
    this.trayHotspotId = null;
    this.ui.hideNarration();
    this.ui.setHudVisible(false);
    this.lastHudVisible = false;
    this.ui.showEnding({ warmDone: this.state.flags.afterglow, recognized: countRecognized(this.state) });
    this.audio.sfx('open');
  }

  private onPlayMore(): void {
    if (this.overlay !== 'ending') return;
    this.ui.hideEnding();
    this.overlay = 'none';
    this.cutsceneActive = false;
    this.stage.endCutscene();
    this.audio.sfx('tap');
    this.lastActionAt = performance.now();
    this.schedule(1.0, () => {
      if (this.overlay !== 'none' || this.cutsceneActive) return;
      this.stage.showBubble('ahe', this.nextLine('ahe'), 0, 3.0);
      this.audio.sfx('note');
    });
  }

  private onSave(): void {
    const ok = this.saveNow();
    this.audio.sfx('saved');
    this.ui.toast(ok || !this.store.persistent ? t('ending.saved') : t('errors.saveFailed'), ok ? 'check' : 'sparkles', 1800);
  }

  private onEndDay(): void {
    if (this.overlay !== 'ending') return;
    this.ui.hideEnding();
    this.overlay = 'none';
    if (this.state.miniGame.done) {
      this.openSummary();
      return;
    }
    const r = startMiniGame(this.state, Date.now());
    if (!r.ok) {
      this.openSummary();
      return;
    }
    this.state = r.state;
    this.overlay = 'minigame';
    this.ui.setHudVisible(false);
    this.lastHudVisible = false;
    this.ui.showMinigame(this.miniView());
    this.audio.sfx('page');
    this.audio.voice(CHAPTER.minigame.voice, { delay: 0.5, fallbackSfx: 'star' });
    this.touchSave();
  }

  private onWarmChip(): void {
    if (this.overlay !== 'ending') return;
    if (this.state.flags.afterglow || this.state.chars.nuan.recognized) {
      if (!this.state.chars.nuan.traced) this.openInvite('nuan', 'ending');
      return;
    }
    this.ui.hideEnding();
    this.openQuiz('nuan', null, 'ending');
  }

  /* ============================ 收尾 3 字小游戏 ============================ */

  private miniView() {
    const mg = this.state.miniGame;
    const rounds = CHAPTER.minigame.rounds;
    const cur = rounds[Math.min(mg.round, rounds.length - 1)];
    return {
      roundIdx: Math.min(mg.round, rounds.length - 1),
      glyph: cur.glyph,
      charId: cur.charId,
      options: cur.options,
      hint: hintLevel(mg.wrong),
      solved: [...mg.solved],
      total: rounds.length,
    };
  }

  private onMiniPick(glyph: string): void {
    if (this.overlay !== 'minigame' || !this.state.miniGame.active) return;
    const rounds = CHAPTER.minigame.rounds;
    const roundIdx = this.state.miniGame.round;
    const cur = rounds[roundIdx];
    if (!cur) return;
    this.lastActionAt = performance.now();
    const r = answerMiniGame(this.state, glyph, rounds, Date.now());
    if (!r.ok) {
      this.state = r.state;
      const hint = hintLevel(this.state.miniGame.wrong);
      this.ui.minigameWrong(glyph, hint);
      this.audio.sfx('wrong');
      this.audio.voice(CHARS_BY_ID[cur.charId].quizVoice, { delay: 0.55, fallbackSfx: 'star' });
      this.touchSave();
      return;
    }
    this.state = r.state;
    this.ui.minigameCorrect(glyph, roundIdx);
    this.audio.sfx('cardPick');
    this.audio.voice(CHARS_BY_ID[cur.charId].voice, { delay: 0.35, fallbackSfx: 'star' });
    this.touchSave();
    if (this.state.miniGame.done) {
      this.schedule(1.35, () => {
        if (this.overlay !== 'minigame') return;
        this.ui.showMinigameDone(rounds.map((x) => x.glyph));
        this.audio.sfx('traceDone');
        this.audio.voice(CHAPTER.minigame.thanksVoice, { delay: 0.6, fallbackSfx: 'star' });
      });
    } else {
      this.schedule(1.05, () => {
        if (this.overlay !== 'minigame' || this.state.miniGame.done) return;
        this.ui.showMinigame(this.miniView());
        const next = rounds[this.state.miniGame.round];
        if (next) this.audio.voice(CHARS_BY_ID[next.charId].quizVoice, { delay: 0.4, fallbackSfx: 'star' });
      });
    }
  }

  private onMiniListen(): void {
    const cur = CHAPTER.minigame.rounds[this.state.miniGame.round];
    if (!cur) return;
    this.audio.sfx('tap');
    this.audio.voice(CHARS_BY_ID[cur.charId].quizVoice, { delay: 0.05, fallbackSfx: 'star' });
  }

  private onMiniSkip(): void {
    if (this.overlay !== 'minigame') return;
    this.audio.sfx('tap');
    this.openSummary();
  }

  private onMiniBack(): void {
    if (this.overlay !== 'minigame') return;
    this.audio.sfx('tap');
    this.openSummary();
  }

  /* ============================ 晚安总结 ============================ */

  private openSummary(): void {
    const fin = finishMiniGame(this.state, Date.now());
    if (fin.ok) this.state = fin.state;
    const ms = markSummarySeen(this.state, Date.now());
    if (ms.ok) this.state = ms.state;
    this.overlay = 'summary';
    this.ui.setHudVisible(false);
    this.lastHudVisible = false;
    this.ui.showSummary(this.state);
    this.audio.sfx('saved');
    this.touchSave();
  }

  private onSummaryPlay(): void {
    if (this.overlay !== 'summary') return;
    this.ui.hideSummary();
    this.overlay = 'none';
    this.cutsceneActive = false;
    this.stage.endCutscene();
    this.audio.sfx('tap');
    this.lastActionAt = performance.now();
    this.schedule(0.9, () => {
      if (this.overlay === 'none' && !this.cutsceneActive) this.stage.showBubble('xiaoman', this.nextLine('xiaoman'), 0, 3.0);
    });
  }

  private onSummaryClear(): void {
    this.resetGame(false);
  }

  /* ============================ 开始 / 暂停 / 重来 ============================ */

  private onStart(): void {
    if (this.overlay !== 'start') return;
    const isContinue = this.state.started;
    void this.audio.unlock().then((ok) => {
      if (!ok) {
        this.ui.toast(t('errors.noAudio'), 'soundOff', 2600);
      } else {
        this.audio.applySettings({ muted: this.state.settings.muted, volume: this.state.settings.volume });
        this.audio.preloadVoices();
        this.audio.setMix({
          warmth: warmthOf(this.state, CHAPTER.scene.warmth),
          fireLit: this.state.flags.fireLit,
          campfire: this.state.flags.campfire,
          waterOut: this.state.flags.waterOut,
          lampLit: this.state.flags.lampLit,
          afterglow: this.state.flags.afterglow,
        });
        if (!isContinue) {
          this.audio.sfx('open');
          this.audio.voice(t('welcomeVoice'), { delay: 0.75, fallbackSfx: 'star' });
        } else {
          this.audio.sfx('saved');
        }
      }
    });
    if (!this.state.started) {
      const r = startGame(this.state, Date.now());
      if (r.ok) this.state = r.state;
    }
    this.overlay = 'none';
    this.ui.hideStart();
    this.lastHudVisible = null;
    this.startedAtMs = performance.now();
    this.lastActionAt = performance.now();
    this.nudgeCount = 0;
    if (!isContinue) {
      this.schedule(0.9, () => {
        if (this.overlay === 'none' && !this.cutsceneActive) this.stage.showBubble('anuo', this.bubbleText('welcome'), 0, 3.4);
      });
      this.saveNow();
    } else {
      this.ui.toast(t('continue'), 'play', 1300);
      this.saveNow();
    }
  }

  private onStartFresh(): void {
    this.resetGame(true);
  }

  private onPause(): void {
    if (this.overlay !== 'none' || this.cutsceneActive || !this.state.started) return;
    this.overlay = 'pause';
    this.ui.showPause();
    this.audio.sfx('open');
    this.audio.setPaused(true);
    this.saveNow();
  }

  private onResume(): void {
    if (this.overlay !== 'pause') return;
    this.overlay = 'none';
    this.ui.hidePause();
    this.audio.setPaused(false);
    this.audio.sfx('tap');
    this.lastActionAt = performance.now();
  }

  private onRestart(): void {
    this.audio.setPaused(false);
    this.resetGame(true);
  }

  private onSound(): void {
    const r = setSettings(this.state, { muted: !this.state.settings.muted }, Date.now());
    this.state = r.state;
    this.audio.applySettings({ muted: this.state.settings.muted });
    this.ui.toast(this.state.settings.muted ? t('hud.muted') : t('hud.unmuted'), this.state.settings.muted ? 'soundOff' : 'soundOn', 1400);
    this.touchSave();
  }

  private resetGame(autoStart: boolean): void {
    this.clearTimers();
    this.gen++;
    this.stage.endCutscene();
    this.cutsceneActive = false;
    this.stage.clearBubbles();
    const r = resetState(this.state, Date.now());
    this.state = r.state;
    this.logCarried = false;
    this.logPointer = null;
    this.stage.setLogCarried(false);
    this.stage.setLogDrag(0, 0, false);
    this.trayHotspotId = null;
    this.quizCtx = null;
    this.inviteCtx = null;
    this.traceCtx = null;
    this.dimTarget = 0;
    this.charClicks = {};
    this.bubbleRotation = {};
    this.stage.endCutscene();
    this.stage.syncFromState(this.state, true);
    this.ui.hideAllOverlays();
    this.ui.hideNarration();
    this.audio.setPaused(false);
    this.store.clear();
    this.applyMix();
    this.lastHudKey = '';
    this.lastHudVisible = null;
    if (autoStart) {
      const s = startGame(this.state, Date.now());
      if (s.ok) this.state = s.state;
      this.overlay = 'none';
      this.ui.hideStart();
      this.audio.sfx('page');
      this.ui.toast(t('restart'), 'play', 1500);
      this.saveNow();
      this.lastActionAt = performance.now();
      this.nudgeCount = 0;
      this.schedule(0.7, () => {
        this.stage.showBubble('anuo', this.bubbleText('welcome'), 0, 3.2);
        this.audio.voice(t('welcomeVoice'), { delay: 0.2, fallbackSfx: 'star' });
      });
    } else {
      this.overlay = 'start';
      this.ui.showStart({ hasSave: false });
    }
  }

  /* ============================ 计时器 / 存档 ============================ */

  private schedule(delaySec: number, fn: () => void): void {
    const g = this.gen;
    const id = window.setTimeout(() => {
      this.timers = this.timers.filter((x) => x.id !== id);
      if (g !== this.gen) return;
      fn();
    }, Math.max(0, delaySec * 1000));
    this.timers.push({ id, gen: g });
  }

  private clearTimers(): void {
    for (const tm of this.timers) window.clearTimeout(tm.id);
    this.timers = [];
  }

  private touchSave(): void {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveNow(), 140);
  }

  private saveNow(): boolean {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    if (!this.state.started) return false;
    this.state = { ...this.state, updatedAt: Date.now() };
    return this.store.save(this.state);
  }

  /* ============================ 调试 / 自动化接口 ============================ */

  private setupDebug(): void {
    const api = {
      version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0',
      getState: () => JSON.parse(JSON.stringify(this.state)) as GameState,
      getOverlay: () => this.overlay,
      isCutscene: () => this.cutsceneActive || this.stage.isCutsceneActive(),
      getGoal: () => {
        const g = this.goalDef();
        return { id: g.id, hotspot: g.hotspot, resident: g.resident, text: t(g.textKey) };
      },
      hotspotClient: (id: string) => {
        const [x, y] = this.stage.hotspotCenter(id);
        return this.stage.worldToClient(x, y);
      },
      actorClient: (id: 'anuo' | 'ali' | 'xiaoman' | 'ahe') => {
        const [x, y] = this.stage.actorCenter(id);
        return this.stage.worldToClient(x, y);
      },
      logClient: () => {
        const [x, y] = this.stage.logTokenPos(this.state);
        return this.stage.worldToClient(x, y);
      },
      fireClient: () => {
        const [x, y] = this.stage.hotspotCenter('firePit');
        return this.stage.worldToClient(x, y);
      },
      getQuiz: () => this.ui.getQuizState(),
      getStrokes: (charId: string) => (CHARS_BY_ID as Record<string, { strokes: number[][][] } | undefined>)[charId]?.strokes ?? [],
      getStageDebug: () => this.stage.getDebug(),
      getAudioUnlocked: () => this.audio.unlocked,
      getVisibleOverlays: () => this.ui.visibleOverlays(),
    };
    (window as unknown as Record<string, unknown>).__campfire = api;
  }
}

export { STRINGS };
