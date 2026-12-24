/** 入口：装配 Stage / AudioEngine / Ui / GameController，负责舞台等比适配与启动占位。 */
import '../ui/styles.css';
import { AUDIO, CHAPTER, STRINGS, t } from '../content';
import { AudioEngine } from '../audio/engine';
import { Stage } from '../render';
import { Ui, type UiCallbacks } from '../ui/ui';
import { GameController } from './controller';

function fitStage(stageEl: HTMLElement, onResize: (cssW: number, cssH: number, dpr: number) => void): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // 平板/小屏收紧留白，保证 1024×768 下主控件渲染尺寸仍然 ≥64 CSS px
  const margin = Math.min(vw, vh) < 800 || vw < 1100 ? 12 : 26;
  const s = Math.max(0.2, Math.min((vw - margin * 2) / 1280, (vh - margin * 2) / 720));
  const left = (vw - 1280 * s) / 2;
  const top = (vh - 720 * s) / 2;
  stageEl.style.transform = `translate(${left}px, ${top}px) scale(${s})`;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  onResize(1280 * s, 720 * s, dpr);
}

function fatal(message: string): void {
  const boot = document.getElementById('boot');
  if (boot) {
    boot.classList.remove('gone');
    boot.textContent = message;
  }
}

function start(): void {
  const stageEl = document.getElementById('stage') as HTMLElement | null;
  const canvas = document.getElementById('scene') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui') as HTMLElement | null;
  const bootEl = document.getElementById('boot');
  if (!stageEl || !canvas || !uiRoot) {
    fatal('页面缺少必要的元素，刷新一下再试试吧。');
    return;
  }
  if (!canvas.getContext('2d')) {
    fatal(t('errors.noCanvas'));
    return;
  }

  let ctrl: GameController | null = null;
  const call = <K extends keyof UiCallbacks>(name: K) => (...args: Parameters<UiCallbacks[K]>) => {
    const fn = ctrl ? (ctrl as unknown as Record<string, (...a: unknown[]) => void>)[name as string] : undefined;
    if (fn) fn.apply(ctrl, args as unknown[]);
  };
  const cb: UiCallbacks = {
    onStart: call('onStart'),
    onStartFresh: call('onStartFresh'),
    onSound: call('onSound'),
    onPause: call('onPause'),
    onResume: call('onResume'),
    onRestart: call('onRestart'),
    onQuizPick: call('onQuizPick'),
    onQuizSkip: call('onQuizSkip'),
    onQuizListen: call('onQuizListen'),
    onInviteTrace: call('onInviteTrace'),
    onInviteLater: call('onInviteLater'),
    onTraceFinished: call('onTraceFinished'),
    onTraceSkip: call('onTraceSkip'),
    onTraceStroke: call('onTraceStroke'),
    onTraceStrokeDone: call('onTraceStrokeDone'),
    onPlayMore: call('onPlayMore'),
    onSave: call('onSave'),
    onEndDay: call('onEndDay'),
    onWarmChip: call('onWarmChip'),
    onMiniPick: call('onMiniPick'),
    onMiniListen: call('onMiniListen'),
    onMiniSkip: call('onMiniSkip'),
    onMiniBack: call('onMiniBack'),
    onSummaryPlay: call('onSummaryPlay'),
    onSummaryClear: call('onSummaryClear'),
  };

  try {
    const stage = new Stage(canvas, { chapters: CHAPTER, strings: STRINGS });
    const audio = new AudioEngine(AUDIO);
    const ui = new Ui(stageEl, uiRoot, cb);
    ctrl = new GameController(stage, audio, ui);
    const applyFit = () => fitStage(stageEl, (w, h, dpr) => ctrl!.onResize(w, h, dpr));
    applyFit();
    let fitRaf = 0;
    window.addEventListener('resize', () => {
      cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(applyFit);
    });
    window.addEventListener('orientationchange', () => {
      cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(() => requestAnimationFrame(applyFit));
    });

    ctrl.boot();
    // 等第一帧真正画出来后再淡出启动占位，避免首屏闪一下白/深色
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        bootEl?.classList.add('gone');
      }),
    );
  } catch (e) {
    console.error('[campfire] boot failed', e);
    fatal(t('errors.noCanvas'));
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
