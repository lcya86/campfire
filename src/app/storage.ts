/** 本地存档适配：localStorage（不可用时降级为内存）+ 备份键 + 损坏回退。无账号、无网络、无上传。 */
import { SAVE_BACKUP_KEY, SAVE_KEY, parseSave, serializeSave, type GameState } from '../core';

export interface LoadResult {
  state: GameState | null;
  source: 'primary' | 'backup' | 'none' | 'corrupt';
}

export class SaveStore {
  private usable = true;
  private memory: string | null = null;

  constructor() {
    try {
      const k = '__campfire_probe__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
    } catch {
      this.usable = false;
    }
  }

  get persistent(): boolean {
    return this.usable;
  }

  load(): LoadResult {
    if (!this.usable) {
      const s = parseSave(this.memory);
      return { state: s, source: s ? 'primary' : 'none' };
    }
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (raw !== null) {
        const s = parseSave(raw);
        if (s) return { state: s, source: 'primary' };
      }
      const bak = parseSave(window.localStorage.getItem(SAVE_BACKUP_KEY));
      if (bak) return { state: bak, source: 'backup' };
      return { state: null, source: raw === null ? 'none' : 'corrupt' };
    } catch (e) {
      console.warn('[save] load failed', e);
      return { state: null, source: 'none' };
    }
  }

  /** 写入前把上一份有效存档挪到备份键；写入失败返回 false（不会抛错）。 */
  save(state: GameState): boolean {
    const json = serializeSave(state);
    if (!this.usable) {
      this.memory = json;
      return false;
    }
    try {
      const prev = window.localStorage.getItem(SAVE_KEY);
      if (prev && parseSave(prev)) window.localStorage.setItem(SAVE_BACKUP_KEY, prev);
      window.localStorage.setItem(SAVE_KEY, json);
      return true;
    } catch (e) {
      console.warn('[save] write failed', e);
      return false;
    }
  }

  clear(): void {
    if (!this.usable) {
      this.memory = null;
      return;
    }
    try {
      window.localStorage.removeItem(SAVE_KEY);
      window.localStorage.removeItem(SAVE_BACKUP_KEY);
    } catch {
      /* ignore */
    }
  }
}
