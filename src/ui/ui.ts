/**
 * DOM 覆盖层：开始页、极简 HUD、认读托盘、描红升级邀请、描红界面、收尾横幅、收尾小游戏、晚安总结、暂停、提示条、旁白。
 * 所有文案来自 content/strings.json 与 chapters.json；UI 不直接改状态，只通过 UiCallbacks 回调控制器。
 */
import { CHAPTER, CHARS, CHARS_BY_ID, glyphInfo, t } from '../content';
import type { CharId, GameState } from '../core';
import type { CharEntry } from '../content/schema';
import { CHAR_IDS } from '../core/types';
import { icon } from './icons';
import { TracingView } from './tracing';

export interface UiCallbacks {
  onStart(): void;
  onStartFresh(): void;
  onSound(): void;
  onPause(): void;
  onResume(): void;
  onRestart(): void;
  onQuizPick(glyph: string): void;
  onQuizSkip(): void;
  onQuizListen(): void;
  onInviteTrace(): void;
  onInviteLater(): void;
  onTraceFinished(assisted: boolean): void;
  onTraceSkip(): void;
  onTraceStroke(): void;
  onTraceStrokeDone(): void;
  onPlayMore(): void;
  onSave(): void;
  onEndDay(): void;
  onWarmChip(): void;
  onMiniPick(glyph: string): void;
  onMiniListen(): void;
  onMiniSkip(): void;
  onMiniBack(): void;
  onSummaryPlay(): void;
  onSummaryClear(): void;
}

const PIC_ICON: Record<string, string> = {
  fire: 'fire',
  water: 'water',
  wood: 'wood',
  stone: 'stone',
  lamp: 'lamp',
  people: 'people',
  warm: 'warm',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

function lanternSvg(lit: boolean): string {
  const body = lit ? '#ffd27a' : '#e9dcc6';
  const core = lit ? '#fff6d8' : 'transparent';
  return `<svg viewBox="0 0 92 122" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    ${lit ? '<circle cx="46" cy="60" r="46" fill="#ffe08a" opacity="0.35"/>' : ''}
    <path d="M46 2v14" stroke="#3a2a22" stroke-width="4"/>
    <rect x="27" y="14" width="38" height="10" rx="4.5" fill="#5a4038" stroke="#3a2a22" stroke-width="3"/>
    <path d="M20 26h52l8 34-8 34H20l-8-34z" fill="${body}" stroke="#3a2a22" stroke-width="4"/>
    <ellipse cx="46" cy="60" rx="14" ry="22" fill="${core}" opacity="${lit ? 0.9 : 0}"/>
    <path d="M30 26c-2 20-2 46 0 68M46 26v68M62 26c2 20 2 46 0 68M16 46h60M14 74h64" stroke="#3a2a22" stroke-width="2.4" opacity="0.28"/>
    <rect x="32" y="92" width="28" height="10" rx="4.5" fill="#5a4038" stroke="#3a2a22" stroke-width="3"/>
    <path d="M46 102v10" stroke="#e2603f" stroke-width="4"/>
    <circle cx="46" cy="116" r="5" fill="#ffd27a" stroke="#3a2a22" stroke-width="2.6"/>
  </svg>`;
}

export class Ui {
  private stage: HTMLElement;
  private root: HTMLElement;
  private cb: UiCallbacks;
  private traceView: TracingView | null = null;
  private toastTimer = 0;
  private narrationTimer = 0;
  private goalPopTimer = 0;
  private lastGoalId = '';

  // 静态骨架
  private elHud!: HTMLElement;
  private elGoalPill!: HTMLElement;
  private elGoalIcon!: HTMLElement;
  private elGoalText!: HTMLElement;
  private elSoundBtn!: HTMLButtonElement;
  private elPauseBtn!: HTMLButtonElement;

  private elStart!: HTMLElement;
  private elStartBtn!: HTMLButtonElement;
  private elStartAlt!: HTMLElement;
  private elStartHint!: HTMLElement;

  private elTray!: HTMLElement;
  private elTrayPic!: HTMLElement;
  private elTrayPinyin!: HTMLElement;
  private elTrayListen!: HTMLButtonElement;
  private elTraySub!: HTMLElement;
  private elTrayOptions!: HTMLElement;
  private elTraySkip!: HTMLButtonElement;

  private elInvite!: HTMLElement;
  private elInviteTitle!: HTMLElement;
  private elInviteSub!: HTMLElement;
  private elInviteTrace!: HTMLButtonElement;
  private elInviteWisp!: HTMLElement;

  private elTrace!: HTMLElement;
  private elTraceTitle!: HTMLElement;
  private elTraceProgress!: HTMLElement;
  private elTraceHint!: HTMLElement;
  private elTraceCanvas!: HTMLCanvasElement;
  private elTraceDone!: HTMLElement;
  private elTraceSkip!: HTMLButtonElement;
  private elTraceAssist!: HTMLButtonElement;

  private elEnding!: HTMLElement;
  private elWarmChip!: HTMLElement;

  private elMini!: HTMLElement;
  private elMiniBody!: HTMLElement;
  private miniSkipBtn: HTMLButtonElement | null = null;

  private elSummary!: HTMLElement;
  private elSumKnown!: HTMLElement;
  private elSumTraced!: HTMLElement;
  private elSumPeople!: HTMLElement;
  private elSumClear!: HTMLButtonElement;

  private elPause!: HTMLElement;
  private elPauseActions!: HTMLElement;
  private elPauseConfirm!: HTMLElement;

  private elToast!: HTMLElement;
  private elNarration!: HTMLElement;

  private quizCharId: CharId | null = null;
  private quizOptions: string[] = [];
  private quizHint = 0;

  private mini: { round: number; glyph: string; options: string[]; hint: number; done: boolean } | null = null;

  constructor(stage: HTMLElement, root: HTMLElement, cb: UiCallbacks) {
    this.stage = stage;
    this.root = root;
    this.cb = cb;
    this.build();
  }

  /* ============================ 骨架 ============================ */

  private build(): void {
    const r = this.root;
    r.innerHTML = '';

    // ---- HUD ----
    this.elHud = el('div', 'hud hidden-hud');
    this.elHud.id = 'hud';
    this.elGoalPill = el(
      'div',
      'goal-pill',
      `<span class="goal-dot" id="goal-icon">${icon('sparkles')}</span><span class="goal-label">${t('hud.now')}</span><span class="goal-text" id="goal-text"></span>`,
    );
    this.elGoalPill.id = 'goal-pill';
    this.elGoalIcon = this.elGoalPill.querySelector('#goal-icon') as HTMLElement;
    this.elGoalText = this.elGoalPill.querySelector('#goal-text') as HTMLElement;
    const btns = el('div', 'hud-btns');
    this.elSoundBtn = el('button', 'round-btn', icon('soundOn'));
    this.elSoundBtn.id = 'btn-sound';
    this.elSoundBtn.setAttribute('aria-label', t('hud.soundOn'));
    this.elPauseBtn = el('button', 'round-btn', icon('pause'));
    this.elPauseBtn.id = 'btn-pause';
    this.elPauseBtn.setAttribute('aria-label', t('hud.pause'));
    btns.append(this.elSoundBtn, this.elPauseBtn);
    this.elHud.append(this.elGoalPill, btns);
    this.elSoundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSound();
    });
    this.elPauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onPause();
    });
    r.appendChild(this.elHud);

    // ---- 开始页 ----
    this.elStart = el('div', 'screen');
    this.elStart.id = 'screen-start';
    this.elStart.innerHTML = `
      <div class="start-veil"></div>
      <div class="start-inner">
        <div class="start-badge">${icon('fire')}</div>
        <h1 class="game-title">${t('title')}</h1>
        <div class="game-sub">${t('subtitle')}</div>
        <p class="game-tagline">${t('tagline')}</p>
        <button class="btn primary xl" id="btn-start">${t('start')}</button>
        <div class="start-hint" id="start-hint">${t('startHint')}</div>
        <div class="start-alt hidden" id="start-alt"></div>
      </div>
      <div class="start-foot">${t('parentNote')}</div>
      <div class="start-credit">${t('credits')}</div>`;
    this.elStartBtn = this.elStart.querySelector('#btn-start') as HTMLButtonElement;
    this.elStartHint = this.elStart.querySelector('#start-hint') as HTMLElement;
    this.elStartAlt = this.elStart.querySelector('#start-alt') as HTMLElement;
    this.elStartBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onStart();
    });
    r.appendChild(this.elStart);

    // ---- 认读托盘 ----
    this.elTray = el('div', 'tray card hidden');
    this.elTray.id = 'tray';
    this.elTray.setAttribute('role', 'dialog');
    this.elTray.setAttribute('aria-label', t('tray.findTitle', { pinyin: '' }));
    this.elTray.innerHTML = `
      <button class="tray-close" id="btn-quiz-skip" aria-label="${t('tray.skip')}" title="${t('tray.skip')}">${icon('close')}</button>
      <div class="tray-pic">
        <div class="pic-disc" id="tray-pic"></div>
        <div class="pinyin" id="tray-pinyin"></div>
        <button class="listen-btn" id="btn-quiz-listen">${icon('speaker')}<span>${t('tray.listen')}</span></button>
      </div>
      <div class="tray-main">
        <div class="tray-prompt"><span class="prompt-hand">${t('tray.findTitle', { pinyin: '' }).replace('：', '')}</span><span class="prompt-sub" id="tray-sub"></span></div>
        <div class="tray-options" id="tray-options"></div>
      </div>`;
    this.elTrayPic = this.elTray.querySelector('#tray-pic') as HTMLElement;
    this.elTrayPinyin = this.elTray.querySelector('#tray-pinyin') as HTMLElement;
    this.elTrayListen = this.elTray.querySelector('#btn-quiz-listen') as HTMLButtonElement;
    this.elTraySub = this.elTray.querySelector('#tray-sub') as HTMLElement;
    this.elTrayOptions = this.elTray.querySelector('#tray-options') as HTMLElement;
    this.elTraySkip = this.elTray.querySelector('#btn-quiz-skip') as HTMLButtonElement;
    this.elTrayListen.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onQuizListen();
    });
    this.elTraySkip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onQuizSkip();
    });
    r.appendChild(this.elTray);

    // ---- 升级邀请 ----
    this.elInvite = el('div', 'invite card hidden');
    this.elInvite.id = 'invite';
    this.elInvite.innerHTML = `
      <div class="invite-wisp" id="invite-wisp">${icon('wisp')}</div>
      <div class="invite-text">
        <div class="invite-title" id="invite-title"></div>
        <div class="invite-sub" id="invite-sub"></div>
      </div>
      <div class="invite-actions">
        <button class="btn primary" id="btn-invite-trace"></button>
        <button class="btn ghost" id="btn-invite-later">${t('invite.later')}</button>
      </div>`;
    this.elInviteWisp = this.elInvite.querySelector('#invite-wisp') as HTMLElement;
    this.elInviteTitle = this.elInvite.querySelector('#invite-title') as HTMLElement;
    this.elInviteSub = this.elInvite.querySelector('#invite-sub') as HTMLElement;
    this.elInviteTrace = this.elInvite.querySelector('#btn-invite-trace') as HTMLButtonElement;
    this.elInviteTrace.id = 'btn-invite-trace';
    (this.elInvite.querySelector('#btn-invite-later') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onInviteLater();
    });
    this.elInviteTrace.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onInviteTrace();
    });
    r.appendChild(this.elInvite);

    // ---- 描红 ----
    this.elTrace = el('div', 'screen veil-dim hidden');
    this.elTrace.id = 'trace';
    this.elTrace.innerHTML = `
      <div class="trace-card card">
        <div class="trace-head">
          <div class="trace-title" id="trace-title"></div>
          <div class="trace-progress" id="trace-progress"></div>
        </div>
        <button class="btn ghost small trace-close" id="btn-trace-skip">${icon('back')}<span>${t('trace.skip')}</span></button>
        <div class="trace-canvas-wrap"><canvas id="trace-canvas" width="880" height="880"></canvas></div>
        <div class="trace-foot">
          <div class="trace-hint" id="trace-hint">${t('trace.strokeHint')}</div>
          <button class="btn primary" id="btn-trace-assist">${icon('wisp')}<span>${t('trace.assist')}</span></button>
        </div>
        <div class="trace-done hidden" id="trace-done"></div>
      </div>`;
    this.elTraceTitle = this.elTrace.querySelector('#trace-title') as HTMLElement;
    this.elTraceProgress = this.elTrace.querySelector('#trace-progress') as HTMLElement;
    this.elTraceHint = this.elTrace.querySelector('#trace-hint') as HTMLElement;
    this.elTraceCanvas = this.elTrace.querySelector('#trace-canvas') as HTMLCanvasElement;
    this.elTraceDone = this.elTrace.querySelector('#trace-done') as HTMLElement;
    this.elTraceSkip = this.elTrace.querySelector('#btn-trace-skip') as HTMLButtonElement;
    this.elTraceAssist = this.elTrace.querySelector('#btn-trace-assist') as HTMLButtonElement;
    this.elTraceSkip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onTraceSkip();
    });
    this.elTraceAssist.addEventListener('click', (e) => {
      e.stopPropagation();
      this.traceView?.assist();
    });
    r.appendChild(this.elTrace);

    // ---- 收尾横幅 ----
    this.elEnding = el('div', 'ending card hidden');
    this.elEnding.id = 'ending';
    this.elEnding.innerHTML = `
      <div class="ending-title">${t('ending.title')}</div>
      <div class="ending-sub">${t('ending.sub')}</div>
      <div class="ending-actions">
        <button class="btn primary" id="btn-play-more">${icon('play')}<span>${t('ending.playMore')}</span></button>
        <button class="btn" id="btn-save">${icon('check')}<span>${t('ending.save')}</span></button>
        <button class="btn ghost" id="btn-end">${t('ending.end')}</button>
      </div>
      <button class="warm-chip" id="btn-warm-chip"></button>`;
    (this.elEnding.querySelector('#btn-play-more') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onPlayMore();
    });
    (this.elEnding.querySelector('#btn-save') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSave();
    });
    (this.elEnding.querySelector('#btn-end') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onEndDay();
    });
    this.elWarmChip = this.elEnding.querySelector('#btn-warm-chip') as HTMLElement;
    this.elWarmChip.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onWarmChip();
    });
    r.appendChild(this.elEnding);

    // ---- 收尾小游戏 ----
    this.elMini = el('div', 'screen veil-dim block hidden');
    this.elMini.id = 'minigame';
    this.elMini.innerHTML = `<div class="mini-card card"><div id="mini-body"></div></div>`;
    this.elMiniBody = this.elMini.querySelector('#mini-body') as HTMLElement;
    r.appendChild(this.elMini);

    // ---- 晚安总结 ----
    this.elSummary = el('div', 'screen veil-dim block hidden');
    this.elSummary.id = 'summary';
    this.elSummary.innerHTML = `
      <div class="sum-card card">
        <div class="sum-title">${t('summary.title')}</div>
        <div class="sum-line">${t('summary.line')}</div>
        <div class="sum-row">
          <div class="sum-col"><div class="sum-label">${t('summary.known')}</div><div class="sum-chips" id="sum-known"></div></div>
          <div class="sum-col"><div class="sum-label">${t('summary.traced')}</div><div class="sum-chips" id="sum-traced"></div></div>
          <div class="sum-col"><div class="sum-label">${t('summary.helped')}</div><div class="sum-people" id="sum-people"></div></div>
        </div>
        <div class="sum-actions">
          <button class="btn primary" id="btn-sum-play">${icon('play')}<span>${t('summary.playAgain')}</span></button>
          <button class="btn ghost small" id="btn-sum-clear">${t('summary.clear')}</button>
        </div>
      </div>`;
    this.elSumKnown = this.elSummary.querySelector('#sum-known') as HTMLElement;
    this.elSumTraced = this.elSummary.querySelector('#sum-traced') as HTMLElement;
    this.elSumPeople = this.elSummary.querySelector('#sum-people') as HTMLElement;
    this.elSumClear = this.elSummary.querySelector('#btn-sum-clear') as HTMLButtonElement;
    (this.elSummary.querySelector('#btn-sum-play') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSummaryPlay();
    });
    this.elSumClear.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onSummaryClear();
    });
    r.appendChild(this.elSummary);

    // ---- 暂停 ----
    this.elPause = el('div', 'screen veil-dim block hidden');
    this.elPause.id = 'pause';
    this.elPause.innerHTML = `
      <div class="pause-card card">
        <div class="pause-title">${t('pause.title')}</div>
        <div class="pause-note">${t('pause.note')}</div>
        <div class="pause-actions" id="pause-actions">
          <button class="btn primary" id="btn-resume">${icon('play')}<span>${t('pause.resume')}</span></button>
          <button class="btn" id="btn-restart">${t('restart')}</button>
          <button class="btn ghost" id="btn-clear">${t('clearSave')}</button>
        </div>
        <div class="confirm hidden" id="pause-confirm">
          <div class="confirm-title">${t('confirmClearTitle')}</div>
          <div class="confirm-body">${t('confirmClearBody')}</div>
          <div class="confirm-actions">
            <button class="btn danger" id="btn-confirm-yes">${t('confirmYes')}</button>
            <button class="btn" id="btn-confirm-no">${t('confirmNo')}</button>
          </div>
        </div>
      </div>`;
    this.elPauseActions = this.elPause.querySelector('#pause-actions') as HTMLElement;
    this.elPauseConfirm = this.elPause.querySelector('#pause-confirm') as HTMLElement;
    (this.elPause.querySelector('#btn-resume') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onResume();
    });
    (this.elPause.querySelector('#btn-restart') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.showPauseConfirm(true);
    });
    (this.elPause.querySelector('#btn-clear') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.showPauseConfirm(true);
    });
    (this.elPause.querySelector('#btn-confirm-yes') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.showPauseConfirm(false);
      this.cb.onRestart();
    });
    (this.elPause.querySelector('#btn-confirm-no') as HTMLButtonElement).addEventListener('click', (e) => {
      e.stopPropagation();
      this.showPauseConfirm(false);
    });
    r.appendChild(this.elPause);

    // ---- 提示条 / 旁白 ----
    this.elToast = el('div', 'toast');
    this.elToast.id = 'toast';
    r.appendChild(this.elToast);
    this.elNarration = el('div', 'narration');
    this.elNarration.id = 'narration';
    r.appendChild(this.elNarration);
  }

  /* ============================ 开始页 / HUD ============================ */

  showStart(opts: { hasSave: boolean }): void {
    this.hideAllOverlays();
    this.elStart.classList.remove('hidden');
    this.elHud.classList.add('hidden-hud');
    this.elStartBtn.innerHTML = opts.hasSave ? `${icon('play')}<span>${t('continue')}</span>` : t('start');
    this.elStartHint.textContent = opts.hasSave ? '' : t('startHint');
    if (opts.hasSave) {
      this.elStartAlt.classList.remove('hidden');
      this.elStartAlt.innerHTML = `<button class="link-btn" id="btn-start-fresh">${t('restart')}（从头开始）</button>`;
      const fresh = this.elStartAlt.querySelector('#btn-start-fresh') as HTMLButtonElement;
      fresh.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onStartFresh();
      });
    } else {
      this.elStartAlt.classList.add('hidden');
      this.elStartAlt.innerHTML = '';
    }
  }

  hideStart(): void {
    this.elStart.classList.add('hidden');
    this.elHud.classList.remove('hidden-hud');
  }

  setHud(opts: { goalId: string; goalText: string; goalIcon: string; muted: boolean }): void {
    this.elGoalText.textContent = opts.goalText;
    this.elGoalIcon.innerHTML = icon(opts.goalIcon);
    this.elSoundBtn.innerHTML = icon(opts.muted ? 'soundOff' : 'soundOn');
    this.elSoundBtn.setAttribute('aria-label', opts.muted ? t('hud.soundOff') : t('hud.soundOn'));
    if (opts.goalId !== this.lastGoalId) {
      this.lastGoalId = opts.goalId;
      this.elGoalPill.classList.remove('pop');
      void this.elGoalPill.offsetWidth;
      this.elGoalPill.classList.add('pop');
      window.clearTimeout(this.goalPopTimer);
      this.goalPopTimer = window.setTimeout(() => this.elGoalPill.classList.remove('pop'), 520);
    }
  }

  setHudVisible(v: boolean): void {
    this.elHud.classList.toggle('hidden-hud', !v);
  }

  /* ============================ 认读托盘 ============================ */

  showQuiz(view: { charId: CharId; hint: number; options: string[] }): void {
    const ch = CHARS_BY_ID[view.charId];
    this.hideInvite();
    this.quizCharId = view.charId;
    this.quizOptions = view.options;
    this.quizHint = view.hint;
    this.elTrayPic.innerHTML = icon(PIC_ICON[ch.picture] ?? 'sparkles');
    this.elTrayPinyin.textContent = ch.pinyin;
    this.elTraySub.textContent = view.hint >= 2 ? t('tray.hintPoint') : view.hint === 1 ? t('tray.hintPoint') : t('tray.tapHint');
    this.elTraySub.classList.toggle('hint', view.hint >= 1);
    this.elTrayOptions.innerHTML = '';
    for (const glyph of view.options) {
      const b = el('button', 'glyph-card', `<span class="glyph">${glyph}</span>`);
      b.dataset.glyph = glyph;
      b.setAttribute('aria-label', `汉字 ${glyph}`);
      if (view.hint >= 1 && glyph === ch.char) b.classList.add('hint-glow');
      if (view.hint >= 2 && glyph !== ch.char) b.classList.add('hint-dim');
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onQuizPick(glyph);
      });
      this.elTrayOptions.appendChild(b);
    }
    this.elTrayListen.classList.remove('pulse');
    void this.elTrayListen.offsetWidth;
    this.elTrayListen.classList.add('pulse');
    this.elTray.classList.remove('hidden');
    this.elTray.style.animation = 'none';
    void this.elTray.offsetWidth;
    this.elTray.style.animation = '';
  }

  quizWrong(glyph: string, hint: number): void {
    this.quizHint = hint;
    const ch = this.quizCharId ? CHARS_BY_ID[this.quizCharId] : null;
    const cards = Array.from(this.elTrayOptions.querySelectorAll<HTMLButtonElement>('.glyph-card'));
    for (const c of cards) {
      if (c.dataset.glyph === glyph) {
        c.classList.remove('wrong');
        void c.offsetWidth;
        c.classList.add('wrong');
      }
      if (ch && hint >= 1) {
        if (c.dataset.glyph === ch.char) c.classList.add('hint-glow');
        if (hint >= 2 && c.dataset.glyph !== ch.char) c.classList.add('hint-dim');
      }
    }
    this.elTraySub.textContent = hint >= 2 ? t('tray.hintPoint') : hint === 1 ? t('tray.wrongSoft') + ' · ' + t('tray.hintPoint') : t('tray.wrongSoft');
    this.elTraySub.classList.add('hint');
    this.elTrayListen.classList.remove('pulse');
    void this.elTrayListen.offsetWidth;
    this.elTrayListen.classList.add('pulse');
  }

  quizCorrect(glyph: string): void {
    const cards = Array.from(this.elTrayOptions.querySelectorAll<HTMLButtonElement>('.glyph-card'));
    for (const c of cards) {
      c.classList.remove('hint-dim', 'hint-glow', 'wrong');
      c.disabled = true;
      if (c.dataset.glyph === glyph) c.classList.add('correct');
    }
    this.elTrayListen.classList.remove('pulse');
  }

  hideQuiz(): void {
    this.elTray.classList.add('hidden');
    this.quizCharId = null;
  }

  setQuizListenPulse(on: boolean): void {
    this.elTrayListen.classList.toggle('pulse', on);
  }

  /* ============================ 升级邀请 ============================ */

  showInvite(charId: CharId): void {
    const ch = CHARS_BY_ID[charId];
    this.hideQuiz();
    // 标题直接用内容模板生成（让 {char} 用手写字体放大），不硬编码文案
    this.elInviteTitle.innerHTML = this.fmtInviteTitle(ch.char);
    this.elInviteSub.textContent = t('invite.sub', { char: ch.char });
    this.elInviteTrace.innerHTML = `${icon('brush')}<span>${t('invite.trace', { char: ch.char })}</span>`;
    this.elInvite.classList.remove('hidden');
    this.elInvite.style.animation = 'none';
    void this.elInvite.offsetWidth;
    this.elInvite.style.animation = '';
  }

  private fmtInviteTitle(ch: string): string {
    // 模板：想让「{char}」更亮吗？  → 让 {char} 用手写字体放大
    const raw = t('invite.title', { char: '§' });
    const parts = raw.split('§');
    const safe = (s: string) => s.replace(/[<>&]/g, '');
    return `${safe(parts[0] ?? '')}<span class="hand">${safe(ch)}</span>${safe(parts[1] ?? '')}`;
  }

  hideInvite(): void {
    this.elInvite.classList.add('hidden');
  }

  /* ============================ 描红 ============================ */

  showTrace(charId: CharId): void {
    const ch = CHARS_BY_ID[charId];
    this.hideInvite();
    this.elTraceTitle.innerHTML = `${t('trace.title', { char: '§' }).replace('§', `<span class="hand">${ch.char}</span>`)}`;
    this.elTraceDone.classList.add('hidden');
    this.elTraceDone.innerHTML = '';
    this.elTrace.classList.remove('hidden');
    this.elTraceHint.textContent = t('trace.strokeHint');
    this.elTraceSkip.disabled = false;
    this.elTraceAssist.disabled = false;
    this.traceView?.stop();
    this.traceView = new TracingView(this.elTraceCanvas, charId, {
      onProgress: (completed, total) => {
        const n = Math.min(total, completed + 1);
        this.elTraceProgress.textContent = t('trace.progress', { n, total });
      },
      onStroke: () => this.cb.onTraceStroke(),
      onStrokeDone: () => this.cb.onTraceStrokeDone(),
      onHintChange: (dot) => {
        this.elTraceHint.textContent = dot ? t('trace.dotHint') : t('trace.strokeHint');
      },
      onFinished: (assisted) => {
        this.showTraceDone(assisted);
        this.cb.onTraceFinished(assisted);
      },
    });
    this.traceView.start();
  }

  private showTraceDone(assisted: boolean): void {
    this.elTraceDone.innerHTML = `${icon('sparkles')}<div class="big">${t('trace.done')}</div><div class="sub">${assisted ? t('trace.helped') : t('trace.subtitle')}</div>`;
    this.elTraceDone.classList.remove('hidden');
    this.elTraceAssist.disabled = true;
    this.elTraceSkip.disabled = true;
  }

  hideTrace(): void {
    this.traceView?.stop();
    this.traceView = null;
    this.elTrace.classList.add('hidden');
    this.elTraceDone.classList.add('hidden');
  }

  /* ============================ 收尾横幅 ============================ */

  showEnding(view: { warmDone: boolean; recognized: number }): void {
    this.hideQuiz();
    this.hideInvite();
    this.updateWarmChip(view.warmDone);
    this.elEnding.classList.remove('hidden');
    this.elEnding.style.animation = 'none';
    void this.elEnding.offsetWidth;
    this.elEnding.style.animation = '';
  }

  updateWarmChip(warmDone: boolean): void {
    if (warmDone) {
      this.elWarmChip.classList.add('done');
      this.elWarmChip.innerHTML = `${icon('warm')}<span>${t('ending.warmDone')}</span>`;
      this.elWarmChip.setAttribute('aria-disabled', 'true');
    } else {
      this.elWarmChip.classList.remove('done');
      this.elWarmChip.innerHTML = `${icon('sparkles')}<span>${t('ending.warmChip')}</span>`;
      this.elWarmChip.removeAttribute('aria-disabled');
    }
  }

  hideEnding(): void {
    this.elEnding.classList.add('hidden');
  }

  /* ============================ 收尾小游戏 ============================ */

  showMinigame(round: { roundIdx: number; glyph: string; charId: CharId; options: string[]; hint: number; solved: boolean[]; total: number }): void {
    this.mini = { round: round.roundIdx, glyph: round.glyph, options: round.options, hint: round.hint, done: false };
    const ch = CHARS_BY_ID[round.charId];
    const lanterns = [];
    for (let i = 0; i < round.total; i++) {
      const lit = round.solved[i];
      lanterns.push(
        `<div class="mini-lantern ${lit ? 'lit' : ''}" data-lantern="${i}" aria-label="${t('minigame.lantern', { n: i + 1 })}">
          ${lanternSvg(lit)}<span class="qmark">?</span><span class="lantern-glyph">${lit ? (CHAPTER.minigame.rounds[i]?.glyph ?? '') : ''}</span>
        </div>`,
      );
    }
    this.elMiniBody.innerHTML = `
      <div class="mini-head">
        <div class="mini-title">${t('minigame.title')}</div>
        <div class="mini-sub">${t('minigame.sub')}</div>
      </div>
      <button class="btn ghost small mini-skip" id="btn-mini-skip">${t('minigame.skip')}</button>
      <div class="mini-lanterns" id="mini-lanterns">${lanterns.join('')}</div>
      <div class="mini-prompt">
        <div class="pic-disc">${icon(PIC_ICON[ch.picture] ?? 'sparkles')}</div>
        <div class="mini-prompt-mid">
          <div class="pinyin">${ch.pinyin}</div>
          <div class="mini-hint" id="mini-hint"></div>
        </div>
        <button class="listen-btn pulse" id="btn-mini-listen">${icon('speaker')}<span>${t('tray.listen')}</span></button>
      </div>
      <div class="tray-options" id="mini-options"></div>`;
    const opts = this.elMiniBody.querySelector('#mini-options') as HTMLElement;
    for (const glyph of round.options) {
      const b = el('button', 'glyph-card', `<span class="glyph">${glyph}</span>`);
      b.dataset.glyph = glyph;
      b.setAttribute('aria-label', `汉字 ${glyph}`);
      if (round.hint >= 1 && glyph === round.glyph) b.classList.add('hint-glow');
      if (round.hint >= 2 && glyph !== round.glyph) b.classList.add('hint-dim');
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onMiniPick(glyph);
      });
      opts.appendChild(b);
    }
    this.elMiniBody.querySelector('#btn-mini-listen')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onMiniListen();
    });
    this.elMiniBody.querySelector('#btn-mini-skip')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onMiniSkip();
    });
    this.elMini.classList.remove('hidden');
    this.elMini.style.animation = 'none';
    void this.elMini.offsetWidth;
    this.elMini.style.animation = '';
  }

  minigameWrong(glyph: string, hint: number): void {
    if (!this.mini) return;
    this.mini.hint = hint;
    const opts = this.elMiniBody.querySelector('#mini-options');
    if (!opts) return;
    const cards = Array.from(opts.querySelectorAll<HTMLButtonElement>('.glyph-card'));
    for (const c of cards) {
      if (c.dataset.glyph === glyph) {
        c.classList.remove('wrong');
        void c.offsetWidth;
        c.classList.add('wrong');
      }
      if (hint >= 1) {
        if (c.dataset.glyph === this.mini.glyph) c.classList.add('hint-glow');
        if (hint >= 2 && c.dataset.glyph !== this.mini.glyph) c.classList.add('hint-dim');
      }
    }
    const hintEl = this.elMiniBody.querySelector('#mini-hint');
    if (hintEl) hintEl.textContent = hint >= 1 ? t('minigame.hint') : t('tray.wrongSoft');
    const listen = this.elMiniBody.querySelector('#btn-mini-listen');
    if (listen) {
      listen.classList.remove('pulse');
      void (listen as HTMLElement).offsetWidth;
      listen.classList.add('pulse');
    }
  }

  /** 当前轮答对：点亮灯笼并禁用选项。 */
  minigameCorrect(glyph: string, roundIdx: number): void {
    const opts = this.elMiniBody.querySelector('#mini-options');
    if (opts) {
      for (const c of Array.from(opts.querySelectorAll<HTMLButtonElement>('.glyph-card'))) {
        c.disabled = true;
        c.classList.remove('hint-dim', 'hint-glow', 'wrong');
        if (c.dataset.glyph === glyph) c.classList.add('correct');
      }
    }
    const lantern = this.elMiniBody.querySelector<HTMLElement>(`.mini-lantern[data-lantern="${roundIdx}"]`);
    if (lantern) {
      lantern.classList.add('lit');
      lantern.innerHTML = `${lanternSvg(true)}<span class="qmark">?</span><span class="lantern-glyph">${glyph}</span>`;
      lantern.classList.remove('lit');
      void lantern.offsetWidth;
      lantern.classList.add('lit');
    }
    const listen = this.elMiniBody.querySelector('#btn-mini-listen');
    if (listen) listen.classList.remove('pulse');
  }

  showMinigameDone(solvedGlyphs: string[]): void {
    this.mini = null;
    this.elMiniBody.innerHTML = `
      <div class="mini-done">
        <div class="mini-head"><div class="mini-title">${t('minigame.title')}</div><div class="mini-sub">${t('minigame.done')}</div></div>
        <div class="mini-lanterns">
          ${solvedGlyphs
            .map(
              (g) =>
                `<div class="mini-lantern lit">${lanternSvg(true)}<span class="qmark">?</span><span class="lantern-glyph">${g}</span></div>`,
            )
            .join('')}
        </div>
        <div class="thanks">${t('minigame.thanks')}</div>
        <button class="btn primary" id="btn-mini-back" style="margin-top:8px">${icon('play')}<span>${t('minigame.back')}</span></button>
      </div>`;
    this.elMiniBody.querySelector('#btn-mini-back')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cb.onMiniBack();
    });
  }

  hideMinigame(): void {
    this.elMini.classList.add('hidden');
    this.mini = null;
  }

  /* ============================ 晚安总结 ============================ */

  showSummary(state: GameState): void {
    this.hideMinigame();
    this.hideEnding();
    const known = CHAR_IDS.filter((id) => state.chars[id].recognized);
    const traced = CHAR_IDS.filter((id) => state.chars[id].traced);
    this.elSumKnown.innerHTML =
      known.length > 0
        ? known.map((id) => `<span class="sum-chip" title="${CHARS_BY_ID[id].pinyin}">${CHARS_BY_ID[id].char}</span>`).join('')
        : `<span class="sum-empty">下次再来认字吧</span>`;
    this.elSumTraced.innerHTML =
      traced.length > 0
        ? traced.map((id) => `<span class="sum-chip small" title="${CHARS_BY_ID[id].pinyin}">${CHARS_BY_ID[id].char}</span>`).join('')
        : `<span class="sum-empty">还没描过字，下次试试</span>`;
    const helped: Record<string, boolean> = {
      anuo: state.flags.fireLit,
      ali: state.flags.waterOut,
      xiaoman: state.flags.lampLit,
      ahe: state.flags.campfire,
    };
    this.elSumPeople.innerHTML = CHAPTER.residents
      .map(
        (r) =>
          `<span class="person-pill ${helped[r.id] ? '' : 'dim'}">${r.name}${helped[r.id] ? icon('heart') : ''}</span>`,
      )
      .join('');
    this.elSummary.classList.remove('hidden');
    this.elSummary.style.animation = 'none';
    void this.elSummary.offsetWidth;
    this.elSummary.style.animation = '';
  }

  hideSummary(): void {
    this.elSummary.classList.add('hidden');
  }

  /* ============================ 暂停 ============================ */

  showPause(): void {
    this.elPauseConfirm.classList.add('hidden');
    this.elPauseActions.classList.remove('hidden');
    this.elPause.classList.remove('hidden');
  }

  hidePause(): void {
    this.elPause.classList.add('hidden');
    this.showPauseConfirm(false);
  }

  showPauseConfirm(on: boolean): void {
    this.elPauseConfirm.classList.toggle('hidden', !on);
    this.elPauseActions.classList.toggle('hidden', on);
  }

  hideAllOverlays(): void {
    this.elTray.classList.add('hidden');
    this.elInvite.classList.add('hidden');
    this.elTrace.classList.add('hidden');
    this.elEnding.classList.add('hidden');
    this.elMini.classList.add('hidden');
    this.elSummary.classList.add('hidden');
    this.elPause.classList.add('hidden');
    this.traceView?.stop();
    this.traceView = null;
  }

  /* ============================ 提示条 / 旁白 ============================ */

  toast(text: string, iconName = 'check', ms = 1900): void {
    this.elToast.innerHTML = `${icon(iconName)}<span>${text}</span>`;
    // 收尾横幅在顶部：提示条改到底部，避免压住横幅文案/按钮
    this.elToast.classList.toggle('low', !this.elEnding.classList.contains('hidden'));
    this.elToast.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.elToast.classList.remove('show'), ms);
  }

  showNarration(text: string, afterglow = false, ms = 4200): void {
    this.elNarration.textContent = text;
    this.elNarration.classList.toggle('afterglow', afterglow);
    this.elNarration.classList.add('show');
    window.clearTimeout(this.narrationTimer);
    this.narrationTimer = window.setTimeout(() => this.elNarration.classList.remove('show'), ms);
  }

  hideNarration(): void {
    window.clearTimeout(this.narrationTimer);
    this.elNarration.classList.remove('show');
  }

  /** 供巡检/调试读取当前可见覆盖层。 */
  visibleOverlays(): string[] {
    const map: [string, HTMLElement][] = [
      ['start', this.elStart],
      ['tray', this.elTray],
      ['invite', this.elInvite],
      ['trace', this.elTrace],
      ['ending', this.elEnding],
      ['minigame', this.elMini],
      ['summary', this.elSummary],
      ['pause', this.elPause],
    ];
    return map.filter(([, e]) => !e.classList.contains('hidden')).map(([k]) => k);
  }

  /** 调试：当前托盘/小游戏的选项与提示。 */
  getQuizState(): { charId: CharId | null; options: string[]; hint: number } {
    return { charId: this.quizCharId, options: [...this.quizOptions], hint: this.quizHint };
  }

  /** 读取静态元素（e2e / 调试）。 */
  node<T extends HTMLElement = HTMLElement>(id: string): T {
    return this.stage.querySelector(`#${id}`) as T;
  }

  get allChars(): CharEntry[] {
    return CHARS;
  }
}

export { glyphInfo };
