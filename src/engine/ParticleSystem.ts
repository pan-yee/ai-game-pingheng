export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  stroke?: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  rotation: number;
  vRot: number;
  shape: 'circle' | 'shard' | 'confetti' | 'ring' | 'star' | 'spark';
}

export class ParticleSystem {
  private particles: Particle[] = [];

  public clear(): void {
    this.particles = [];
  }

  public emitImpact(x: number, y: number, intensity: number, theme: string): void {
    const count = Math.round(6 + intensity * 10);
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI + Math.random() * Math.PI * 2;
      const spd = (1.2 + Math.random() * 4.5) * (0.6 + intensity * 0.8);
      if (theme === 'puff') {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 20,
          y: y + (Math.random() - 0.5) * 10,
          vx: Math.cos(ang) * spd * 0.7,
          vy: -Math.abs(Math.sin(ang)) * spd * 0.7 - 0.8,
          size: 8 + Math.random() * 10,
          color: Math.random() > 0.4 ? '#FFFFFF' : '#E9D5FF',
          alpha: 0.9,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.25,
          gravity: -15,
          rotation: 0,
          vRot: 0,
          shape: 'circle',
        });
      } else if (theme === 'spark') {
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd * 1.3,
          vy: Math.sin(ang) * spd * 1.3 - 2,
          size: 4 + Math.random() * 5,
          color: Math.random() > 0.3 ? '#FDE047' : '#FB923C',
          stroke: '#78350F',
          alpha: 1,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.25,
          gravity: 220,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 12,
          shape: 'star',
        });
      } else {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 18,
          y: y + (Math.random() - 0.5) * 8,
          vx: Math.cos(ang) * spd,
          vy: -Math.abs(Math.sin(ang)) * spd - 0.8,
          size: 5 + Math.random() * 7,
          color: Math.random() > 0.5 ? '#FEF3C7' : '#D6D3D1',
          alpha: 0.85,
          life: 0,
          maxLife: 0.4 + Math.random() * 0.25,
          gravity: 90,
          rotation: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 6,
          shape: 'circle',
        });
      }
    }
  }

  public emitSuctionLock(x: number, y: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 16,
      color: '#38BDF8',
      alpha: 0.95,
      life: 0,
      maxLife: 0.42,
      gravity: 0,
      rotation: 0,
      vRot: 0,
      shape: 'ring',
    });
    this.emitImpact(x, y, 0.8, 'spark');
  }

  public emitSpringBoing(x: number, y: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 20,
      color: '#60A5FA',
      alpha: 0.95,
      life: 0,
      maxLife: 0.35,
      gravity: 0,
      rotation: 0,
      vRot: 0,
      shape: 'ring',
    });
    this.emitImpact(x, y, 1.0, 'spark');
  }

  public emitShatter(x: number, y: number, theme: string): void {
    const palettes: Record<string, string[]> = {
      glass: ['#E0F2FE', '#BAE6FD', '#FFFFFF', '#FDE68A'],
      porcelain: ['#FFFFFF', '#DBEAFE', '#2563EB', '#1D4ED8'],
      ice: ['#E0F2FE', '#7DD3FC', '#38BDF8', '#FFFFFF'],
      egg: ['#FEF9C3', '#FACC15', '#F59E0B', '#FFFFFF', '#FFFBEB'],
      wood: ['#D97706', '#92400E', '#F59E0B', '#78350F'],
    };
    const colors = palettes[theme] ?? palettes.glass;
    const count = theme === 'egg' ? 26 : 30;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI + Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 7.5;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 28,
        y: y + (Math.random() - 0.5) * 28,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 3.5,
        size: 6 + Math.random() * 9,
        color: colors[i % colors.length],
        stroke: '#1E293B',
        alpha: 1,
        life: 0,
        maxLife: 0.8 + Math.random() * 0.55,
        gravity: 340,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 18,
        shape: theme === 'egg' && i % 2 === 0 ? 'circle' : 'shard',
      });
    }
  }

  public emitVictoryConfetti(): void {
    const colors = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#EC4899', '#FDE047', '#A855F7'];
    for (let i = 0; i < 65; i++) {
      const fromLeft = i % 2 === 0;
      const sx = fromLeft ? 40 + Math.random() * 80 : 420 + Math.random() * 80;
      const sy = 220 + Math.random() * 140;
      this.particles.push({
        x: sx,
        y: sy,
        vx: (fromLeft ? 1 : -1) * (2.0 + Math.random() * 5.5) + (Math.random() - 0.5) * 2,
        vy: -5.5 - Math.random() * 6.5,
        size: 7 + Math.random() * 7,
        color: colors[i % colors.length],
        stroke: '#1F2937',
        alpha: 1,
        life: 0,
        maxLife: 1.8 + Math.random() * 1.1,
        gravity: 190,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 14,
        shape: i % 5 === 0 ? 'star' : 'confetti',
      });
    }
  }

  public update(dtSec: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.shape === 'ring') {
        p.size += 145 * dtSec;
        p.alpha = 1 - p.life / p.maxLife;
      } else {
        p.vy += p.gravity * dtSec;
        p.x += p.vx * 60 * dtSec;
        p.y += p.vy * 60 * dtSec;
        p.vx *= 0.985;
        p.rotation += p.vRot * dtSec;
        const remain = 1 - p.life / p.maxLife;
        p.alpha = remain < 0.35 ? remain / 0.35 : 1;
      }
    }
  }

  public draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4.5 * p.alpha;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'circle') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'shard') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-p.size * 0.55, -p.size * 0.35);
        ctx.lineTo(p.size * 0.65, -p.size * 0.15);
        ctx.lineTo(p.size * 0.15, p.size * 0.6);
        ctx.lineTo(-p.size * 0.45, p.size * 0.35);
        ctx.closePath();
        ctx.fill();
        if (p.stroke) {
          ctx.strokeStyle = p.stroke;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      } else if (p.shape === 'confetti') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
        if (p.stroke) {
          ctx.strokeStyle = p.stroke;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
        }
      } else if (p.shape === 'star') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        const spikes = 4;
        const outer = p.size * 0.7;
        const inner = p.size * 0.28;
        for (let k = 0; k < spikes * 2; k++) {
          const r = k % 2 === 0 ? outer : inner;
          const a = (k * Math.PI) / spikes;
          if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        if (p.stroke) {
          ctx.strokeStyle = p.stroke;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
}
