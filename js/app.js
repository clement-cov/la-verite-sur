/**
 * La vérité sur Enzo — Application Controller
 * -------------------------------------------
 * Coordinates:
 * - Landing screen -> Glass / Mirror shatter transition -> Detective Corkboard
 * - Left miniature tree navigation (Arborescence)
 * - Top-right Overview zoom-out button
 * - Click / Spacebar step-by-step progression & manual drag/zoom
 * - Optional inline Edit mode persisted in localStorage + story.js export
 */

import { STORY_CONFIG, CHAPTERS, STORY_ZONES } from "../data/story.js?v=14";
import { runGlassShatterTransition } from "./shatter.js?v=14";
import { SuspenseAudio } from "./audio.js?v=14";
import {
  BoardCamera,
  generateRandomLayout,
  renderZones,
  resolveRealOverlaps,
  syncPinCoordinates,
  renderRedStrings,
  updateActiveStringHighlight,
  revealCornerPhoto,
} from "./board.js?v=14";

const STORAGE_KEY = "enzo_story_zones_v4";

function loadZones() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(STORY_ZONES);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === STORY_ZONES.length) {
      return parsed;
    }
  } catch {
    // Fallback to default story data
  }
  return structuredClone(STORY_ZONES);
}

function saveZones(zones) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(zones));
  } catch {
    // Storage quota exceeded (e.g. huge base64 image) — keep in memory
  }
}

class EnzoApp {
  constructor() {
    this.zones = loadZones();
    this.layout = generateRandomLayout(this.zones.length);
    this.activeIndex = 0;
    this.visited = new Set([0]);
    this.hasEnteredBoard = false;
    this.boardReady = false;
    this.isTransitioning = false;
    this.isOverview = false;
    this.isEditMode = false;
    this.editingIndex = null;

    // DOM elements
    this.landingScreen = document.getElementById("landing-screen");
    this.discoverBtn = document.getElementById("discover-btn");
    this.boardExperience = document.getElementById("board-experience");
    this.boardViewport = document.getElementById("board-viewport");
    this.boardWorld = document.getElementById("board-world");
    this.zonesLayer = document.getElementById("zones-layer");
    this.corkSurface = document.getElementById("cork-surface");

    this.treeNav = document.getElementById("tree-nav");
    this.treeList = document.getElementById("tree-list");
    this.treeToggleBtn = document.getElementById("tree-toggle-btn");
    this.backToLandingBtn = document.getElementById("back-to-landing-btn");
    this.audioToggleBtn = document.getElementById("audio-toggle-btn");
    this.overviewBtn = document.getElementById("overview-btn");
    this.overviewBtnLabel = document.getElementById("overview-btn-label");
    this.stepCounter = document.getElementById("step-counter");
    this.stepHint = document.getElementById("step-hint");

    this.editModeBtn = document.getElementById("edit-mode-btn");
    this.reshuffleBtn = document.getElementById("reshuffle-btn");
    this.exportBtn = document.getElementById("export-btn");

    // Editor modal
    this.editorModal = document.getElementById("zone-editor-modal");
    this.editorForm = document.getElementById("zone-editor-form");
    this.editorCloseBtn = document.getElementById("editor-close-btn");
    this.editorCancelBtn = document.getElementById("editor-cancel-btn");
    this.editCode = document.getElementById("edit-code");
    this.editDate = document.getElementById("edit-date");
    this.editTitle = document.getElementById("edit-title");
    this.editText = document.getElementById("edit-text");
    this.editNote = document.getElementById("edit-note");
    this.editStyle = document.getElementById("edit-style");
    this.editPhotoUrl = document.getElementById("edit-photo-url");
    this.editPhotoFile = document.getElementById("edit-photo-file");
    this.editPhotoClear = document.getElementById("edit-photo-clear");
    this.editPhotoCaption = document.getElementById("edit-photo-caption");

    this.camera = new BoardCamera(this.boardWorld, this.boardViewport);
    this.audio = new SuspenseAudio();

    this.init();
  }

  init() {
    // Apply cork texture from config
    if (this.corkSurface && STORY_CONFIG.corkTexture) {
      this.corkSurface.style.backgroundImage = `url("${STORY_CONFIG.corkTexture}")`;
    }

    this.bindLandingEvents();
    this.bindBoardNavigation();
    this.bindTreeAndToolbar();
    this.bindEditorModal();
    this.bindAmbientAudio();

    // Defer building the 17-card corkboard until after the landing photo paints so initial load is instant
    const buildWhenReady = () => this.ensureBoardRendered();
    const landingImg = document.getElementById("landing-image");
    if (landingImg && !landingImg.complete) {
      landingImg.addEventListener("load", () => setTimeout(buildWhenReady, 120), { once: true });
      setTimeout(buildWhenReady, 1200);
    } else {
      setTimeout(buildWhenReady, 120);
    }

    window.addEventListener("resize", () => {
      if (!this.hasEnteredBoard) return;
      if (this.isOverview) {
        this.camera.fitWholeBoard(false);
      } else {
        const pt = this.layout[this.activeIndex];
        this.camera.focusPoint(pt.x, pt.y, false);
      }
    });
  }

  ensureBoardRendered() {
    if (this.boardReady) return;
    this.boardReady = true;

    this.renderBoard();
    this.renderTree();
    this.camera.focusPoint(this.layout[0].x, this.layout[0].y, false);
    this.updateStepHud();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        resolveRealOverlaps(this.zonesLayer, this.layout);
        syncPinCoordinates(this.zonesLayer, this.layout);
        renderRedStrings(this.layout, this.activeIndex, this.zones);
      });
    }
  }

  /* ----------------------------------------------------------------
     1. LANDING -> SHATTER TRANSITION
  ---------------------------------------------------------------- */
  bindAmbientAudio() {
    const syncIcon = ({ muted }) => {
      if (!this.audioToggleBtn) return;
      this.audioToggleBtn.classList.toggle("is-muted", muted);
      this.audioToggleBtn.setAttribute("aria-pressed", String(!muted));
    };
    this.audio.onStateChange = syncIcon;

    // Try starting immediately (succeeds if autoplay is permitted)
    this.audio.start();

    // Guaranteed start on the very first user gesture anywhere on the page
    const unlockAudio = (e) => {
      if (e.target?.closest?.("#audio-toggle-btn")) return;
      if (this.audio.isMuted) return;
      this.audio.start().then(() => {
        if (this.audio.isAudible()) {
          window.removeEventListener("pointerdown", unlockAudio, true);
          window.removeEventListener("keydown", unlockAudio, true);
        }
      });
    };
    window.addEventListener("pointerdown", unlockAudio, true);
    window.addEventListener("keydown", unlockAudio, true);

    this.audioToggleBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.audio.toggleMute();
    });
  }

  bindLandingEvents() {
    this.discoverBtn.addEventListener("click", (e) => {
      this.enterBoard(e.clientX, e.clientY);
    });

    window.addEventListener("keydown", (e) => {
      if (!this.hasEnteredBoard && !this.isTransitioning) {
        if (e.code === "Space" || e.code === "Enter") {
          e.preventDefault();
          const rect = this.discoverBtn.getBoundingClientRect();
          this.enterBoard(
            rect.left + rect.width * 0.5,
            rect.top + rect.height * 0.5
          );
        }
      }
    });
  }

  enterBoard(impactX, impactY) {
    if (this.isTransitioning || this.hasEnteredBoard) return;
    this.isTransitioning = true;
    this.ensureBoardRendered();
    this.audio.start();

    // Ensure zone 1 is centered right behind the mirror before breaking it
    this.activeIndex = 0;
    this.visited.add(0);
    this.zonesLayer.querySelectorAll(".story-zone").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.index) === 0);
    });
    updateActiveStringHighlight(0);
    this.updateTreeActiveState();
    this.updateStepHud();
    this.camera.focusPoint(this.layout[0].x, this.layout[0].y, false);

    runGlassShatterTransition({
      impactX,
      impactY,
      onRevealBoard: () => {
        document.body.classList.remove("state-landing");
        document.body.classList.add("state-board");
        this.landingScreen.setAttribute("aria-hidden", "true");
        this.boardExperience.setAttribute("aria-hidden", "false");
        // Subtle cinematic zoom-in settle onto Zone 1 as shards tumble away
        const pt = this.layout[0];
        this.camera.scale *= 0.92;
        this.camera.tx =
          window.innerWidth * 0.5 + this.camera.getSidebarOffset() - pt.x * this.camera.scale;
        this.camera.ty = window.innerHeight * 0.5 - pt.y * this.camera.scale;
        this.camera.apply(false);

        requestAnimationFrame(() => {
          this.camera.focusPoint(pt.x, pt.y, true, 2800);
        });
      },
      onComplete: () => {
        this.isTransitioning = false;
        this.hasEnteredBoard = true;
        this.landingScreen.classList.add("is-gone");
        this.boardViewport.focus({ preventScroll: true });
      },
    });
  }

  returnToLanding() {
    if (this.isTransitioning || !this.hasEnteredBoard) return;

    this.closeEditor();
    if (this.isEditMode) {
      this.isEditMode = false;
      document.body.classList.remove("is-edit-mode");
      this.editModeBtn.classList.remove("is-active");
      this.exportBtn.classList.add("hidden");
    }
    if (this.isOverview) {
      this.isOverview = false;
      this.syncOverviewUI();
    }

    // Reset any revealed corner photos so the surprise replays fresh next time
    this.zonesLayer.querySelectorAll(".card-corner-photo.is-revealed").forEach((el) => {
      el.classList.remove("is-revealed");
      el.classList.add("is-hidden-reveal");
      el.setAttribute("title", "Cliquer pour révéler");
      const cap = el.querySelector("figcaption");
      if (cap) cap.textContent = "???";
    });

    this.hasEnteredBoard = false;

    // Fade the landing page smoothly back into view so the shatter can be replayed
    this.landingScreen.classList.remove("is-gone");
    this.landingScreen.classList.add("is-returning");
    this.landingScreen.setAttribute("aria-hidden", "false");
    this.boardExperience.setAttribute("aria-hidden", "true");

    // Force reflow so opacity transitions smoothly from 0 -> 1
    void this.landingScreen.offsetWidth;

    document.body.classList.remove("state-board");
    document.body.classList.add("state-landing");

    setTimeout(() => {
      this.landingScreen.classList.remove("is-returning");
    }, 420);
  }

  /* ----------------------------------------------------------------
     2. RENDER BOARD & RED STRINGS
  ---------------------------------------------------------------- */
  renderBoard() {
    renderZones({
      container: this.zonesLayer,
      zones: this.zones,
      layout: this.layout,
      activeIndex: this.activeIndex,
      visitedSet: this.visited,
      onZoneClick: (index, e) => {
        if (this.didDrag) return;
        if (this.isEditMode) {
          e.stopPropagation();
          this.openEditor(index);
          return;
        }
        if (this.isOverview) {
          e.stopPropagation();
          this.goToZone(index);
        }
      },
      onZoneEdit: (index) => {
        this.openEditor(index);
      },
      onCornerReveal: () => {
        this.updateStepHud();
      },
    });

    renderRedStrings(this.layout, this.activeIndex, this.zones);
  }

  /* ----------------------------------------------------------------
     3. SMALL LEFT TREE NAVIGATION (ARBORESCENCE)
  ---------------------------------------------------------------- */
  renderTree() {
    this.treeList.innerHTML = "";

    CHAPTERS.forEach((chapter) => {
      const group = document.createElement("div");
      group.className = "tree-chapter";

      const header = document.createElement("button");
      header.type = "button";
      header.className = "tree-chapter-title";
      header.innerHTML = `
        <span class="chapter-caret">▾</span>
        <span>${chapter.label}</span>
      `;
      header.addEventListener("click", () => {
        group.classList.toggle("is-collapsed");
      });

      const list = document.createElement("ul");
      list.className = "tree-items";

      this.zones.forEach((zone, idx) => {
        if (zone.chapterId !== chapter.id) return;

        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tree-item-btn";
        btn.dataset.index = String(idx);
        if (idx === this.activeIndex) btn.classList.add("is-active");
        if (this.visited.has(idx)) btn.classList.add("is-visited");

        const num = String(zone.id).padStart(2, "0");
        const dotSpan = document.createElement("span");
        dotSpan.className = "tree-pin-dot";
        const numSpan = document.createElement("span");
        numSpan.className = "tree-item-num";
        numSpan.textContent = num;
        const labelSpan = document.createElement("span");
        labelSpan.className = "tree-item-label";
        labelSpan.textContent = zone.title;
        btn.append(dotSpan, numSpan, labelSpan);

        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          this.goToZone(idx);
        });

        li.appendChild(btn);
        list.appendChild(li);
      });

      group.appendChild(header);
      group.appendChild(list);
      this.treeList.appendChild(group);
    });
  }

  updateTreeActiveState() {
    this.treeList.querySelectorAll(".tree-item-btn").forEach((btn) => {
      const idx = Number(btn.dataset.index);
      const active = idx === this.activeIndex;
      btn.classList.toggle("is-active", active);
      btn.classList.toggle("is-visited", this.visited.has(idx));
      if (active) {
        btn.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });
  }

  /* ----------------------------------------------------------------
     4. NAVIGATION (CLICK, SPACEBAR, ARROWS, DRAG, WHEEL, OVERVIEW)
  ---------------------------------------------------------------- */
  goToZone(index) {
    const clamped = Math.max(0, Math.min(this.zones.length - 1, index));
    this.activeIndex = clamped;
    this.visited.add(clamped);

    if (this.isOverview) {
      this.isOverview = false;
      this.syncOverviewUI();
    }

    const pt = this.layout[clamped];
    const cardEl = this.zonesLayer.querySelector(`.story-zone[data-index="${clamped}"]`);
    const cardH = cardEl?.offsetHeight || 510;
    this.camera.focusPoint(pt.x, pt.y, true, 920, cardH);

    this.zonesLayer.querySelectorAll(".story-zone").forEach((el) => {
      const idx = Number(el.dataset.index);
      el.classList.toggle("is-active", idx === clamped);
      el.classList.toggle("is-visited", this.visited.has(idx));
    });

    updateActiveStringHighlight(clamped);
    this.updateTreeActiveState();
    this.updateStepHud();
  }

  nextStep() {
    if (this.isOverview) {
      // From overview, Space/click resumes or restarts at zone 1 if we finished
      const target = this.activeIndex >= this.zones.length - 1 ? 0 : this.activeIndex;
      this.goToZone(target);
      return;
    }

    // If the active card has a hidden corner photo (e.g. Xav DDL), reveal it on the first click/Space!
    const activeCard = this.zonesLayer.querySelector(
      `.story-zone[data-index="${this.activeIndex}"]`
    );
    const hiddenCorner = activeCard?.querySelector(".card-corner-photo.is-hidden-reveal");
    if (hiddenCorner && revealCornerPhoto(hiddenCorner)) {
      this.updateStepHud();
      return;
    }

    if (this.activeIndex < this.zones.length - 1) {
      this.goToZone(this.activeIndex + 1);
    } else {
      // After the last step, reveal the entire connected detective board!
      this.setOverview(true);
    }
  }

  prevStep() {
    if (this.isOverview) {
      this.goToZone(this.activeIndex);
      return;
    }
    if (this.activeIndex > 0) {
      this.goToZone(this.activeIndex - 1);
    }
  }

  setOverview(enabled) {
    this.isOverview = Boolean(enabled);
    this.syncOverviewUI();

    if (this.isOverview) {
      this.camera.fitWholeBoard(true);
    } else {
      const pt = this.layout[this.activeIndex];
      this.camera.focusPoint(pt.x, pt.y, true);
    }
    this.updateStepHud();
  }

  syncOverviewUI() {
    document.body.classList.toggle("is-overview", this.isOverview);
    this.overviewBtn.setAttribute("aria-pressed", String(this.isOverview));
    this.overviewBtnLabel.textContent = this.isOverview
      ? "Revenir à l'étape"
      : "Tableau entier";
  }

  updateStepHud() {
    const num = String(this.activeIndex + 1).padStart(2, "0");
    const total = String(this.zones.length).padStart(2, "0");
    this.stepCounter.textContent = `${num} / ${total}`;

    const activeCard = this.zonesLayer?.querySelector(
      `.story-zone[data-index="${this.activeIndex}"]`
    );
    const hasHiddenCorner = Boolean(
      activeCard?.querySelector(".card-corner-photo.is-hidden-reveal")
    );

    if (this.isEditMode) {
      this.stepHint.textContent = "Mode édition — cliquez sur une zone pour la modifier";
    } else if (this.isOverview) {
      this.stepHint.textContent = "Vue complète — cliquez sur une zone pour zoomer";
    } else if (hasHiddenCorner) {
      this.stepHint.textContent = "Clic ou Espace pour révéler la photo cachée";
    } else if (this.activeIndex === this.zones.length - 1) {
      this.stepHint.textContent = "Dernière étape — Clic ou Espace pour voir tout le tableau";
    } else {
      this.stepHint.textContent = "Clic ou Espace pour l'étape suivante";
    }
  }

  bindBoardNavigation() {
    let isPointerDown = false;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    this.didDrag = false;

    this.boardViewport.addEventListener("pointerdown", (e) => {
      if (!this.hasEnteredBoard) return;
      if (e.button !== 0) return;
      // Ignore clicks on edit triggers
      if (e.target.closest(".zone-edit-trigger")) return;

      isPointerDown = true;
      this.didDrag = false;
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
    });

    window.addEventListener("pointermove", (e) => {
      if (!isPointerDown) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      const totalDist = Math.hypot(e.clientX - startX, e.clientY - startY);

      if (totalDist > 7) {
        this.didDrag = true;
        this.boardViewport.classList.add("is-dragging");
        this.camera.panBy(dx, dy);
      }

      lastX = e.clientX;
      lastY = e.clientY;
    });

    window.addEventListener("pointerup", () => {
      if (!isPointerDown) return;
      isPointerDown = false;
      this.boardViewport.classList.remove("is-dragging");
      // Reset didDrag right after click event propagates
      setTimeout(() => {
        this.didDrag = false;
      }, 0);
    });

    // Click anywhere on board viewport advances to the next step!
    this.boardViewport.addEventListener("click", (e) => {
      if (!this.hasEnteredBoard || this.isTransitioning) return;
      if (this.didDrag) return;
      if (this.isEditMode) return;
      if (e.target.closest(".zone-edit-trigger")) return;

      // In overview mode, clicking empty corkboard returns to focused step
      if (this.isOverview) {
        if (!e.target.closest(".story-zone")) {
          this.setOverview(false);
        }
        return;
      }

      this.nextStep();
    });

    // Smooth mouse-wheel zoom on board for tactile exploration
    this.boardViewport.addEventListener(
      "wheel",
      (e) => {
        if (!this.hasEnteredBoard) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.09 : 0.915;
        this.camera.zoomAt(e.clientX, e.clientY, factor);
      },
      { passive: false }
    );

    // Keyboard navigation: Space -> next step, Arrows, Escape -> Overview
    window.addEventListener("keydown", (e) => {
      if (!this.hasEnteredBoard || this.isTransitioning) return;

      // Don't hijack typing inside editor modal
      if (!this.editorModal.classList.contains("hidden")) {
        if (e.code === "Escape") this.closeEditor();
        return;
      }
      if (
        e.target &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        this.nextStep();
      } else if (e.code === "ArrowRight" || e.code === "ArrowDown") {
        e.preventDefault();
        this.nextStep();
      } else if (e.code === "ArrowLeft" || e.code === "ArrowUp") {
        e.preventDefault();
        this.prevStep();
      } else if (e.code === "Escape") {
        e.preventDefault();
        this.setOverview(!this.isOverview);
      }
    });
  }

  bindTreeAndToolbar() {
    this.backToLandingBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.returnToLanding();
    });

    this.overviewBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setOverview(!this.isOverview);
    });

    this.treeToggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const collapsed = this.treeNav.classList.toggle("is-collapsed");
      this.treeToggleBtn.setAttribute("aria-expanded", String(!collapsed));
      // Gently re-center camera after sidebar toggles
      setTimeout(() => {
        if (this.isOverview) {
          this.camera.fitWholeBoard(true);
        } else {
          const pt = this.layout[this.activeIndex];
          this.camera.focusPoint(pt.x, pt.y, true);
        }
      }, 220);
    });

    // Randomize layout button
    this.reshuffleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.layout = generateRandomLayout(this.zones.length);
      this.renderBoard();
      if (this.isOverview) {
        this.camera.fitWholeBoard(true);
      } else {
        const pt = this.layout[this.activeIndex];
        this.camera.focusPoint(pt.x, pt.y, true);
      }
    });

    // Toggle Edit mode
    this.editModeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.isEditMode = !this.isEditMode;
      document.body.classList.toggle("is-edit-mode", this.isEditMode);
      this.editModeBtn.classList.toggle("is-active", this.isEditMode);
      this.exportBtn.classList.toggle("hidden", !this.isEditMode);
      this.updateStepHud();
    });

    // Export updated data/story.js
    this.exportBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.exportStoryFile();
    });
  }

  /* ----------------------------------------------------------------
     5. ZONE EDITOR MODAL (ADD PHOTOS / EDIT TEXTS LIVE)
  ---------------------------------------------------------------- */
  bindEditorModal() {
    this.editorCloseBtn.addEventListener("click", () => this.closeEditor());
    this.editorCancelBtn.addEventListener("click", () => this.closeEditor());
    this.editorModal.addEventListener("click", (e) => {
      if (e.target === this.editorModal) this.closeEditor();
    });

    this.editPhotoFile.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        this.editPhotoUrl.value = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });

    this.editPhotoClear.addEventListener("click", () => {
      this.editPhotoUrl.value = "";
      this.editPhotoFile.value = "";
    });

    this.editorForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (this.editingIndex === null) return;

      const z = this.zones[this.editingIndex];
      z.code = this.editCode.value.trim();
      z.date = this.editDate.value.trim();
      z.title = this.editTitle.value.trim() || z.title;
      z.text = this.editText.value.trim();
      z.note = this.editNote.value.trim();
      z.style = this.editStyle.value;
      z.photo = this.editPhotoUrl.value.trim();
      z.photoCaption = this.editPhotoCaption.value.trim();

      saveZones(this.zones);
      this.renderBoard();
      this.renderTree();
      this.closeEditor();
    });
  }

  openEditor(index) {
    this.editingIndex = index;
    const z = this.zones[index];
    document.getElementById("editor-modal-title").textContent = `Modifier la zone ${String(
      z.id
    ).padStart(2, "0")}`;
    this.editCode.value = z.code || "";
    this.editDate.value = z.date || "";
    this.editTitle.value = z.title || "";
    this.editText.value = z.text || "";
    this.editNote.value = z.note || "";
    this.editStyle.value = z.style || "dossier";
    this.editPhotoUrl.value = z.photo || "";
    this.editPhotoCaption.value = z.photoCaption || "";
    this.editPhotoFile.value = "";
    this.editorModal.classList.remove("hidden");
  }

  closeEditor() {
    this.editingIndex = null;
    this.editorModal.classList.add("hidden");
  }

  exportStoryFile() {
    const content = `// Exporté depuis l'éditeur — remplacez data/story.js par ce fichier\n\nexport const STORY_CONFIG = ${JSON.stringify(
      STORY_CONFIG,
      null,
      2
    )};\n\nexport const CHAPTERS = ${JSON.stringify(
      CHAPTERS,
      null,
      2
    )};\n\nexport const STORY_ZONES = ${JSON.stringify(this.zones, null, 2)};\n`;

    const blob = new Blob([content], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "story.js";
    a.click();
    URL.revokeObjectURL(url);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  new EnzoApp();
});
