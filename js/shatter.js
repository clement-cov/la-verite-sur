/**
 * Realistic Glass / Mirror Shatter Transition
 * -------------------------------------------
 * Renders a seamless snapshot of the landing page onto a high-DPI canvas,
 * fractures it into exact Voronoi glass shards radiating from the click point,
 * draws spiderweb fracture cracks, and drops the tumbling mirror shards
 * with gravity, specular glints, beveled edges, and cast shadows onto the
 * detective board revealed underneath.
 */

function playGlassShatterSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // 1. Sharp crack impact (band-passed noise burst)
    const bufferSize = Math.floor(ctx.sampleRate * 0.35);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.exp(-i / (ctx.sampleRate * 0.045));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.setValueAtTime(2400, now);

    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.28, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    noise.connect(highpass);
    highpass.connect(crackGain);
    crackGain.connect(ctx.destination);
    noise.start(now);

    // 2. Cascading slow-motion crystalline mirror shard chimes
    const shardFreqs = [2950, 3620, 4180, 5120, 6240, 3310, 4680, 5890, 7120, 3920, 5440];
    shardFreqs.forEach((freq, idx) => {
      const start = now + 0.08 + idx * 0.11 + Math.random() * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq + (Math.random() - 0.5) * 320, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.86, start + 0.28);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.036 * (1 - idx / 16), start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24 + Math.random() * 0.18);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 3100);
  } catch {
    // Audio playback is optional; never block the visual transition.
  }
}

/**
 * Clips a convex polygon against half-plane: dot(P - mid, normal) <= 0
 * where normal points from seed A toward seed B, keeping the side closer to A.
 */
function clipPolygonHalfPlane(poly, ax, ay, bx, by) {
  if (poly.length === 0) return poly;
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  const nx = bx - ax;
  const ny = by - ay;

  const out = [];
  const n = poly.length;

  const dist = (p) => (p.x - mx) * nx + (p.y - my) * ny;

  for (let i = 0; i < n; i++) {
    const curr = poly[i];
    const next = poly[(i + 1) % n];
    const dc = dist(curr);
    const dn = dist(next);
    const currIn = dc <= 0;
    const nextIn = dn <= 0;

    if (currIn) {
      out.push(curr);
      if (!nextIn) {
        const t = dc / (dc - dn);
        out.push({
          x: curr.x + (next.x - curr.x) * t,
          y: curr.y + (next.y - curr.y) * t,
        });
      }
    } else if (nextIn) {
      const t = dc / (dc - dn);
      out.push({
        x: curr.x + (next.x - curr.x) * t,
        y: curr.y + (next.y - curr.y) * t,
      });
    }
  }
  return out;
}

/**
 * Generates radial-biased seed points centered around impact (cx, cy)
 * so shards are fine splinters near the impact and dramatic glass panes outward.
 */
function generateShatterSeeds(w, h, cx, cy) {
  const seeds = [];
  const maxR = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));

  // Inner splinter ring right at impact
  seeds.push({ x: cx + (Math.random() - 0.5) * 14, y: cy + (Math.random() - 0.5) * 14 });

  const rings = [
    { count: 6, rMin: 0.05, rMax: 0.13 },
    { count: 10, rMin: 0.16, rMax: 0.30 },
    { count: 13, rMin: 0.34, rMax: 0.56 },
    { count: 15, rMin: 0.62, rMax: 1.04 },
  ];

  rings.forEach((ring) => {
    const baseAngle = Math.random() * Math.PI * 2;
    for (let i = 0; i < ring.count; i++) {
      const angle =
        baseAngle +
        (i / ring.count) * Math.PI * 2 +
        (Math.random() - 0.5) * (Math.PI / ring.count) * 0.9;
      const frac = ring.rMin + Math.random() * (ring.rMax - ring.rMin);
      const r = frac * maxR;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      // Keep seeds reasonably near screen bounds
      if (x > -w * 0.2 && x < w * 1.2 && y > -h * 0.2 && y < h * 1.2) {
        seeds.push({ x, y });
      }
    }
  });

  return seeds;
}

/**
 * Computes exact watertight Voronoi polygon cells covering [0, w] x [0, h].
 */
function buildVoronoiCells(seeds, w, h) {
  const bounds = [
    { x: -2, y: -2 },
    { x: w + 2, y: -2 },
    { x: w + 2, y: h + 2 },
    { x: -2, y: h + 2 },
  ];

  const cells = [];

  for (let i = 0; i < seeds.length; i++) {
    const a = seeds[i];
    let poly = bounds;
    for (let j = 0; j < seeds.length; j++) {
      if (i === j) continue;
      const b = seeds[j];
      poly = clipPolygonHalfPlane(poly, a.x, a.y, b.x, b.y);
      if (poly.length < 3) break;
    }
    if (poly.length >= 3) {
      let cx = 0;
      let cy = 0;
      for (const p of poly) {
        cx += p.x;
        cy += p.y;
      }
      cx /= poly.length;
      cy /= poly.length;
      cells.push({ poly, cx, cy });
    }
  }

  return cells;
}

/**
 * Paints the exact current landing screen (hero photo + vignette + title + CTA)
 * onto an offscreen snapshot canvas so glass shards carry the real landing visuals.
 */
function createLandingSnapshot(w, h, dpr) {
  const snap = document.createElement("canvas");
  snap.width = Math.round(w * dpr);
  snap.height = Math.round(h * dpr);
  const ctx = snap.getContext("2d");
  ctx.scale(dpr, dpr);

  // Dark base
  ctx.fillStyle = "#08090c";
  ctx.fillRect(0, 0, w, h);

  // Draw hero image (already B&W in JPEG — avoid slow Safari ctx.filter!)
  const img = document.getElementById("landing-image");
  if (img && img.complete && img.naturalWidth > 0) {
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.max(w / iw, h / ih) * 1.02;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (w - dw) * 0.5;
    const dy = (h - dh) * 0.46;
    ctx.drawImage(img, dx, dy, dw, dh);
    // Match CSS brightness(0.72) cleanly without GPU filter allocation
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.fillRect(0, 0, w, h);
  }

  // Vignette matching CSS
  const rad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.48,
    Math.min(w, h) * 0.15,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72
  );
  rad.addColorStop(0, "rgba(6, 8, 12, 0.34)");
  rad.addColorStop(0.65, "rgba(6, 8, 12, 0.62)");
  rad.addColorStop(1, "rgba(4, 5, 8, 0.88)");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Subtle mirror glass reflection streak
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0.28, "rgba(255,255,255,0)");
  sheen.addColorStop(0.47, "rgba(220,235,255,0.06)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0.11)");
  sheen.addColorStop(0.54, "rgba(220,235,255,0.04)");
  sheen.addColorStop(0.75, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Draw title matching DOM rect (uppercase + letter-spacing)
  const titleEl = document.getElementById("landing-title");
  if (titleEl) {
    const rect = titleEl.getBoundingClientRect();
    const cs = window.getComputedStyle(titleEl);
    ctx.save();
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if ("letterSpacing" in ctx && cs.letterSpacing) {
      ctx.letterSpacing = cs.letterSpacing;
    }
    ctx.fillStyle = cs.color || "#f5f1ea";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 6;
    ctx.fillText(
      titleEl.textContent.trim().toUpperCase(),
      rect.left + rect.width * 0.5,
      rect.top + rect.height * 0.5
    );
    ctx.restore();
  }

  // Draw CTA button matching DOM rect
  const btnEl = document.getElementById("discover-btn");
  if (btnEl) {
    const rect = btnEl.getBoundingClientRect();
    const cs = window.getComputedStyle(btnEl);
    ctx.save();
    ctx.fillStyle = "rgba(12, 13, 18, 0.58)";
    ctx.strokeStyle = "rgba(245, 241, 234, 0.52)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(rect.left, rect.top, rect.width, rect.height, 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.fillStyle = "#f5f1ea";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      btnEl.textContent.trim().toUpperCase(),
      rect.left + rect.width * 0.5,
      rect.top + rect.height * 0.5 + 1
    );
    ctx.restore();
  }

  return snap;
}

/**
 * Triggers the full-screen glass/mirror shatter transition.
 * @param {object} opts
 * @param {number} opts.impactX - viewport X of impact
 * @param {number} opts.impactY - viewport Y of impact
 * @param {Function} opts.onRevealBoard - called immediately when canvas takes over
 * @param {Function} opts.onComplete - called when all shards have fallen
 */
export function runGlassShatterTransition({
  impactX,
  impactY,
  onRevealBoard,
  onComplete,
}) {
  const canvas = document.getElementById("shatter-canvas");
  if (!canvas) {
    onRevealBoard?.();
    onComplete?.();
    return;
  }

  const w = window.innerWidth;
  const h = window.innerHeight;
  // Keep 1x logical resolution during fast-moving shatter to cut mobile/Retina VRAM by 4x-9x
  const dpr = 1;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  canvas.classList.add("active");

  const ctx = canvas.getContext("2d");

  const cx = Number.isFinite(impactX) ? impactX : w * 0.5;
  const cy = Number.isFinite(impactY) ? impactY : h * 0.55;

  // 1. Capture landing snapshot BEFORE hiding landing DOM
  const snapshot = createLandingSnapshot(w, h, dpr);

  // 2. Build Voronoi shards radiating from impact
  const seeds = generateShatterSeeds(w, h, cx, cy);
  const cells = buildVoronoiCells(seeds, w, h);
  const maxDist = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));

  const TOTAL_DURATION_MS = 3100;

  // Build unmistakable 3-second slow-motion shard physics
  const shards = cells.map((cell) => {
    const dx = cell.cx - cx;
    const dy = cell.cy - cy;
    const dist = Math.hypot(dx, dy);
    const normDist = dist / (maxDist || 1);
    const angle = Math.atan2(dy, dx);

    // Subtle slow-motion outward radial drift
    const blast = (1 - normDist * 0.72) * (36 + Math.random() * 48);
    const vx = Math.cos(angle) * blast + (Math.random() - 0.5) * 24;
    const vy =
      Math.sin(angle) * blast * 0.42 - (18 + Math.random() * 40) * (1 - normDist * 0.5);

    // Phase 1 (0 -> 0.85s): slow dramatic spiderweb cracking across the mirror
    // Phase 2 (0.95s -> 1.80s): cascading slow-motion detachment from center outward
    const crackAt = normDist * 780;
    const detachAt = 920 + normDist * 740 + Math.random() * 140;

    // Calibrate gravity per shard so shards continuously clear the bottom edge between 2.65s and 3.05s
    const finishSec = 2.68 + normDist * 0.24 + Math.random() * 0.16;
    const fallSec = Math.max(1.15, finishSec - detachAt / 1000);
    const fallDist = Math.max(180, h + 150 - cell.cy);
    const rawGravity = (2 * (fallDist - vy * fallSec)) / (fallSec * fallSec);
    const gravity = Math.max(85, Math.min(540, rawGravity));

    // Relative polygon vertices centered around shard centroid
    const localPoly = cell.poly.map((p) => ({ x: p.x - cell.cx, y: p.y - cell.cy }));

    return {
      cx: cell.cx,
      cy: cell.cy,
      localPoly,
      dist,
      normDist,
      crackAt,
      detachAt,
      x: 0,
      y: 0,
      vx,
      vy,
      rotZ: 0,
      vRotZ: (Math.random() - 0.5) * (0.92 - normDist * 0.3),
      pitch: 0,
      vPitch: (Math.random() - 0.5) * 1.35,
      yaw: 0,
      vYaw: (Math.random() - 0.5) * 1.15,
      gravity,
      glintPhase: Math.random() * Math.PI * 2,
      alive: true,
    };
  });

  // 3. Hand off immediately from DOM landing to Canvas mirror + reveal corkboard behind
  playGlassShatterSound();
  onRevealBoard?.();

  const startTime = performance.now();
  let lastTime = startTime;

  function drawShardPolygon(targetCtx, poly) {
    targetCtx.beginPath();
    targetCtx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) {
      targetCtx.lineTo(poly[i].x, poly[i].y);
    }
    targetCtx.closePath();
  }

  function frame(now) {
    const elapsed = now - startTime;
    const dt = Math.min((now - lastTime) / 1000, 0.045);
    lastTime = now;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Smoothly fade any last remaining edge shards right at the 3.0s mark
    const endFade =
      elapsed > TOTAL_DURATION_MS - 220
        ? Math.max(0, (TOTAL_DURATION_MS - elapsed) / 220)
        : 1;

    // Damped slow-motion impact tremor during the fracture propagation phase
    let shakeX = 0;
    let shakeY = 0;
    if (elapsed < 760) {
      const mag = (1 - elapsed / 760) * 4.5;
      shakeX = (Math.random() - 0.5) * mag * 2;
      shakeY = (Math.random() - 0.5) * mag * 2;
    }

    let remaining = 0;

    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      if (!s.alive) continue;

      const detached = elapsed >= s.detachAt;

      if (detached) {
        s.vy += s.gravity * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rotZ += s.vRotZ * dt;
        s.pitch += s.vPitch * dt;
        s.yaw += s.vYaw * dt;

        if (s.cy + s.y > h + 340) {
          s.alive = false;
          continue;
        }
      }

      remaining++;

      const px = s.cx + s.x + (detached ? 0 : shakeX);
      const py = s.cy + s.y + (detached ? 0 : shakeY);

      const scaleX = detached ? Math.cos(s.yaw) : 1;
      const scaleY = detached ? Math.cos(s.pitch) : 1;
      // Avoid degenerate zero-width collapse while tumbling
      const sx = Math.abs(scaleX) < 0.08 ? (scaleX < 0 ? -0.08 : 0.08) : scaleX;
      const sy = Math.abs(scaleY) < 0.08 ? (scaleY < 0 ? -0.08 : 0.08) : scaleY;

      // Cast shadow on the corkboard below once detached
      if (detached) {
        const fallProgress = Math.min(1, (elapsed - s.detachAt) / 1100);
        const shadowOffset = 8 + fallProgress * 32;
        ctx.save();
        ctx.globalAlpha = endFade;
        ctx.translate(px + shadowOffset * 0.5, py + shadowOffset);
        ctx.rotate(s.rotZ);
        ctx.scale(sx, sy);
        drawShardPolygon(ctx, s.localPoly);
        ctx.fillStyle = `rgba(0, 0, 0, ${0.34 * (1 - fallProgress * 0.35)})`;
        ctx.fill();
        ctx.restore();
      }

      // Render the glass shard itself
      ctx.save();
      ctx.globalAlpha = endFade;
      ctx.translate(px, py);
      ctx.rotate(s.rotZ);
      ctx.scale(sx, sy);

      drawShardPolygon(ctx, s.localPoly);
      ctx.save();
      ctx.clip();

      // Draw the exact corresponding slice of the landing snapshot (in backing pixels)
      ctx.drawImage(
        snapshot,
        0,
        0,
        snapshot.width,
        snapshot.height,
        -s.cx,
        -s.cy,
        w,
        h
      );

      // Mirror specular glint as shard tilts in 3D
      if (detached) {
        const tiltReflect = Math.pow(
          Math.max(0, Math.sin(s.yaw * 1.4 + s.pitch + s.glintPhase)),
          4
        );
        if (tiltReflect > 0.06) {
          ctx.fillStyle = `rgba(235, 245, 255, ${(tiltReflect * 0.56).toFixed(3)})`;
          ctx.fill();
        }
      }
      ctx.restore();

      // Luminous fracture crack lines & beveled glass edge highlights
      if (elapsed >= s.crackAt) {
        const crackAge = Math.min(1, (elapsed - s.crackAt) / 180);
        drawShardPolygon(ctx, s.localPoly);
        ctx.strokeStyle = detached
          ? "rgba(235, 246, 255, 0.72)"
          : `rgba(245, 250, 255, ${(0.88 * crackAge).toFixed(3)})`;
        ctx.lineWidth = detached ? 1.5 : 1.35;
        ctx.stroke();

        // Dark inner glass thickness refraction edge
        if (detached) {
          ctx.strokeStyle = "rgba(10, 16, 24, 0.45)";
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    // Impact starburst flash right at the glass strike point
    if (elapsed < 850) {
      const flashAlpha = Math.max(0, 1 - elapsed / 850);
      const flashR = 24 + elapsed * 0.52;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, flashR);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(0.75 * flashAlpha).toFixed(3)})`);
      grad.addColorStop(0.35, `rgba(215, 235, 255, ${(0.28 * flashAlpha).toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, flashR, 0, Math.PI * 2);
      ctx.fill();
    }

    if (elapsed < TOTAL_DURATION_MS && remaining > 0) {
      requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, w, h);
      // Explicitly release backing canvas memory to prevent mobile/Safari VRAM accumulation
      snapshot.width = 0;
      snapshot.height = 0;
      canvas.width = 1;
      canvas.height = 1;
      canvas.classList.remove("active");
      onComplete?.();
    }
  }

  requestAnimationFrame(frame);
}
