"use client";

import { useEffect, useRef } from "react";
import {
  type VisQuestion,
  interleaveBuckets,
  easeInOutCubic,
  easeOutCubic,
  clamp01,
  lerp,
  INK_SOFT,
  CREAM,
} from "./experience";

// ============================================================================
// LivelyStage — a 2D <canvas> "reel": responses pour into bucket columns, live
// counters tick up, and (as creativity rises) trails, glow and confetti kick
// in. Drives off a timeline t in [0,1]; the parent owns transport (play/scrub)
// and passes `seekT` while scrubbing, `playToken` to (re)start autoplay.
// ============================================================================

interface Props {
  questions: VisQuestion[];
  heroIndex: number;
  creativity: number; // 0..1
  playToken: number; // bump to restart autoplay from 0
  seekT: number | null; // when set, render this t and pause autoplay
  onProgress?: (t: number) => void;
  durationMs?: number;
  height?: number;
}

interface Confetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
  rot: number;
}

export function LivelyStage({
  questions,
  heroIndex,
  creativity,
  playToken,
  seekT,
  onProgress,
  durationMs = 5200,
  height = 420,
}: Props) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live values read inside the rAF loop without re-subscribing.
  const creativityRef = useRef(creativity);
  const heroRef = useRef(heroIndex);
  const seekRef = useRef(seekT);
  const questionsRef = useRef(questions);
  creativityRef.current = creativity;
  heroRef.current = heroIndex;
  seekRef.current = seekT;
  questionsRef.current = questions;

  // Animation clock state (kept in refs; the loop mutates them).
  const tRef = useRef(0);
  const playingRef = useRef(true);
  const lastTsRef = useRef<number | null>(null);
  const lastReportRef = useRef(0);
  const confettiRef = useRef<Confetti[]>([]);
  const milestoneRef = useRef<Set<string>>(new Set());
  const playTokenRef = useRef(playToken);
  playTokenRef.current = playToken;
  const seenKeyRef = useRef("");

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let dpr = Math.min(2, window.devicePixelRatio || 1);
    let cssW = wrap.clientWidth || 640;
    let cssH = height;

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cssW = wrap.clientWidth || 640;
      cssH = height;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let raf = 0;

    const draw = (ts: number) => {
      raf = requestAnimationFrame(draw);
      const q = questionsRef.current[heroRef.current];

      // (re)start the reel when replayed or the hero question changes — handled
      // in-loop (not via an effect) so the frame-delta clock is never thrashed.
      const key = `${playTokenRef.current}:${heroRef.current}`;
      if (seenKeyRef.current !== key) {
        seenKeyRef.current = key;
        tRef.current = 0;
        playingRef.current = true;
        confettiRef.current = [];
        milestoneRef.current = new Set();
      }

      // advance clock
      if (lastTsRef.current == null) lastTsRef.current = ts;
      const dt = Math.min(64, ts - lastTsRef.current);
      lastTsRef.current = ts;

      const seek = seekRef.current;
      if (seek != null) {
        tRef.current = clamp01(seek);
        playingRef.current = false;
      } else if (playingRef.current) {
        tRef.current += dt / durationMs;
        if (tRef.current >= 1) {
          tRef.current = 1;
          playingRef.current = false;
        }
      }
      const t = tRef.current;

      // throttled progress report (~12fps) so the parent scrubber can follow
      if (onProgress && ts - lastReportRef.current > 80) {
        lastReportRef.current = ts;
        onProgress(t);
      }

      const c = clamp01(creativityRef.current);
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      // subtle camera wobble at high creativity
      if (c > 0.45) {
        const amp = (c - 0.45) * 6;
        ctx.translate(Math.sin(ts / 700) * amp, Math.cos(ts / 900) * amp * 0.5);
      }

      drawBackground(ctx, cssW, cssH, ts, c);

      if (!q || q.total <= 0) {
        ctx.fillStyle = "rgba(251,247,239,0.5)";
        ctx.font = "600 16px var(--font-inter), system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Waiting for the first responses…", cssW / 2, cssH / 2);
        ctx.restore();
        return;
      }

      drawPourIn(ctx, cssW, cssH, q, t, ts, c, confettiRef.current, milestoneRef.current);
      drawConfetti(ctx, confettiRef.current, dt);

      ctx.restore();
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height, durationMs]);

  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden rounded-2xl" style={{ height }}>
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// drawing helpers
// ---------------------------------------------------------------------------

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, ts: number, c: number) {
  // deep gradient base
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#0d1330");
  g.addColorStop(1, "#0a0e22");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // floating dot field (density scales with creativity)
  const n = Math.round(8 + c * 46);
  ctx.save();
  for (let i = 0; i < n; i++) {
    const seed = i * 97.13;
    const x = (Math.sin(seed) * 0.5 + 0.5) * w;
    const baseY = (Math.cos(seed * 1.7) * 0.5 + 0.5) * h;
    const y = (baseY + ts * (0.004 + (i % 5) * 0.002)) % h;
    const r = 0.6 + (i % 3) * 0.7;
    ctx.globalAlpha = 0.05 + c * 0.14;
    ctx.fillStyle = i % 2 ? "#22D3EE" : "#FF2E88";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPourIn(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  q: VisQuestion,
  t: number,
  ts: number,
  c: number,
  confetti: Confetti[],
  milestones: Set<string>,
) {
  const padX = 20;
  const topPad = 64;
  const bottomPad = 54;
  const floorY = h - bottomPad;
  const buckets = q.buckets;
  const n = Math.max(1, buckets.length);
  const colW = (w - padX * 2) / n;

  // headline counter
  const revealedF = easeInOutCubic(t) * q.total;
  const revealed = Math.round(revealedF);
  ctx.textAlign = "center";
  ctx.fillStyle = CREAM;
  ctx.font = "800 40px var(--font-outfit), system-ui, sans-serif";
  if (c > 0.3) {
    ctx.shadowColor = "rgba(255,46,136,0.55)";
    ctx.shadowBlur = 8 + c * 26;
  }
  ctx.fillText(String(revealed), w / 2, 40);
  ctx.shadowBlur = 0;
  ctx.font = "600 12px var(--font-inter), system-ui, sans-serif";
  ctx.fillStyle = "rgba(251,247,239,0.55)";
  ctx.fillText(revealed === 1 ? "RESPONSE" : "RESPONSES", w / 2, 56);

  // interleaved reveal order → per-bucket active counts
  const counts = buckets.map((b) => b.count);
  const order = interleaveBuckets(counts);
  const active = buckets.map(() => 0);
  for (let i = 0; i < revealed && i < order.length; i++) active[order[i]]++;

  // chip sizing so the tallest final stack fits
  const maxCount = Math.max(1, ...counts);
  const availH = floorY - topPad;
  const perRow = 1;
  const chipGap = 2;
  let chipR = Math.min(13, Math.max(5, (availH / maxCount - chipGap) / 2));
  const stackStep = chipR * 2 + chipGap;

  buckets.forEach((b, bi) => {
    const cx = padX + colW * bi + colW / 2;
    const act = active[bi];

    // column glow plate for the leader
    const isLeader = b.count === maxCount && b.count > 0;

    // milestone confetti (creativity-gated)
    if (c > 0.4 && b.count > 0) {
      const frac = act / b.count;
      for (const m of [0.5, 1]) {
        const id = `${bi}:${m}`;
        if (frac >= m && !milestones.has(id)) {
          milestones.add(id);
          spawnConfetti(confetti, cx, floorY - act * stackStep, b.color, Math.round(10 + c * 26));
        }
      }
    }

    // stacked chips
    for (let s = 0; s < act; s++) {
      const col = s % perRow;
      const row = Math.floor(s / perRow);
      const x = cx + (col - (perRow - 1) / 2) * stackStep;
      let y = floorY - row * stackStep - chipR;

      // the most-recent few chips "fall" into place for a pour feel
      const ageFromTop = act - 1 - s;
      if (ageFromTop < 5 && revealed < q.total) {
        const fall = clamp01(1 - ageFromTop * 0.22 - (revealedF - revealed + 0.5));
        const fromY = topPad - 30 - ageFromTop * 10;
        y = lerp(fromY, y, easeOutCubic(1 - fall));
      }

      ctx.beginPath();
      ctx.fillStyle = b.color;
      if (c > 0.25) {
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 4 + c * 12;
      }
      ctx.arc(x, y, chipR, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      // glossy top highlight
      ctx.beginPath();
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.arc(x - chipR * 0.3, y - chipR * 0.35, chipR * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }

    // live count above the stack
    const stackTop = floorY - Math.max(act, 0) * stackStep;
    ctx.textAlign = "center";
    ctx.font = "800 18px var(--font-outfit), system-ui, sans-serif";
    ctx.fillStyle = isLeader ? b.color : CREAM;
    ctx.fillText(String(act), cx, Math.min(stackTop - 8, floorY - 8));

    // label pill under the floor
    const label = b.label.length > 14 ? b.label.slice(0, 13) + "…" : b.label;
    ctx.font = "600 12px var(--font-inter), system-ui, sans-serif";
    ctx.fillStyle = INK_SOFT;
    const tw = ctx.measureText(label).width + 16;
    roundRect(ctx, cx - tw / 2, floorY + 10, tw, 22, 11);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fill();
    ctx.fillStyle = "rgba(251,247,239,0.82)";
    ctx.fillText(label, cx, floorY + 25);

    // color key dot
    ctx.beginPath();
    ctx.fillStyle = b.color;
    ctx.arc(cx - tw / 2 + 2, floorY + 21, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  // floor line
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, floorY + 2);
  ctx.lineTo(w - padX, floorY + 2);
  ctx.stroke();

  // NPS badge if relevant
  if (q.npsScore != null) {
    ctx.textAlign = "right";
    ctx.font = "800 13px var(--font-outfit), system-ui, sans-serif";
    ctx.fillStyle = "#22D3EE";
    ctx.fillText(`NPS ${q.npsScore}`, w - padX, 24);
  }
}

function spawnConfetti(arr: Confetti[], x: number, y: number, color: string, count: number) {
  const palette = [color, "#FFC53D", "#22D3EE", "#FF2E88", "#34D399", "#FBF7EF"];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 1.5 + Math.random() * 4.5;
    arr.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 2.5,
      life: 1,
      color: palette[i % palette.length],
      size: 2 + Math.random() * 3,
      rot: Math.random() * Math.PI,
    });
  }
  if (arr.length > 500) arr.splice(0, arr.length - 500);
}

function drawConfetti(ctx: CanvasRenderingContext2D, arr: Confetti[], dt: number) {
  const step = Math.max(0.5, dt / 16);
  for (let i = arr.length - 1; i >= 0; i--) {
    const p = arr[i];
    p.vy += 0.12 * step;
    p.x += p.vx * step;
    p.y += p.vy * step;
    p.rot += 0.1 * step;
    p.life -= 0.012 * step;
    if (p.life <= 0) {
      arr.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 1.6);
    ctx.restore();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
