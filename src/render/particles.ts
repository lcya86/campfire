/** 轻量粒子系统：火星、白气、光尘、萤火、水珠、花瓣、音符、爱心、星火。 */
import { heart, makePuffSprite, noteGlyph, star4, type Ctx } from './draw';
import { rgba } from './palette';

export type ParticleKind = 'ember' | 'breath' | 'dust' | 'firefly' | 'droplet' | 'petal' | 'note' | 'heart' | 'spark' | 'splash' | 'leaffall';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  drag: number;
  age: number;
  life: number;
  size: number;
  rot: number;
  vr: number;
  color: string;
  seed: number;
  sway: number;
  text?: string;
}

export interface PuffSet {
  smoke: HTMLCanvasElement;
  breath: HTMLCanvasElement;
  glow: HTMLCanvasElement;
  leaf: HTMLCanvasElement;
}

export function makePuffSet(): PuffSet {
  return {
    smoke: makePuffSprite(128, '#d8d2c8'),
    breath: makePuffSprite(96, '#f3f6f8'),
    glow: makePuffSprite(64, '#ffe8a8'),
    leaf: makePuffSprite(64, '#ffd27a'),
  };
}

export class Particles {
  list: Particle[] = [];
  private rngState = 1234567;

  private rnd(): number {
    this.rngState = (this.rngState * 16807) % 2147483647;
    return this.rngState / 2147483647;
  }

  private rr(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }

  get count(): number {
    return this.list.length;
  }

  spawn(kind: ParticleKind, x: number, y: number, opts: Partial<Particle> = {}): void {
    if (this.list.length > 520) return;
    const p: Particle = {
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      g: 0,
      drag: 1,
      age: 0,
      life: 2,
      size: 6,
      rot: 0,
      vr: 0,
      color: '#ffe08a',
      seed: this.rnd() * 100,
      sway: 0,
      ...opts,
    };
    this.list.push(p);
  }

  burst(kind: ParticleKind, x: number, y: number, n: number, spread: number, opts: { speed?: [number, number]; life?: [number, number]; size?: [number, number]; color?: string | string[]; up?: number; g?: number } = {}): void {
    const colors = Array.isArray(opts.color) ? opts.color : opts.color ? [opts.color] : ['#ffe08a'];
    for (let i = 0; i < n; i++) {
      const a = this.rr(0, Math.PI * 2);
      const sp = this.rr(...(opts.speed ?? [30, 140]));
      this.spawn(kind, x + this.rr(-spread, spread) * 0.4, y + this.rr(-spread, spread) * 0.3, {
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.7 - (opts.up ?? 40),
        g: opts.g ?? 30,
        drag: 0.985,
        life: this.rr(...(opts.life ?? [0.7, 1.4])),
        size: this.rr(...(opts.size ?? [4, 9])),
        color: colors[Math.floor(this.rnd() * colors.length)],
        rot: this.rr(0, 6.28),
        vr: this.rr(-3, 3),
        sway: this.rr(0.5, 2),
      });
    }
  }

  update(dt: number): void {
    const list = this.list;
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vy += p.g * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.x += (p.vx + Math.sin(p.age * 2.3 + p.seed) * p.sway * 12) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      list[w++] = p;
    }
    list.length = w;
  }

  draw(ctx: Ctx, sprites: PuffSet, q = 2): void {
    // 先画不发光/软粒子（白气、花瓣、水珠），再画叠加发光粒子
    for (const p of this.list) {
      const k = p.age / p.life;
      switch (p.kind) {
        case 'breath': {
          const s = p.size * (1 + k * 2.6);
          ctx.save();
          ctx.globalAlpha = Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.62;
          ctx.drawImage(sprites.breath, p.x - s / 2, p.y - s / 2, s, s);
          ctx.restore();
          break;
        }
        case 'petal': {
          ctx.save();
          ctx.globalAlpha = Math.min(1, (1 - k) * 2.2) * 0.9;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'leaffall': {
          ctx.save();
          ctx.globalAlpha = Math.min(1, (1 - k) * 2) * 0.85;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(-p.size, 0);
          ctx.quadraticCurveTo(0, -p.size * 0.7, p.size, 0);
          ctx.quadraticCurveTo(0, p.size * 0.7, -p.size, 0);
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'droplet':
        case 'splash': {
          ctx.save();
          ctx.globalAlpha = Math.min(1, (1 - k) * 1.8);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.size * 0.55, p.size, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'note': {
          ctx.save();
          ctx.globalAlpha = Math.sin(k * Math.PI) * 0.95;
          noteGlyph(ctx, p.x, p.y, p.size, p.color, 1, p.text === 'double');
          ctx.restore();
          break;
        }
        case 'heart': {
          ctx.save();
          ctx.globalAlpha = Math.sin(k * Math.PI) * 0.95;
          heart(ctx, p.x, p.y, p.size, p.color);
          ctx.restore();
          break;
        }
        default:
          break;
      }
    }
    // 叠加发光类
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.list) {
      const k = p.age / p.life;
      if (p.kind === 'ember') {
        const a = (1 - k) * (0.7 + 0.3 * Math.sin(p.age * 18 + p.seed));
        star4(ctx, p.x, p.y, p.size * (1 - k * 0.4), p.color, a, p.rot);
        const s = p.size * 4;
        ctx.globalAlpha = a * 0.35;
        ctx.drawImage(sprites.glow, p.x - s / 2, p.y - s / 2, s, s);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'dust') {
        const tw = 0.35 + 0.45 * Math.sin(p.age * 2.2 + p.seed * 3);
        const a = Math.sin(k * Math.PI) * tw;
        ctx.globalAlpha = a;
        const s = p.size * 5;
        ctx.drawImage(sprites.glow, p.x - s / 2, p.y - s / 2, s, s);
        ctx.globalAlpha = a * 1.2;
        star4(ctx, p.x, p.y, p.size * 0.8, p.color, a, p.rot);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'firefly') {
        const pulse = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(p.age * 1.7 + p.seed)), 2.5);
        const a = Math.min(1, k * 4) * Math.min(1, (1 - k) * 3) * pulse;
        ctx.globalAlpha = a;
        const s = p.size * 6;
        ctx.drawImage(sprites.glow, p.x - s / 2, p.y - s / 2, s, s);
        star4(ctx, p.x, p.y, p.size, p.color, Math.min(1, a * 1.4), p.rot);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'spark') {
        const a = Math.pow(1 - k, 1.4);
        star4(ctx, p.x, p.y, p.size * (0.6 + 0.6 * (1 - k)), p.color, a, p.rot);
        if (q >= 2) {
          const s = p.size * 4.5;
          ctx.globalAlpha = a * 0.4;
          ctx.drawImage(sprites.glow, p.x - s / 2, p.y - s / 2, s, s);
          ctx.globalAlpha = 1;
        }
      }
    }
    ctx.restore();
  }
}

export function emitEmbers(particles: Particles, x: number, y: number, campfire: boolean, count = 1): void {
  for (let i = 0; i < count; i++) {
    particles.spawn('ember', x + (Math.random() - 0.5) * (campfire ? 90 : 46), y - 12 + (Math.random() - 0.5) * 14, {
      vx: (Math.random() - 0.5) * 34 - 8,
      vy: -(30 + Math.random() * (campfire ? 80 : 50)),
      g: -8,
      drag: 0.99,
      life: 1.1 + Math.random() * 1.5,
      size: 2.2 + Math.random() * (campfire ? 3.4 : 2.4),
      color: Math.random() < 0.35 ? '#fff0b0' : Math.random() < 0.6 ? '#ffb347' : '#ff7a2a',
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 4,
      sway: 0.8 + Math.random(),
    });
  }
}

export function emitSparks(particles: Particles, x: number, y: number, n: number, colors: string[] = ['#fff0b0', '#ffd27a', '#ffe9a8'], speed = 150): void {
  particles.burst('spark', x, y, n, 16, { speed: [30, speed], life: [0.6, 1.3], size: [4, 9], color: colors, up: 20, g: 20 });
}

export function emitHearts(particles: Particles, x: number, y: number, n = 3): void {
  for (let i = 0; i < n; i++) {
    particles.spawn('heart', x + (Math.random() - 0.5) * 30, y, {
      vx: (Math.random() - 0.5) * 20,
      vy: -34 - Math.random() * 26,
      g: -4,
      drag: 0.99,
      life: 1.2 + Math.random() * 0.5,
      size: 6 + Math.random() * 3,
      color: Math.random() < 0.5 ? '#ff8d7c' : '#ffb0a0',
      sway: 1.2 + Math.random(),
    });
  }
}

export function emitNotes(particles: Particles, x: number, y: number, n = 1): void {
  for (let i = 0; i < n; i++) {
    particles.spawn('note', x + (Math.random() - 0.5) * 20, y, {
      vx: 14 + Math.random() * 18,
      vy: -26 - Math.random() * 20,
      g: -3,
      drag: 0.995,
      life: 1.8 + Math.random() * 0.6,
      size: 7 + Math.random() * 3,
      color: Math.random() < 0.4 ? '#e2603f' : '#6b4a2c',
      sway: 1.4,
      text: Math.random() < 0.3 ? 'double' : '',
    });
  }
}

export function emitDroplets(particles: Particles, x: number, y: number, n = 4): void {
  for (let i = 0; i < n; i++) {
    particles.spawn('droplet', x + (Math.random() - 0.5) * 22, y, {
      vx: (Math.random() - 0.5) * 50,
      vy: -24 - Math.random() * 34,
      g: 220,
      drag: 0.995,
      life: 0.55 + Math.random() * 0.3,
      size: 2.4 + Math.random() * 1.8,
      color: Math.random() < 0.5 ? '#e9fbff' : '#8fd4ee',
    });
  }
}

export function emitBreath(particles: Particles, x: number, y: number, dir = -1): void {
  particles.spawn('breath', x, y, {
    vx: dir * (22 + Math.random() * 10),
    vy: -16 - Math.random() * 8,
    g: -2,
    drag: 0.985,
    life: 1.5 + Math.random() * 0.4,
    size: 18 + Math.random() * 6,
    sway: 0.6,
  });
}

export function emitBurstPetal(particles: Particles, w: number): void {
  particles.spawn('petal', Math.random() * w * 0.6 + w * 0.3, -30 - Math.random() * 30, {
    vx: -20 - Math.random() * 26,
    vy: 26 + Math.random() * 26,
    g: 4,
    drag: 0.999,
    life: 7 + Math.random() * 3,
    size: 5 + Math.random() * 4,
    color: Math.random() < 0.5 ? '#ffc4c0' : Math.random() < 0.6 ? '#ffd9a0' : '#ffe9c8',
    rot: Math.random() * 6,
    vr: (Math.random() - 0.5) * 2.4,
    sway: 1.6 + Math.random() * 1.4,
  });
}

export function emitDust(particles: Particles, x: number, y: number, color: string): void {
  particles.spawn('dust', x, y, {
    vx: (Math.random() - 0.5) * 10,
    vy: -4 - Math.random() * 8,
    g: -1,
    drag: 1,
    life: 4 + Math.random() * 4,
    size: 1.4 + Math.random() * 2,
    color,
    sway: 0.8 + Math.random() * 0.8,
  });
}

export function emitFireflies(particles: Particles, x: number, y: number): void {
  particles.spawn('firefly', x, y, {
    vx: (Math.random() - 0.5) * 16,
    vy: (Math.random() - 0.5) * 10,
    g: 0,
    drag: 0.997,
    life: 5 + Math.random() * 4,
    size: 2.4 + Math.random() * 1.6,
    color: Math.random() < 0.6 ? '#f4f28a' : '#ffd98a',
    sway: 1.8 + Math.random() * 1.6,
  });
}

export { rgba };
