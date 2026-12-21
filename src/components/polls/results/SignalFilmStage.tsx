"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { type VisQuestion, interleaveBuckets, easeInOutCubic, easeOutCubic, clamp01 } from "./experience";

// ============================================================================
// SignalFilmStage — the cinematic 3D tier (Three.js). Responses accumulate as
// 3D chips dropping into per-bucket bins while the camera orbits; live count
// sprites float above each bin. Same timeline contract as LivelyStage.
// Loaded only on demand (dynamic import, ssr:false) so Three.js stays out of the
// 2D tiers' bundle.
// ============================================================================

interface Props {
  questions: VisQuestion[];
  heroIndex: number;
  creativity: number;
  playToken: number;
  seekT: number | null;
  onProgress?: (t: number) => void;
  durationMs?: number;
  height?: number;
}

const CHIP = 0.5; // chip size (world units)
const COLS = 4; // chips per row within a bin

export function SignalFilmStage({
  questions,
  heroIndex,
  creativity,
  playToken,
  seekT,
  onProgress,
  durationMs = 6000,
  height = 420,
}: Props) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const totalRef = useRef<HTMLDivElement | null>(null);

  const creativityRef = useRef(creativity);
  const seekRef = useRef(seekT);
  creativityRef.current = creativity;
  seekRef.current = seekT;

  const q = questions[heroIndex];

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap || !q || q.total <= 0) return;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0a0e22, 18, 40);

    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 7, 16);

    // lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(6, 12, 8);
    scene.add(key);
    const rim = new THREE.PointLight(0xff2e88, 0.8, 60);
    rim.position.set(-8, 6, -6);
    scene.add(rim);
    const rim2 = new THREE.PointLight(0x22d3ee, 0.7, 60);
    rim2.position.set(8, 4, -8);
    scene.add(rim2);

    // ground grid
    const grid = new THREE.GridHelper(40, 40, 0x24305e, 0x182248);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.35;
    scene.add(grid);

    // layout
    const buckets = q.buckets;
    const n = Math.max(1, buckets.length);
    const binSpacing = Math.max(3, Math.min(5.5, 22 / n));
    const counts = buckets.map((b) => b.count);
    const order = interleaveBuckets(counts);
    const total = order.length;

    // per-chip target transforms + colors
    const dummy = new THREE.Object3D();
    const perBin: number[] = buckets.map(() => 0);
    const targets: { x: number; y: number; z: number; bin: number; color: THREE.Color }[] = [];
    for (let i = 0; i < total; i++) {
      const bin = order[i];
      const s = perBin[bin]++;
      const col = s % COLS;
      const row = Math.floor(s / COLS);
      const binX = (bin - (n - 1) / 2) * binSpacing;
      const x = binX + (col - (COLS - 1) / 2) * (CHIP * 1.2);
      const y = row * (CHIP * 1.15) + CHIP / 2 + 0.05;
      const z = (Math.floor((s % (COLS * 2)) / COLS) - 0.5) * (CHIP * 1.2);
      targets.push({ x, y, z, bin, color: new THREE.Color(buckets[bin].color) });
    }

    const geo = new THREE.BoxGeometry(CHIP, CHIP * 0.55, CHIP);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.15 });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, total));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < total; i++) mesh.setColorAt(i, targets[i].color);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);

    // bin base pads
    const padMat = new THREE.MeshStandardMaterial({ color: 0x141a36, roughness: 0.8 });
    buckets.forEach((b, bi) => {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(CHIP * COLS * 1.3, 0.12, CHIP * 3), padMat);
      pad.position.set((bi - (n - 1) / 2) * binSpacing, 0, 0);
      scene.add(pad);
    });

    // count sprites above each bin
    const sprites = buckets.map((b, bi) => {
      const spr = makeLabelSprite(b.label, b.color);
      spr.position.set((bi - (n - 1) / 2) * binSpacing, 1, 0);
      scene.add(spr);
      return spr;
    });
    const spriteCounts = buckets.map(() => -1);

    // resize
    const resize = () => {
      const w = wrap.clientWidth || 640;
      renderer.setSize(w, height, false);
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // clock
    let tRef = 0;
    let playing = true;
    let last: number | null = null;
    let lastReport = 0;
    let raf = 0;

    const render = (ts: number) => {
      raf = requestAnimationFrame(render);
      if (last == null) last = ts;
      const dt = Math.min(64, ts - last);
      last = ts;

      const seek = seekRef.current;
      if (seek != null) {
        tRef = clamp01(seek);
        playing = false;
      } else if (playing) {
        tRef += dt / durationMs;
        if (tRef >= 1) {
          tRef = 1;
          playing = false;
        }
      }
      const t = tRef;
      const c = clamp01(creativityRef.current);

      if (onProgress && ts - lastReport > 80) {
        lastReport = ts;
        onProgress(t);
      }

      const revealedF = easeInOutCubic(t) * total;
      const revealed = Math.round(revealedF);

      // place instances
      const binActive = buckets.map(() => 0);
      for (let i = 0; i < total; i++) {
        const tg = targets[i];
        if (i < revealed) {
          binActive[tg.bin]++;
          const ageFromNew = revealed - 1 - i;
          let y = tg.y;
          if (ageFromNew < 6) {
            const drop = clamp01(1 - ageFromNew * 0.16 - (revealedF - revealed + 0.5));
            y = tg.y + (1 - easeOutCubic(1 - drop)) * 10;
          }
          dummy.position.set(tg.x, y, tg.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(1);
        } else {
          dummy.position.set(tg.x, -50, tg.z);
          dummy.scale.setScalar(0.001);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;

      // update count sprites
      buckets.forEach((b, bi) => {
        const act = binActive[bi];
        if (act !== spriteCounts[bi]) {
          spriteCounts[bi] = act;
          updateLabelSprite(sprites[bi], `${act}`, b.label, b.color);
        }
        const stackH = Math.ceil(Math.max(act, 1) / COLS) * (CHIP * 1.15);
        sprites[bi].position.y = stackH + 1.1;
      });

      // headline total overlay
      if (totalRef.current) {
        const shown = buckets.reduce((a, _, bi) => a + binActive[bi], 0);
        totalRef.current.textContent = String(shown);
      }

      // camera orbit (creativity adds motion)
      const orbit = ts / 4200 + Math.sin(ts / 3000) * c * 0.4;
      const radius = 15 + Math.sin(ts / 2600) * c * 2.5;
      camera.position.x = Math.sin(orbit) * radius;
      camera.position.z = Math.cos(orbit) * radius;
      camera.position.y = 6.5 + Math.sin(ts / 2000) * c * 1.5;
      camera.lookAt(0, 2.2, 0);

      rim.intensity = 0.6 + c * 0.9;
      rim2.intensity = 0.5 + c * 0.8;

      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(render);

    // react to replay/hero change by resetting the clock
    const resetToken = playToken;
    void resetToken;

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      geo.dispose();
      mat.dispose();
      padMat.dispose();
      sprites.forEach((s) => {
        (s.material as THREE.SpriteMaterial).map?.dispose();
        (s.material as THREE.SpriteMaterial).dispose();
      });
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, heroIndex, playToken, height, durationMs]);

  if (!q || q.total <= 0) {
    return (
      <div className="grid h-[420px] place-items-center rounded-2xl bg-ink-soft/70 text-sm text-cream/50">
        Nothing to screen yet.
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden rounded-2xl bg-[#0a0e22]" style={{ height }}>
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="pointer-events-none absolute left-0 right-0 top-3 text-center">
        <div ref={totalRef} className="font-display text-4xl font-black text-cream drop-shadow-[0_0_20px_rgba(255,46,136,0.5)]">
          0
        </div>
        <div className="text-[11px] font-semibold tracking-wide text-cream/55">RESPONSES · {q.prompt}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// label/count sprites (canvas textures)
// ---------------------------------------------------------------------------

function drawLabel(canvas: HTMLCanvasElement, count: string, label: string, color: string) {
  const ctx = canvas.getContext("2d")!;
  canvas.width = 256;
  canvas.height = 128;
  ctx.clearRect(0, 0, 256, 128);
  // count
  ctx.fillStyle = color;
  ctx.font = "800 64px 'Outfit', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.fillText(count, 128, 60);
  ctx.shadowBlur = 0;
  // label
  ctx.fillStyle = "rgba(251,247,239,0.85)";
  ctx.font = "600 22px 'Inter', system-ui, sans-serif";
  const lab = label.length > 16 ? label.slice(0, 15) + "…" : label;
  ctx.fillText(lab, 128, 100);
}

function makeLabelSprite(label: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  drawLabel(canvas, "0", label, color);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 2;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const spr = new THREE.Sprite(mat);
  spr.scale.set(3, 1.5, 1);
  spr.userData.canvas = canvas;
  return spr;
}

function updateLabelSprite(spr: THREE.Sprite, count: string, label: string, color: string) {
  const canvas = spr.userData.canvas as HTMLCanvasElement;
  drawLabel(canvas, count, label, color);
  const mat = spr.material as THREE.SpriteMaterial;
  if (mat.map) mat.map.needsUpdate = true;
}
