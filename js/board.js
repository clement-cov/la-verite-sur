/**
 * Detective Corkboard Engine
 * --------------------------
 * Handles randomized non-overlapping placement of the 20 story zones,
 * realistic detective artifact card rendering, sagging catenary red string
 * SVG connections with cast shadows, and smooth 2D camera pan/zoom.
 */

export const BOARD_W = 5400;
export const BOARD_H = 4200;
const MARGIN_X = 390;
const MARGIN_Y = 440;

const CARD_W = 440;
const CARD_H = 620;

/**
 * Generates N randomly positioned, non-overlapping zone placements spread
 * organically across the corkboard, then assigns steps 1..N along a varied
 * 2D path (moving left, right, up, and down) so the red string looks authentic.
 */
export function generateRandomLayout(count = 17) {
  const cols = 5;
  const rows = 4;
  const usableW = BOARD_W - MARGIN_X * 2;
  const usableH = BOARD_H - MARGIN_Y * 2;
  const cellW = usableW / cols;
  const cellH = usableH / rows;

  // 1. Create 20 jittered anchor centers across the corkboard
  const points = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const baseX = MARGIN_X + (c + 0.5) * cellW;
      const baseY = MARGIN_Y + (r + 0.5) * cellH;
      const jitterX = (Math.random() - 0.5) * cellW * 0.34;
      const jitterY = (Math.random() - 0.5) * cellH * 0.24;
      points.push({
        x: clamp(baseX + jitterX, MARGIN_X, BOARD_W - MARGIN_X),
        y: clamp(baseY + jitterY, MARGIN_Y, BOARD_H - MARGIN_Y),
      });
    }
  }

  // 2. Repulsion relaxation pass to guarantee generous open cork between cards
  const minDistX = CARD_W + 210;
  const minDistY = CARD_H + 160;

  for (let iter = 0; iter < 24; iter++) {
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const dx = points[j].x - points[i].x;
        const dy = points[j].y - points[i].y;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        if (absX < minDistX && absY < minDistY) {
          const overlapX = minDistX - absX;
          const overlapY = minDistY - absY;
          if (overlapX < overlapY) {
            const push = (overlapX * 0.52) * (dx >= 0 ? 1 : -1);
            points[i].x -= push;
            points[j].x += push;
          } else {
            const push = (overlapY * 0.52) * (dy >= 0 ? 1 : -1);
            points[i].y -= push;
            points[j].y += push;
          }
          points[i].x = clamp(points[i].x, MARGIN_X, BOARD_W - MARGIN_X);
          points[i].y = clamp(points[i].y, MARGIN_Y, BOARD_H - MARGIN_Y);
          points[j].x = clamp(points[j].x, MARGIN_X, BOARD_W - MARGIN_X);
          points[j].y = clamp(points[j].y, MARGIN_Y, BOARD_H - MARGIN_Y);
        }
      }
    }
  }

  // 3. Randomized 2D walk over the 20 points so consecutive steps travel
  //    genuinely left, right, up, and down with organic detective red-string lengths.
  const unused = points.map((pt, idx) => ({ ...pt, idx }));
  const ordered = [];

  // Pick a random starting pocket (preferring left/upper-ish half slightly for opening feel, still random)
  const startCandidates = unused.filter((p) => p.x < BOARD_W * 0.65);
  const firstPool = startCandidates.length ? startCandidates : unused;
  let current = firstPool[Math.floor(Math.random() * firstPool.length)];
  ordered.push(current);
  removeByIdx(unused, current.idx);

  let prevAngle = null;

  while (unused.length > 0 && ordered.length < count) {
    // Score remaining spots for natural varied detective-board leaps
    const scored = unused.map((cand) => {
      const dx = cand.x - current.x;
      const dy = cand.y - current.y;
      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);

      // Ideal red-string leap scaled for the 5400x4200 corkboard
      let distScore = 1 - Math.abs(dist - 1350) / 2200;
      if (dist < 680) distScore -= 0.45;
      if (dist > 2550) distScore -= 0.35;

      // Encourage direction changes (left/right/up/down variety)
      let turnBonus = 0;
      if (prevAngle !== null) {
        const angleDiff = Math.abs(Math.atan2(Math.sin(angle - prevAngle), Math.cos(angle - prevAngle)));
        if (angleDiff > 0.65 && angleDiff < 2.55) {
          turnBonus = 0.28;
        }
      }

      // Slight randomness so every shuffle creates a unique web
      const noise = Math.random() * 0.55;
      return { cand, score: distScore + turnBonus + noise, angle };
    });

    scored.sort((a, b) => b.score - a.score);
    const pickPoolSize = Math.min(3, scored.length);
    const picked = scored[Math.floor(Math.random() * pickPoolSize)];

    prevAngle = picked.angle;
    current = picked.cand;
    ordered.push(current);
    removeByIdx(unused, current.idx);
  }

  // 4. Attach organic tilt and exact pin offset for each card
  return ordered.map((pt) => {
    const rotation = (Math.random() - 0.5) * 8.4; // -4.2deg .. +4.2deg
    const pinOffsetY = -CARD_H * 0.5 + 24;
    const rad = (rotation * Math.PI) / 180;
    // Rotate local pin offset (0, pinOffsetY) into board-space coordinates
    const pinX = pt.x - pinOffsetY * Math.sin(rad);
    const pinY = pt.y + pinOffsetY * Math.cos(rad);

    return {
      x: pt.x,
      y: pt.y,
      rotation,
      pinX,
      pinY,
    };
  });
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function removeByIdx(arr, idx) {
  const pos = arr.findIndex((item) => item.idx === idx);
  if (pos !== -1) arr.splice(pos, 1);
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Renders the 20 detective artifact zone cards into #zones-layer.
 */
export function renderZones({
  container,
  zones,
  layout,
  activeIndex,
  visitedSet,
  onZoneClick,
  onZoneEdit,
  onCornerReveal,
}) {
  container.innerHTML = "";

  zones.forEach((zone, index) => {
    const pos = layout[index];
    const el = document.createElement("article");
    el.className = `story-zone style-${zone.style || "dossier"}`;
    el.dataset.index = String(index);
    el.dataset.id = String(zone.id);

    if (index === activeIndex) el.classList.add("is-active");
    if (visitedSet.has(index)) el.classList.add("is-visited");

    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    el.style.setProperty("--rot", `${pos.rotation.toFixed(2)}deg`);

    const numStr = String(zone.id).padStart(2, "0");
    const hasPhoto = Boolean(zone.photo && zone.photo.trim());

    const photoMarkup = hasPhoto
      ? `<img src="${escapeHtml(zone.photo)}" alt="${escapeHtml(zone.title)}" loading="lazy" decoding="async" draggable="false" />`
      : `<div class="photo-placeholder">
           <span class="placeholder-frame-mark">FILM 400TX · #${numStr}</span>
           <svg viewBox="0 0 36 36" width="28" height="28" fill="none" aria-hidden="true">
             <rect x="4" y="8" width="28" height="20" rx="2" stroke="currentColor" stroke-width="1.4" opacity="0.55"/>
             <circle cx="18" cy="18" r="5.5" stroke="currentColor" stroke-width="1.4" opacity="0.55"/>
             <path d="M12 8L14 5H22L24 8" stroke="currentColor" stroke-width="1.4" opacity="0.55"/>
           </svg>
           <span class="placeholder-label">Emplacement photo</span>
           <span class="placeholder-sub">Ajouter via data/story.js ou Éditer</span>
         </div>`;

    el.innerHTML = `
      <div class="zone-number-badge">${numStr}</div>

      <button
        type="button"
        class="zone-edit-trigger"
        title="Modifier cette zone (photo, texte, titre)"
        aria-label="Modifier la zone ${numStr}"
      >
        <svg viewBox="0 0 16 16" width="12" height="12" fill="none">
          <path d="M11.8 2.2L13.8 4.2L5.2 12.8L2.2 13.8L3.2 10.8L11.8 2.2Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        </svg>
        <span>Modifier</span>
      </button>

      <div class="card-surface ${zone.secondaryPhoto ? "has-corner-photo" : ""}">
        ${zone.style === "taped-photo" ? '<span class="masking-tape tape-left" aria-hidden="true"></span><span class="masking-tape tape-right" aria-hidden="true"></span>' : ""}
        ${zone.style === "dossier" ? '<span class="paperclip" aria-hidden="true"></span>' : ""}

        <div class="card-meta-bar">
          <span class="card-code">${escapeHtml(zone.code || `INDICE ${numStr}`)}</span>
          <span class="card-date">${escapeHtml(zone.date || "")}</span>
        </div>

        <div class="card-photo-frame ${hasPhoto ? "has-photo" : "is-empty"} orient-${escapeHtml(zone.photoOrientation || "landscape")}">
          ${photoMarkup}
          ${zone.photoCaption ? `<span class="photo-caption">${escapeHtml(zone.photoCaption)}</span>` : ""}
        </div>

        <div class="card-body">
          <h2 class="card-title">${escapeHtml(zone.title)}</h2>
          <p class="card-text">${escapeHtml(zone.text)}</p>
        </div>

        ${
          zone.note
            ? `<div class="card-handwritten-note">
                 <span>${escapeHtml(zone.note)}</span>
               </div>`
            : ""
        }

        ${
          zone.secondaryPhoto
            ? `<figure class="card-corner-photo is-hidden-reveal" role="button" tabindex="0" title="Cliquer pour révéler" aria-label="Révéler la photo cachée">
                 <span class="corner-tape" aria-hidden="true"></span>
                 <div class="corner-photo-inner">
                   <img src="${escapeHtml(zone.secondaryPhoto)}" alt="${escapeHtml(zone.secondaryPhotoCaption || "")}" loading="lazy" draggable="false" />
                   <div class="corner-reveal-cover" aria-hidden="true">
                     <span class="corner-reveal-q">?</span>
                     <span class="corner-reveal-label">Cliquer</span>
                   </div>
                 </div>
                 <figcaption data-revealed-caption="${escapeHtml(zone.secondaryPhotoCaption || "")}">???</figcaption>
               </figure>`
            : ""
        }
      </div>
    `;

    // Revealable corner photo (e.g. Xav DDL on Partie 11)
    const cornerPhoto = el.querySelector(".card-corner-photo");
    if (cornerPhoto) {
      cornerPhoto.addEventListener("click", (e) => {
        if (cornerPhoto.classList.contains("is-hidden-reveal")) {
          e.stopPropagation();
          revealCornerPhoto(cornerPhoto);
          onCornerReveal?.();
        }
      });
    }

    // Edit button (only interactive when edit mode is active)
    const editBtn = el.querySelector(".zone-edit-trigger");
    editBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      onZoneEdit?.(index);
    });

    // Clicking a zone directly in Overview mode jumps straight to it
    el.addEventListener("click", (e) => {
      onZoneClick?.(index, e);
    });

    container.appendChild(el);
  });

  resolveRealOverlaps(container, layout);
  syncPinCoordinates(container, layout);
}

/**
 * Post-render collision solver using each card's ACTUAL rendered width and height
 * (accounting for portrait photos, rotation, and Xav's corner inset) so NO two cards
 * can ever overlap or touch on the corkboard.
 */
export function resolveRealOverlaps(container, layout) {
  const cards = Array.from(container.querySelectorAll(".story-zone"));
  if (!cards.length) return;

  const padX = 95; // generous open cork gap horizontally
  const padY = 95; // generous open cork gap vertically
  const dims = cards.map((el) => ({
    el,
    idx: Number(el.dataset.index),
    w: (el.offsetWidth || CARD_W) + 34, // extra allowance for slight card tilt
    h: (el.offsetHeight || CARD_H) + 34,
  }));

  for (let iter = 0; iter < 30; iter++) {
    let moved = false;
    for (let i = 0; i < dims.length; i++) {
      for (let j = i + 1; j < dims.length; j++) {
        const a = dims[i];
        const b = dims[j];
        const pa = layout[a.idx];
        const pb = layout[b.idx];
        if (!pa || !pb) continue;

        const reqX = (a.w + b.w) * 0.5 + padX;
        const reqY = (a.h + b.h) * 0.5 + padY;
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        if (absX < reqX && absY < reqY) {
          moved = true;
          const overlapX = reqX - absX;
          const overlapY = reqY - absY;

          if (overlapX < overlapY) {
            const push = (overlapX * 0.54) * (dx >= 0 ? 1 : -1);
            pa.x = clamp(pa.x - push, MARGIN_X, BOARD_W - MARGIN_X);
            pb.x = clamp(pb.x + push, MARGIN_X, BOARD_W - MARGIN_X);
          } else {
            const push = (overlapY * 0.54) * (dy >= 0 ? 1 : -1);
            pa.y = clamp(pa.y - push, MARGIN_Y, BOARD_H - MARGIN_Y);
            pb.y = clamp(pb.y + push, MARGIN_Y, BOARD_H - MARGIN_Y);
          }
        }
      }
    }
    if (!moved) break;
  }

  // Apply final guaranteed non-overlapping positions to DOM
  dims.forEach(({ el, idx }) => {
    const pos = layout[idx];
    if (!pos) return;
    el.style.left = `${pos.x.toFixed(1)}px`;
    el.style.top = `${pos.y.toFixed(1)}px`;
  });
}

/**
 * Reveals a hidden corner photo with a Polaroid-develop pop animation.
 * Returns true if a hidden photo was newly revealed, false if already revealed.
 */
export function revealCornerPhoto(figureEl) {
  if (!figureEl || !figureEl.classList.contains("is-hidden-reveal")) {
    return false;
  }
  figureEl.classList.remove("is-hidden-reveal");
  figureEl.classList.add("is-revealed");
  figureEl.setAttribute("title", "");
  const cap = figureEl.querySelector("figcaption");
  if (cap && cap.dataset.revealedCaption) {
    cap.textContent = cap.dataset.revealedCaption;
  }
  return true;
}

/**
 * Measures each rendered card's true height so every red string attaches
 * dead-center to its 3D pushpin head, regardless of text length or font load.
 */
export function syncPinCoordinates(container, layout) {
  const cards = container.querySelectorAll(".story-zone");
  cards.forEach((el) => {
    const idx = Number(el.dataset.index);
    const pos = layout[idx];
    if (!pos) return;
    const h = el.offsetHeight || CARD_H;
    const localY = -h * 0.5 + 24;
    const rad = (pos.rotation * Math.PI) / 180;
    pos.pinX = pos.x - localY * Math.sin(rad);
    pos.pinY = pos.y + localY * Math.cos(rad);
  });
}

/**
 * Renders realistic sagging red yarn strings with cast shadows between
 * consecutive pins (1 -> 2 -> ... -> 20) into the SVG layer.
 */
export function renderRedStrings(layout, activeIndex, zones = []) {
  const svg = document.getElementById("strings-layer");
  const shadowsG = document.getElementById("strings-shadows");
  const threadsG = document.getElementById("strings-threads");
  const highlightsG = document.getElementById("strings-highlights");
  const loopsG = document.getElementById("strings-loops");

  if (!svg || !shadowsG || !threadsG || !highlightsG || !loopsG) return;

  svg.setAttribute("viewBox", `0 0 ${BOARD_W} ${BOARD_H}`);
  svg.setAttribute("width", String(BOARD_W));
  svg.setAttribute("height", String(BOARD_H));

  shadowsG.innerHTML = "";
  threadsG.innerHTML = "";
  highlightsG.innerHTML = "";
  loopsG.innerHTML = "";

  const NS = "http://www.w3.org/2000/svg";

  for (let i = 0; i < layout.length - 1; i++) {
    const a = layout[i];
    const b = layout[i + 1];
    const dx = b.pinX - a.pinX;
    const dy = b.pinY - a.pinY;
    const dist = Math.hypot(dx, dy);

    // Realistic gravity catenary sag (proportional to horizontal span & length)
    const horizFactor = 0.55 + 0.45 * (Math.abs(dx) / (dist || 1));
    const sag = Math.min(125, (dist * 0.088 + 16) * horizFactor);
    const midX = (a.pinX + b.pinX) * 0.5 + (i % 2 === 0 ? 12 : -12);
    const midY = (a.pinY + b.pinY) * 0.5 + sag;

    const d = `M ${a.pinX.toFixed(1)} ${a.pinY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${b.pinX.toFixed(1)} ${b.pinY.toFixed(1)}`;
    const dShadow = `M ${(a.pinX + 8).toFixed(1)} ${(a.pinY + 18).toFixed(1)} Q ${(midX + 10).toFixed(1)} ${(midY + 24).toFixed(1)} ${(b.pinX + 8).toFixed(1)} ${(b.pinY + 18).toFixed(1)}`;

    const isCurrentSegment = i === activeIndex - 1;
    const isPastSegment = i < activeIndex - 1;

    // 1. Lightweight cast shadow on cork (no expensive SVG Gaussian blur filter!)
    const shadowPath = document.createElementNS(NS, "path");
    shadowPath.setAttribute("d", dShadow);
    shadowPath.setAttribute("class", "red-string-shadow");
    shadowsG.appendChild(shadowPath);

    // 2. Main deep crimson twine
    const threadPath = document.createElementNS(NS, "path");
    threadPath.setAttribute("d", d);
    threadPath.dataset.seg = String(i);
    threadPath.setAttribute(
      "class",
      `red-string-main ${isCurrentSegment ? "is-current" : ""} ${isPastSegment ? "is-past" : ""}`
    );
    threadsG.appendChild(threadPath);

    // 3. Twisted yarn highlight fiber
    const hiPath = document.createElementNS(NS, "path");
    hiPath.setAttribute("d", d);
    hiPath.dataset.seg = String(i);
    hiPath.setAttribute(
      "class",
      `red-string-fiber ${isCurrentSegment ? "is-current" : ""}`
    );
    highlightsG.appendChild(hiPath);
  }

  // Yarn loop rings tied under each 3D glossy pushpin cap
  layout.forEach((pt, idx) => {
    const ring = document.createElementNS(NS, "circle");
    ring.setAttribute("cx", pt.pinX.toFixed(1));
    ring.setAttribute("cy", pt.pinY.toFixed(1));
    ring.setAttribute("r", "12.5");
    ring.setAttribute("class", `pin-yarn-loop ${idx === activeIndex ? "is-active" : ""}`);
    loopsG.appendChild(ring);

    // Pushpin cap shadow
    const capShadow = document.createElementNS(NS, "circle");
    capShadow.setAttribute("cx", (pt.pinX + 4.5).toFixed(1));
    capShadow.setAttribute("cy", (pt.pinY + 5.5).toFixed(1));
    capShadow.setAttribute("r", "11.5");
    capShadow.setAttribute("fill", "rgba(0,0,0,0.48)");
    loopsG.appendChild(capShadow);

    // Glossy 3D pushpin cap seated cleanly on top of the string knot
    const isBrass = zones[idx]?.pinColor === "brass";
    const cap = document.createElementNS(NS, "circle");
    cap.setAttribute("cx", pt.pinX.toFixed(1));
    cap.setAttribute("cy", pt.pinY.toFixed(1));
    cap.setAttribute("r", "11.5");
    cap.setAttribute("fill", isBrass ? "url(#svg-pin-brass)" : "url(#svg-pin-red)");
    cap.setAttribute("stroke", "rgba(255,255,255,0.22)");
    cap.setAttribute("stroke-width", "1");
    loopsG.appendChild(cap);

    // Specular pinpoint highlight
    const glint = document.createElementNS(NS, "circle");
    glint.setAttribute("cx", (pt.pinX - 3.6).toFixed(1));
    glint.setAttribute("cy", (pt.pinY - 3.6).toFixed(1));
    glint.setAttribute("r", "2.6");
    glint.setAttribute("fill", "rgba(255,255,255,0.52)");
    loopsG.appendChild(glint);
  });
}

/**
 * Updates active/past styling on existing SVG strings without rebuilding paths.
 */
export function updateActiveStringHighlight(activeIndex) {
  document.querySelectorAll("#strings-threads .red-string-main").forEach((path) => {
    const seg = Number(path.dataset.seg);
    path.classList.toggle("is-current", seg === activeIndex - 1);
    path.classList.toggle("is-past", seg < activeIndex - 1);
  });

  document.querySelectorAll("#strings-highlights .red-string-fiber").forEach((path) => {
    const seg = Number(path.dataset.seg);
    path.classList.toggle("is-current", seg === activeIndex - 1);
  });

  document.querySelectorAll("#strings-loops .pin-yarn-loop").forEach((ring, idx) => {
    ring.classList.toggle("is-active", idx === activeIndex);
  });
}

/**
 * Camera controller managing smooth animated pan/zoom and manual drag/wheel.
 */
export class BoardCamera {
  constructor(worldEl, viewportEl) {
    this.worldEl = worldEl;
    this.viewportEl = viewportEl;
    this.tx = 0;
    this.ty = 0;
    this.scale = 1;
    this.isOverview = false;

    this.worldEl.style.width = `${BOARD_W}px`;
    this.worldEl.style.height = `${BOARD_H}px`;
  }

  apply(animated = true, durationMs = 920) {
    this.worldEl.style.transition = animated
      ? `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
      : "none";
    this.worldEl.style.transform = `translate3d(${this.tx.toFixed(2)}px, ${this.ty.toFixed(2)}px, 0) scale(${this.scale.toFixed(5)})`;
  }

  /**
   * Computes available horizontal safe offset when the small left sidebar is open
   */
  getSidebarOffset() {
    const nav = document.getElementById("tree-nav");
    if (!nav || nav.classList.contains("is-collapsed")) return 0;
    const w = nav.getBoundingClientRect().width || 0;
    return window.innerWidth > 720 ? w * 0.5 : 0;
  }

  focusPoint(boardX, boardY, animated = true, durationMs = 920, cardHeight = CARD_H) {
    this.isOverview = false;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Scale comfortably so the focused card (even taller cards) fits cleanly with cork context
    const sidebarW = this.getSidebarOffset() * 2;
    const availW = Math.max(320, vw - sidebarW - 88);
    const availH = Math.max(320, vh - 115);

    const effectiveH = Math.max(CARD_H, cardHeight || CARD_H);
    const scaleW = availW / (CARD_W * 1.44);
    const scaleH = availH / (effectiveH * 1.24);
    this.scale = clamp(Math.min(scaleW, scaleH), 0.56, 1.15);

    const centerX = vw * 0.5 + this.getSidebarOffset();
    const centerY = vh * 0.5;

    this.tx = centerX - boardX * this.scale;
    this.ty = centerY - boardY * this.scale;
    this.apply(animated, durationMs);
  }

  fitWholeBoard(animated = true) {
    this.isOverview = true;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const sidebarOffset = this.getSidebarOffset();
    const padX = 48 + sidebarOffset * 2;
    const padY = 64;

    const availW = Math.max(240, vw - padX);
    const availH = Math.max(240, vh - padY);

    this.scale = Math.min(availW / BOARD_W, availH / BOARD_H);

    const centerX = vw * 0.5 + sidebarOffset;
    const centerY = vh * 0.5;

    this.tx = centerX - (BOARD_W * 0.5) * this.scale;
    this.ty = centerY - (BOARD_H * 0.5) * this.scale;
    this.apply(animated);
  }

  panBy(dx, dy) {
    this.tx += dx;
    this.ty += dy;
    this.apply(false);
  }

  zoomAt(clientX, clientY, factor) {
    const minScale = Math.min(
      (window.innerWidth - 40) / BOARD_W,
      (window.innerHeight - 40) / BOARD_H
    ) * 0.85;
    const nextScale = clamp(this.scale * factor, minScale, 1.55);
    const ratio = nextScale / this.scale;

    this.tx = clientX - (clientX - this.tx) * ratio;
    this.ty = clientY - (clientY - this.ty) * ratio;
    this.scale = nextScale;
    this.apply(false);
  }
}
