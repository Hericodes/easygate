"use client";

import { useEffect, useRef } from "react";

/**
 * Real-looking snow for Detty December: a full-screen canvas that falls in three depths, the way a camera
 * sees a snowfall. Far flakes are tiny and slow; mid flakes are crisp, lumpy clumps that tumble; a few near
 * flakes are big, soft and out of focus as they drift past. Every flake is shaded (lit top-left, a cool
 * shadow bottom-right) so it reads on the cream page as well as on dark posters, and a slow wind comes and
 * goes. It sits over the page but under the header and bottom bar, and never takes a tap. Pauses when the
 * tab is hidden; for people who ask for reduced motion it's a still flurry.
 */

const SPRITE = 64;

/** A snow clump: a few overlapping lobes, shaded so it looks round, with a soft cool drop shadow. */
function clumpSprite(seed: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE;
  const g = c.getContext("2d")!;
  let n = seed * 9301 + 49297;
  const rand = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
  const lobes = Array.from({ length: 4 + Math.floor(rand() * 3) }, (_, i) => {
    const a = (i / 5) * Math.PI * 2 + rand();
    const d = i === 0 ? 0 : 5 + rand() * 4;
    return { x: 32 + Math.cos(a) * d, y: 32 + Math.sin(a) * d, r: i === 0 ? 13 : 7 + rand() * 4 };
  });
  const shape = () => {
    g.beginPath();
    for (const l of lobes) {
      g.moveTo(l.x + l.r, l.y);
      g.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    }
  };
  g.filter = "blur(2.5px)";
  g.translate(1.5, 3);
  g.fillStyle = "rgba(52,60,92,0.30)";
  shape();
  g.fill();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.filter = "blur(0.6px)";
  const body = g.createRadialGradient(26, 24, 2, 32, 32, 22);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.55, "#f7f9fd");
  body.addColorStop(1, "#c9d3e6");
  g.fillStyle = body;
  shape();
  g.fill();
  return c;
}

/** An out-of-focus near flake: a big soft disc with a faint cool rim. */
function bokehSprite(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE;
  const g = c.getContext("2d")!;
  const b = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  b.addColorStop(0, "rgba(255,255,255,0.95)");
  b.addColorStop(0.6, "rgba(250,252,255,0.75)");
  b.addColorStop(0.82, "rgba(205,214,232,0.45)");
  b.addColorStop(1, "rgba(205,214,232,0)");
  g.fillStyle = b;
  g.fillRect(0, 0, SPRITE, SPRITE);
  return c;
}

export default function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const clumps = [1, 2, 3, 4, 5].map(clumpSprite);
    const bokeh = bokehSprite();

    type Flake = {
      x: number; y: number; size: number; vy: number; sway: number; phase: number; freq: number;
      alpha: number; spin: number; angle: number; drift: number; sprite: HTMLCanvasElement;
    };
    const flakes: Flake[] = [];
    let w = 0;
    let h = 0;

    const make = (anywhere: boolean): Flake => {
      const roll = Math.random();
      const near = roll > 0.94;
      const far = roll < 0.55;
      // size is the sprite's drawn width in px
      const size = near ? 26 + Math.random() * 26 : far ? 4 + Math.random() * 3.5 : 7.5 + Math.random() * 7;
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -size,
        size,
        vy: near ? 95 + Math.random() * 55 : far ? 22 + Math.random() * 14 : 42 + Math.random() * 28,
        sway: near ? 18 + Math.random() * 20 : 5 + Math.random() * (far ? 10 : 22),
        phase: Math.random() * Math.PI * 2,
        freq: 0.35 + Math.random() * 0.9,
        alpha: near ? 0.32 + Math.random() * 0.2 : far ? 0.6 + Math.random() * 0.25 : 0.88 + Math.random() * 0.12,
        spin: (Math.random() - 0.5) * 1.6,
        angle: Math.random() * Math.PI * 2,
        drift: near ? 1.6 : far ? 0.45 : 1,
        sprite: near ? bokeh : clumps[Math.floor(Math.random() * clumps.length)],
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.min(260, Math.max(90, Math.round((w * h) / 4200)));
      while (flakes.length < target) flakes.push(make(true));
      flakes.length = target;
    };

    const draw = (t: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const dpr = canvas.width / Math.max(1, w);
      for (const f of flakes) {
        const x = f.x + Math.sin(t * f.freq + f.phase) * f.sway;
        ctx.globalAlpha = f.alpha;
        ctx.setTransform(dpr, 0, 0, dpr, x * dpr, f.y * dpr);
        ctx.rotate(f.angle);
        ctx.drawImage(f.sprite, -f.size / 2, -f.size / 2, f.size, f.size);
      }
      ctx.globalAlpha = 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) {
      draw(0);
      return () => window.removeEventListener("resize", resize);
    }

    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const wind = Math.sin(t * 0.11) * 16 + Math.sin(t * 0.31 + 1) * 7; // gusts that come and go, px/s
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += wind * dt * f.drift;
        f.angle += f.spin * dt;
        if (f.y - f.size > h) Object.assign(f, make(false));
        if (f.x < -60) f.x += w + 120;
        if (f.x > w + 60) f.x -= w + 120;
      }
      draw(t);
      frame = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[25] h-full w-full" />;
}
