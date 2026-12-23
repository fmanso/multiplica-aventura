import type { AudioController } from '../audio/audio';
import type { VoiceRequest } from '../audio/voice';
import {
  ACTIVE_TABLE,
  BUILD_COUNT,
  RECALL_COUNT,
  SessionEngine,
  makeOptions,
} from '../game/session';
import { MASTERED_BOX, countMastered, countReady, factsForTable } from '../game/facts';
import { deriveCollection, deriveSlotForTable, type CollectionSlot } from '../game/collection';
import { hexColor, tableInfo, type TableInfo } from '../game/tables';
import {
  boxOf,
  getDefaultStorage,
  isHatched,
  loadProgress,
  resetProgress,
  saveProgress,
  setSetting,
  type ProgressState,
  type StorageLike,
} from '../game/progress';
import { HATCH_TIMING, type Stage, type StageMood } from '../scene/stage';
import { createShowcase, getDragonPortrait, type Showcase } from '../scene/showcase';
import { es } from '../i18n/es';
import { byId, clear, el, prefersReducedMotion, type Child } from './dom';
import { createIcon } from './icons';

export type ScreenName = 'home' | 'ver' | 'construir' | 'dominar' | 'hatch' | 'resumen' | 'guarderia';

export interface AppOptions {
  stage: Stage | null;
  audio: AudioController;
  /** undefined = localStorage del navegador; null = sin persistencia. */
  storage?: StorageLike | null;
  rng?: () => number;
}

type HintTarget = 'voice' | 'sound';

const MAX_EGGS_PER_CRATE = 10;
const VER_REVEAL_STEP_MS = 190;
const VER_GROUPS_LEAD_MS = 520;

function makeEgg(extraClass = '', tone = 0): HTMLSpanElement {
  return el('span', {
    class: `egg ${extraClass}`.trim(),
    'data-tone': String(((tone % 4) + 4) % 4),
    'aria-hidden': 'true',
  });
}

/** Aplica los colores del huevo de una tabla a un elemento con `.egg-variant`. */
function applyEggVars(node: HTMLElement, info: TableInfo): void {
  const p = info.palette;
  node.style.setProperty('--egg-shell', hexColor(p.eggShell));
  node.style.setProperty('--egg-speck', hexColor(p.eggSpeckle));
  node.style.setProperty('--egg-speck2', hexColor(p.eggSpeckle2));
}

interface PictureGroups {
  wrap: HTMLElement;
  cols: HTMLElement[][];
  eggs: HTMLElement[];
}

/** Dibuja 3 cajas (grupos) con b huevos cada una, con el mismo lenguaje visual que Ver. */
function makePictureGroups(b: number, hiddenOff: boolean, pictureEggs: boolean): PictureGroups {
  const wrap = el('div', { class: 'ver-groups', role: 'img', 'aria-label': es.ver.cratesAria(b) });
  const cols: HTMLElement[][] = [];
  const eggs: HTMLElement[] = [];
  for (let g = 0; g < 3; g += 1) {
    const box = el('div', { class: 'crate-eggs' });
    const colEggs: HTMLElement[] = [];
    for (let i = 0; i < b; i += 1) {
      const classes = `${hiddenOff ? 'is-off' : ''} ${pictureEggs ? 'picture-egg' : ''}`.trim();
      const egg = makeEgg(classes, i + g);
      box.append(egg);
      colEggs.push(egg);
      eggs.push(egg);
    }
    const crate = el('div', { class: 'crate ver-crate' }, [box]);
    const col = el(
      'div',
      { class: 'group-col' },
      [crate, el('span', { class: 'group-name', 'aria-hidden': 'true', text: es.ver.groupAria(g + 1) })],
    );
    wrap.append(col);
    cols.push(colEggs);
  }
  return { wrap, cols, eggs };
}

interface DragState {
  from: 'tray' | number;
  startX: number;
  startY: number;
  active: boolean;
  ghost: HTMLElement | null;
  pointerId: number;
}

export class App {
  private readonly stage: Stage | null;
  private readonly audio: AudioController;
  private readonly storage: StorageLike | null;
  private readonly rng: () => number;
  private progress: ProgressState;
  private engine: SessionEngine | null = null;
  private screen: ScreenName = 'home';
  private timers = new Set<number>();
  private timerToken = 0;
  private justDragged = false;
  private modalOpen = false;
  private modalKind: 'settings' | 'slot' | null = null;
  private resetConfirmOpen = false;
  private settingsReturnFocus: HTMLElement | null = null;
  private slotReturnFocus: HTMLElement | null = null;
  private slotShowcase: Showcase | null = null;

  private readonly ui = byId('ui');
  private readonly screenEl = byId('screen');
  private readonly homeBtn = byId<HTMLButtonElement>('home-btn');
  private readonly stepChip = byId('step-chip');
  private readonly muteBtn = byId<HTMLButtonElement>('mute-btn');
  private readonly settingsBtn = byId<HTMLButtonElement>('settings-btn');
  private readonly modalRoot = byId('modal-root');
  private readonly liveRegion = byId('live-region');

  constructor(options: AppOptions) {
    this.stage = options.stage;
    this.audio = options.audio;
    this.storage = options.storage === undefined ? getDefaultStorage() : options.storage;
    this.rng = options.rng ?? Math.random;
    this.progress = loadProgress(this.storage);
    this.audio.setPrefs(this.progress.settings);
    this.mountChrome();
    this.showHome();
  }

  // ------------------------------------------------------------ utilidades

  private save(): void {
    saveProgress(this.progress, this.storage);
  }

  private applySettings(): void {
    this.audio.setPrefs(this.progress.settings);
  }

  private clearTimers(): void {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
  }

  /** Cancela temporizadores pendientes e invalida callbacks antiguos. */
  private resetTimers(): void {
    this.clearTimers();
    this.timerToken += 1;
  }

  private schedule(ms: number, fn: () => void): void {
    const token = this.timerToken;
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (token === this.timerToken) fn();
    }, ms);
    this.timers.add(id);
  }

  private announce(text: string): void {
    this.liveRegion.textContent = '';
    window.setTimeout(() => {
      this.liveRegion.textContent = text;
    }, 30);
  }

  private setStageMood(mood: StageMood): void {
    try {
      this.stage?.setMood(mood);
    } catch {
      // el juego funciona igual sin 3D
    }
  }

  private syncNest(): void {
    try {
      this.stage?.setTable(ACTIVE_TABLE);
      this.stage?.setHatched(isHatched(this.progress, ACTIVE_TABLE));
    } catch {
      // sin 3D
    }
  }

  private render(...children: Child[]): void {
    clear(this.screenEl);
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      this.screenEl.append(child);
    }
  }

  private makeButton(
    className: string,
    text: string,
    onClick: () => void,
    options: { ariaLabel?: string; id?: string; tapSound?: boolean } = {},
  ): HTMLButtonElement {
    const btn = el('button', {
      class: `btn ${className}`,
      type: 'button',
      text,
      id: options.id,
      'aria-label': options.ariaLabel,
    });
    btn.addEventListener('click', () => {
      this.audio.unlock();
      if (options.tapSound !== false) this.audio.sfx('tap');
      onClick();
    });
    return btn;
  }

  // ------------------------------------------------------------- topbar

  private mountChrome(): void {
    this.homeBtn.append(createIcon('back', 24));
    this.homeBtn.setAttribute('aria-label', es.common.homeAriaLabel);
    this.homeBtn.title = es.common.homeAriaLabel;
    this.homeBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.showHome();
    });

    this.settingsBtn.append(createIcon('gear', 24));
    this.settingsBtn.setAttribute('aria-label', es.common.settingsAriaLabel);
    this.settingsBtn.title = es.common.settings;
    this.settingsBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.openSettings();
    });

    this.muteBtn.addEventListener('click', () => this.toggleMute());

    const unlock = (): void => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.modalOpen) {
        event.preventDefault();
        if (this.modalKind === 'slot') this.closeSlotModal();
        else this.closeSettings();
      }
    });
  }

  // ------------------------------------------------------- efectos DOM

  /** Pequeña ráfaga de chispas DOM (aciertos y celebración); respeta movimiento reducido. */
  private spawnDomBurst(x: number, y: number, count = 12, big = false): void {
    if (prefersReducedMotion()) return;
    const colors = ['#ffd45c', '#ff8f75', '#6fcabb', '#b79bea', '#fff3de'];
    const layer = el('div', { class: 'fx-burst', 'aria-hidden': 'true' });
    const spread = big ? 190 : 96;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.3;
      const distance = spread * (0.45 + ((i * 37) % 55) / 100);
      const dot = el('span', { class: `fx-dot${i % 3 === 0 ? ' is-round' : ''}` });
      dot.style.left = `${x}px`;
      dot.style.top = `${y}px`;
      dot.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
      dot.style.setProperty('--dy', `${Math.sin(angle) * distance - (big ? 20 : 8)}px`);
      dot.style.setProperty('--rot', `${(i * 53) % 360}deg`);
      dot.style.setProperty('--fx-color', colors[i % colors.length]);
      dot.style.animationDelay = `${(i % 4) * 18}ms`;
      layer.append(dot);
    }
    document.body.append(layer);
    window.setTimeout(() => layer.remove(), 900);
  }

  /** Reinicia una animación CSS de oscilación suave en un elemento. */
  private wobble(node: HTMLElement): void {
    if (prefersReducedMotion()) return;
    node.classList.remove('is-wobble');
    void node.offsetWidth;
    node.classList.add('is-wobble');
  }

  private chipText(): string {
    switch (this.screen) {
      case 'ver':
        return es.steps.ver;
      case 'construir':
        return es.steps.construir;
      case 'dominar':
        return es.steps.dominar;
      case 'guarderia':
        return es.nursery.title;
      case 'hatch':
        return es.hatch.title;
      case 'resumen':
        return es.resumen.title;
      default:
        return '';
    }
  }

  private updateTopbar(): void {
    this.screenEl.className = `screen screen-${this.screen}`;
    this.homeBtn.hidden = this.screen === 'home';
    const chip = this.chipText();
    this.stepChip.hidden = chip === '';
    this.stepChip.textContent = chip;
    this.updateMuteButton();
  }

  private updateMuteButton(): void {
    const audioOn = this.progress.settings.sound || this.progress.settings.voice;
    clear(this.muteBtn);
    this.muteBtn.append(createIcon(audioOn ? 'speaker' : 'speakerOff', 24));
    this.muteBtn.setAttribute('aria-label', audioOn ? es.common.muteAriaLabel : es.common.unmuteAriaLabel);
    this.muteBtn.setAttribute('aria-pressed', String(!audioOn));
    this.muteBtn.title = audioOn ? es.common.mute : es.common.unmute;
  }

  private toggleMute(): void {
    this.audio.unlock();
    const turnOn = !(this.progress.settings.sound || this.progress.settings.voice);
    setSetting(this.progress, 'sound', turnOn);
    setSetting(this.progress, 'voice', turnOn);
    this.save();
    this.applySettings();
    this.updateMuteButton();
    if (turnOn) {
      this.audio.sfx('chime');
      this.announce(es.common.unmute);
    } else {
      this.audio.stopSpeaking();
      this.announce(es.common.mute);
    }
  }

  // --------------------------------------------------------------- inicio

  showHome(): void {
    this.resetTimers();
    this.audio.stopSpeaking();
    this.engine = null;
    this.screen = 'home';
    this.setStageMood('home');
    try {
      this.stage?.setGroups(null);
    } catch {
      // sin 3D
    }
    this.syncNest();
    this.updateTopbar();

    const hatched = isHatched(this.progress, ACTIVE_TABLE);
    const ready = countReady((fact) => boxOf(this.progress, fact), ACTIVE_TABLE);

    const hero = el('header', { class: 'hero' }, [
      el('h1', { id: 'game-title', text: es.home.title }),
      el('p', { class: 'tagline', text: es.home.tagline }),
    ]);
    if (!this.stage) {
      hero.append(el('p', { class: 'fallback-note', text: es.webglFallback }));
    }

    const playBtn = el('button', {
      class: 'btn btn-play',
      id: 'play-btn',
      type: 'button',
      text: es.home.play,
      'aria-label': es.home.playAriaLabel,
    });
    playBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.startSession();
    });

    const badgeText = hatched ? es.home.hatchedBadge : es.home.readyBadge(ready);
    const badge = el('p', { class: `home-status${hatched ? ' is-hatched' : ''}` }, [
      el('span', { class: 'status-dot', 'aria-hidden': 'true' }),
      el('span', { text: badgeText }),
    ]);

    const dragons = deriveCollection(this.progress).hatchedCount;
    const nurseryBtn = el(
      'button',
      {
        class: 'btn btn-secondary btn-nursery',
        id: 'nursery-btn',
        type: 'button',
        'aria-label': es.home.nurseryAriaLabel(dragons),
      },
      [
        el('span', { class: 'nursery-btn-icon', 'aria-hidden': 'true' }, [createIcon('egg', 22)]),
        el('span', { class: 'nursery-btn-copy' }, [
          el('strong', { class: 'nursery-btn-label', text: es.home.nursery }),
          el('span', { class: 'nursery-btn-count', text: es.home.nurseryCount(dragons) }),
        ]),
        el('span', { class: 'nursery-btn-dots', 'aria-hidden': 'true' }, [
          ...Array.from({ length: 10 }, (_, index) =>
            el('i', { class: index < dragons ? 'is-on' : '' }),
          ),
        ]),
      ],
    );
    nurseryBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.showNursery();
    });

    const panel = el('div', { class: 'home-panel' }, [
      hero,
      el('div', { class: 'home-actions' }, [playBtn, badge, nurseryBtn]),
    ]);

    this.render(panel);
  }

  // -------------------------------------------------------------- sesión

  startSession(): void {
    this.engine = new SessionEngine(this.progress, this.rng);
    this.showVerFact();
  }

  // ------------------------------------------------------------------ Ver

  private showVerFact(): void {
    const engine = this.engine;
    if (!engine) return;
    const fact = engine.currentVerFact;
    if (!fact) {
      this.showBuildFact();
      return;
    }
    this.resetTimers();
    this.audio.stopSpeaking();
    this.screen = 'ver';
    this.updateTopbar();
    this.setStageMood('play');
    this.syncNest();
    try {
      this.stage?.setGroups({ counts: [0, 0, 0] });
    } catch {
      // sin 3D
    }

    const b = fact.b;
    const total = fact.product;

    const equation = el('div', { class: 'fact-big', 'aria-hidden': 'true', text: `3 × ${b}` });
    const picture = el('div', { class: 'ver-picture' });
    const caption = el('p', { class: 'caption', 'aria-live': 'polite' });
    const nextBtn = this.makeButton('btn-primary', es.common.next, () => {
      if (phase === 'groups') switchToArray();
      else advanceFromArray();
    }, { ariaLabel: es.ver.nextAriaLabel });
    const skipBtn = this.makeButton('btn-ghost', es.common.skip, () => {
      engine.skipVer();
      this.showBuildFact();
    }, { ariaLabel: es.common.skipAriaLabel });

    const card = el('section', { class: 'card screen-ver', 'aria-labelledby': 'ver-title' }, [
      el('div', { class: 'card-head' }, [
        el('span', { class: 'step-pill', text: es.steps.verStep }),
        el('span', { class: 'progress-pill', text: es.ver.eggProgress(engine.verIndex + 1, engine.verFacts.length) }),
      ]),
      el('h2', { class: 'card-title', id: 'ver-title', text: es.ver.title }),
      equation,
      picture,
      caption,
      el('div', { class: 'card-actions' }, [skipBtn, nextBtn]),
    ]);
    this.render(card);

    let phase: 'groups' | 'array' = 'groups';

    let advanced = false;
    const advanceFromArray = (): void => {
      if (advanced) return;
      advanced = true;
      const hasMore = engine.advanceVer();
      if (hasMore) this.showVerFact();
      else this.showBuildFact();
    };

    const switchToArray = (): void => {
      if (phase === 'array') return;
      phase = 'array';
      this.clearTimers();
      this.audio.stopSpeaking();
      try {
        this.stage?.setGroups({ counts: [b, b, b] });
      } catch {
        // sin 3D
      }
      const grid = el('div', {
        class: 'array-grid',
        role: 'img',
        'aria-label': es.ver.arrayAria(b),
        style: `grid-template-columns: repeat(${b}, auto);`,
      });
      const gridEggs: HTMLElement[] = [];
      for (let row = 0; row < 3; row += 1) {
        const rowEl = el('div', { class: 'array-row' });
        for (let col = 0; col < b; col += 1) {
          const egg = makeEgg('array-egg is-off', col + row);
          rowEl.append(egg);
          gridEggs.push(egg);
        }
        grid.append(rowEl);
      }
      clear(picture);
      picture.append(grid);
      equation.textContent = es.ver.arrayEquation(b);
      equation.setAttribute('aria-hidden', 'true');
      caption.textContent = es.ver.arrayLine(b);
      this.audio.speakLine('array', { a: ACTIVE_TABLE, b });
      gridEggs.forEach((egg, index) => {
        const row = Math.floor(index / b);
        this.schedule(110 + row * 180, () => egg.classList.remove('is-off'));
      });
      this.schedule(3000, advanceFromArray);
    };

    // Fase 1: los 3 grupos se van llenando huevo a huevo.
    const groups = makePictureGroups(b, true, false);
    picture.append(groups.wrap);
    caption.textContent = es.ver.groupsLine(b);
    this.audio.speakLine('groups', { a: ACTIVE_TABLE, b });

    const counts: [number, number, number] = [0, 0, 0];
    let order = 0;
    for (let g = 0; g < 3; g += 1) {
      for (let i = 0; i < b; i += 1) {
        const egg = groups.cols[g][i];
        const delay = VER_GROUPS_LEAD_MS + order * VER_REVEAL_STEP_MS;
        order += 1;
        this.schedule(delay, () => {
          egg.classList.remove('is-off');
          counts[g] += 1;
          this.audio.sfx('plop');
          try {
            this.stage?.setGroups({ counts: [counts[0], counts[1], counts[2]] });
          } catch {
            // sin 3D
          }
        });
      }
    }
    const groupsDoneAt = VER_GROUPS_LEAD_MS + 3 * b * VER_REVEAL_STEP_MS + 420;
    this.schedule(groupsDoneAt, () => {
      clear(caption);
      caption.append(
        es.ver.groupsLine(b),
        ' ',
        el('span', { class: 'exclaim', text: es.ver.groupsExclaim(total) }),
      );
      // “Tres grupos de…” y “¡Doce!” se encolan sin pisarse; pasamos al array
      // cuando termina la voz, con una red de seguridad por si está apagada.
      const voiceOn = this.progress.settings.voice;
      const requestSwitch = (): void => {
        if (phase !== 'groups') return;
        this.schedule(voiceOn ? 350 : 950, switchToArray);
      };
      this.audio.speakLine(
        'exclaim',
        { a: ACTIVE_TABLE, b },
        { interrupt: false, onDone: requestSwitch },
      );
      this.schedule(voiceOn ? 5000 : 1500, requestSwitch);
    });
  }

  // ------------------------------------------------------------ Construir

  private showBuildFact(): void {
    const engine = this.engine;
    if (!engine) return;
    const fact = engine.currentBuildFact;
    if (!fact) {
      this.showQuestion();
      return;
    }
    this.resetTimers();
    this.audio.stopSpeaking();
    this.screen = 'construir';
    this.updateTopbar();
    this.setStageMood('play');
    this.syncNest();
    try {
      this.stage?.setGroups({ counts: [0, 0, 0] });
    } catch {
      // sin 3D
    }

    const b = fact.b;
    const target = fact.product;
    const counts: [number, number, number] = [0, 0, 0];
    let solved = false;
    let dragState: DragState | null = null;

    const crateEls: HTMLElement[] = [];
    const crateAddBtns: HTMLButtonElement[] = [];
    const eggBoxes: HTMLElement[] = [];
    const crateBadges: HTMLElement[] = [];

    const findCrateAt = (x: number, y: number): number | null => {
      for (let c = 0; c < crateEls.length; c += 1) {
        const rect = crateEls[c].getBoundingClientRect();
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return c;
      }
      return null;
    };

    const refresh = (): void => {
      let total = 0;
      for (let c = 0; c < 3; c += 1) {
        total += counts[c];
        const box = eggBoxes[c];
        clear(box);
        for (let i = 0; i < counts[c]; i += 1) {
          const eggBtn = el('button', {
            class: 'egg build-egg',
            type: 'button',
            'data-tone': String((i + c) % 4),
            'aria-label': es.construir.eggAria(c + 1, i + 1, b),
            disabled: solved,
          });
          eggBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            if (this.justDragged || solved) return;
            removeEgg(c);
          });
          eggBtn.addEventListener('pointerdown', (event) => startDrag(c, event));
          box.append(eggBtn);
        }
        const addBtn = crateAddBtns[c];
        addBtn.setAttribute('aria-label', counts[c] >= b ? es.construir.crateAriaFull(c + 1, counts[c], b) : es.construir.crateAria(c + 1, counts[c], b));
        addBtn.disabled = solved;
        crateEls[c].classList.remove('is-short', 'is-over');
        crateBadges[c].textContent = '';
        crateBadges[c].className = 'crate-badge';
      }

      // Mensaje amable y continuo.
      if (solved) {
        feedback.textContent = es.construir.success(b);
        feedback.className = 'build-feedback is-success';
      } else if (total < target) {
        feedback.textContent = es.construir.remaining(target - total);
        feedback.className = 'build-feedback';
      } else if (total > target) {
        feedback.textContent = es.construir.over(total - target);
        feedback.className = 'build-feedback is-warn';
      } else if (counts.every((n) => n === b)) {
        feedback.textContent = es.construir.allGood;
        feedback.className = 'build-feedback is-ok';
      } else {
        feedback.textContent = es.construir.evenHint(b);
        feedback.className = 'build-feedback is-warn';
      }
      listoBtn.disabled = solved || total !== target;
      try {
        this.stage?.setGroups({ counts: [counts[0], counts[1], counts[2]] });
      } catch {
        // sin 3D
      }
    };

    const addEgg = (crateIndex: number): void => {
      if (solved || counts[crateIndex] >= MAX_EGGS_PER_CRATE) return;
      counts[crateIndex] += 1;
      this.audio.sfx('plop');
      refresh();
    };

    const removeEgg = (crateIndex: number): void => {
      if (solved || counts[crateIndex] <= 0) return;
      counts[crateIndex] -= 1;
      this.audio.sfx('pop');
      refresh();
    };

    const moveEgg = (from: number, to: number): void => {
      if (solved || from === to || counts[from] <= 0 || counts[to] >= MAX_EGGS_PER_CRATE) return;
      counts[from] -= 1;
      counts[to] += 1;
      this.audio.sfx('plop');
      refresh();
    };

    const startDrag = (from: 'tray' | number, event: PointerEvent): void => {
      if (solved || dragState) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      // Al arrastrar un huevo de una caja, el clic posterior no debe quitarlo.
      if (from !== 'tray') event.stopPropagation();
      const state: DragState = {
        from,
        startX: event.clientX,
        startY: event.clientY,
        active: false,
        ghost: null,
        pointerId: event.pointerId,
      };
      dragState = state;

      const onMove = (ev: PointerEvent): void => {
        if (dragState !== state || ev.pointerId !== state.pointerId) return;
        const dx = ev.clientX - state.startX;
        const dy = ev.clientY - state.startY;
        if (!state.active && Math.hypot(dx, dy) > 8) {
          state.active = true;
          const ghost = el('div', { class: 'drag-ghost', 'aria-hidden': 'true' }, [makeEgg('', 1)]);
          ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -60%)`;
          document.body.append(ghost);
          state.ghost = ghost;
        }
        if (!state.active || !state.ghost) return;
        ev.preventDefault();
        state.ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -60%)`;
        const over = findCrateAt(ev.clientX, ev.clientY);
        crateEls.forEach((crateEl, index) => crateEl.classList.toggle('is-drop-target', index === over));
      };

      const finish = (ev: PointerEvent, cancelled: boolean): void => {
        if (dragState !== state || ev.pointerId !== state.pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        state.ghost?.remove();
        crateEls.forEach((crateEl) => crateEl.classList.remove('is-drop-target'));
        dragState = null;
        if (!state.active || cancelled) return;
        this.justDragged = true;
        window.setTimeout(() => {
          this.justDragged = false;
        }, 90);
        const over = findCrateAt(ev.clientX, ev.clientY);
        if (over !== null) {
          if (state.from === 'tray') addEgg(over);
          else moveEgg(state.from, over);
        } else if (state.from !== 'tray') {
          removeEgg(state.from);
        }
      };
      const onUp = (ev: PointerEvent): void => finish(ev, false);
      const onCancel = (ev: PointerEvent): void => finish(ev, true);
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    };

    // ------------------------------------------------------- montaje DOM
    const crateNodes: HTMLElement[] = [];
    for (let c = 0; c < 3; c += 1) {
      const eggsBox = el('div', { class: 'build-eggs' });
      const badge = el('span', { class: 'crate-badge', 'aria-hidden': 'true' });
      const addBtn = el('button', { class: 'crate-add', type: 'button', 'aria-label': es.construir.crateAria(c + 1, 0, b) });
      const crate = el('div', { class: 'build-crate', 'data-crate': String(c) }, [addBtn, eggsBox, badge]);
      addBtn.addEventListener('click', () => {
        if (this.justDragged) return;
        addEgg(c);
      });
      const wrap = el('div', { class: 'build-crate-wrap' }, [
        crate,
        el('span', { class: 'crate-name', 'aria-hidden': 'true', text: es.construir.crateName(c + 1) }),
      ]);
      crateEls.push(crate);
      crateAddBtns.push(addBtn);
      eggBoxes.push(eggsBox);
      crateBadges.push(badge);
      crateNodes.push(wrap);
    }

    const feedback = el('p', { class: 'build-feedback', role: 'status', 'aria-live': 'polite' });
    const listoBtn = this.makeButton('btn-primary', es.construir.listo, () => onListo(), {
      ariaLabel: es.construir.listoAria,
      tapSound: false,
    });
    listoBtn.disabled = true;

    const trayEgg = el('button', {
      class: 'tray-egg',
      type: 'button',
      'aria-label': es.construir.trayAriaLabel,
    }, [makeEgg('', 1)]);
    trayEgg.addEventListener('pointerdown', (event) => startDrag('tray', event));
    trayEgg.addEventListener('click', () => {
      if (!this.justDragged) this.audio.sfx('tap');
    });

    const trayWrap = el('div', { class: 'tray-wrap' }, [
      trayEgg,
      el('span', { class: 'tray-copy' }, [
        el('strong', { text: es.construir.trayLabel }),
        el('small', { class: 'tray-hint', text: es.construir.trayHint }),
      ]),
    ]);

    const onListo = (): void => {
      if (solved) return;
      const total = counts[0] + counts[1] + counts[2];
      if (total !== target) return;
      if (counts.every((n) => n === b)) {
        solved = true;
        card.classList.add('is-solved');
        this.audio.sfx('chime');
        try {
          this.stage?.celebrate();
          this.stage?.burst('success');
        } catch {
          // sin 3D
        }
        const rect = card.getBoundingClientRect();
        this.spawnDomBurst(rect.left + rect.width / 2, rect.top + rect.height * 0.32, 18);
        this.audio.speakLine('build.success', { a: ACTIVE_TABLE, b });
        refresh();
        crateEls.forEach((crateEl) => crateEl.classList.add('is-solved'));
        this.resetTimers();
        this.schedule(1350, () => {
          const hasMore = engine.completeBuild();
          if (hasMore) this.showBuildFact();
          else this.showQuestion();
        });
        return;
      }
      // El total coincide pero el reparto no: pistas amables por caja.
      const messages: string[] = [];
      const hintLines: VoiceRequest[] = [];
      for (let c = 0; c < 3; c += 1) {
        const n = counts[c];
        if (n < b) {
          crateEls[c].classList.add('is-short');
          crateBadges[c].textContent = es.construir.shortBadge(b - n);
          messages.push(es.construir.hintShort(c + 1, b - n));
          hintLines.push({ key: 'build.hintShort', params: { crate: c + 1, n: b - n } });
        } else if (n > b) {
          crateEls[c].classList.add('is-over');
          crateBadges[c].textContent = es.construir.overBadge(n - b);
          messages.push(es.construir.hintOver(c + 1, n - b));
          hintLines.push({ key: 'build.hintOver', params: { crate: c + 1, n: n - b } });
        }
      }
      const allDiffer = messages.length > 2;
      const message = allDiffer ? es.construir.hintEven(b) : messages.join(' ');
      feedback.textContent = message;
      feedback.className = 'build-feedback is-warn';
      this.wobble(feedback);
      this.audio.sfx('retry');
      this.audio.speakLines(
        allDiffer ? [{ key: 'build.hintEven', params: { a: ACTIVE_TABLE, b } }] : hintLines,
      );
    };

    const card = el('section', { class: 'card screen-construir', 'aria-labelledby': 'construir-title' }, [
      el('div', { class: 'card-head' }, [
        el('span', { class: 'step-pill', text: es.steps.construirStep }),
        el('span', { class: 'progress-pill', text: es.construir.eggProgress(engine.buildIndex + 1, BUILD_COUNT) }),
      ]),
      el('h2', { class: 'card-title', id: 'construir-title', text: es.construir.title }),
      el('div', { class: 'target-row' }, [
        el('span', { class: 'fact-big', 'aria-hidden': 'true', text: `3 × ${b}` }),
        el('p', { class: 'instruction', text: es.construir.instruction(b) }),
      ]),
      el('div', { class: 'build-crates' }, crateNodes),
      el('div', { class: 'build-footer' }, [
        el('div', { class: 'build-status-row' }, [trayWrap, feedback]),
        el('div', { class: 'build-actions' }, [listoBtn]),
      ]),
    ]);
    this.render(card);
    refresh();
    this.audio.speakLine('build.instruction', { a: ACTIVE_TABLE, b });
  }

  // -------------------------------------------------------------- Dominar

  private showQuestion(): void {
    const engine = this.engine;
    if (!engine) return;
    const fact = engine.currentFact;
    if (!fact) return;
    this.resetTimers();
    this.audio.stopSpeaking();
    this.screen = 'dominar';
    this.updateTopbar();
    this.setStageMood('play');
    this.syncNest();
    try {
      this.stage?.setGroups(null);
    } catch {
      // sin 3D
    }

    const b = fact.b;
    const total = fact.product;
    const options = makeOptions(fact, engine.rng);
    const questionNumber = engine.questionNumber;
    let locked = false;

    const equation = el('div', { class: 'equation', text: es.dominar.equation(b) });
    const listenBtn = el('button', {
      class: 'btn btn-listen',
      type: 'button',
      'aria-label': es.dominar.listenAriaLabel,
    }, [createIcon('speaker', 22), el('span', { text: es.common.listen })]);
    listenBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.audio.speakLine('question', { a: ACTIVE_TABLE, b });
    });

    const feedback = el('p', { class: 'dominate-feedback', role: 'status', 'aria-live': 'polite' });
    const hintArea = el('div', { class: 'hint-area' });
    const grid = el('div', { class: 'answer-grid', role: 'group', 'aria-label': es.dominar.questionAria(b) });

    const answerBtns: HTMLButtonElement[] = options.map((value) => {
      const btn = el('button', {
        class: 'btn btn-answer',
        type: 'button',
        text: String(value),
        'aria-label': es.dominar.optionAria(value),
        'data-value': String(value),
      });
      btn.addEventListener('click', () => onAnswer(value, btn));
      grid.append(btn);
      return btn;
    });

    const card = el('section', { class: 'card screen-dominar', 'aria-labelledby': 'dominar-title' }, [
      el('div', { class: 'card-head' }, [
        el('span', { class: 'step-pill', text: es.steps.dominarStep }),
        el('span', { class: 'progress-pill', text: es.dominar.questionProgress(questionNumber, RECALL_COUNT) }),
      ]),
      el('h2', { class: 'card-title', id: 'dominar-title', text: es.dominar.title }),
      el('div', { class: 'question-row' }, [equation, listenBtn]),
      grid,
      feedback,
      hintArea,
    ]);

    const renderHint = (level: number, withRetry = false): void => {
      this.resetTimers();
      this.audio.stopSpeaking();
      clear(hintArea);
      if (level <= 0) return;
      const lead: VoiceRequest[] = withRetry ? [{ key: 'retry.tryAgain' }] : [];

      if (level === 1) {
        const groups = makePictureGroups(b, false, true);
        groups.wrap.classList.add('hint-groups');
        hintArea.append(groups.wrap, el('p', { class: 'hint-caption', text: es.dominar.hint1(b) }));
        this.audio.speakLines([
          ...lead,
          { key: 'hint.groups', params: { a: ACTIVE_TABLE, b } },
        ]);
        return;
      }

      const groups = makePictureGroups(b, false, true);
      groups.wrap.classList.add('hint-groups');
      const counter = el('span', { class: 'count-badge', 'aria-hidden': 'true', text: '0' });
      const recount = el('button', {
        class: 'btn btn-ghost btn-small',
        type: 'button',
        text: es.dominar.recount,
        'aria-label': es.dominar.recountAria,
      });
      const hintActions = el('div', { class: 'hint-actions' }, [counter, recount]);
      const hintCaption = el('p', { class: 'hint-caption', text: es.dominar.hint2 });
      hintArea.append(groups.wrap, hintActions, hintCaption);

      if (level >= 3) {
        hintArea.append(el('p', { class: 'hint-equation', text: es.dominar.hint3(b) }));
        answerBtns.forEach((btn) => {
          if (Number(btn.dataset.value) === total) btn.classList.add('is-hint-correct');
        });
      }

      const startCount = (lines: VoiceRequest[]): void => {
        this.runCountAnimation(groups.wrap, counter, total);
        this.audio.speakLines(lines);
      };

      recount.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.sfx('tap');
        this.runCountAnimation(groups.wrap, counter, total);
        this.audio.speakLine('hint.count', { a: ACTIVE_TABLE, b });
      });

      const hintLine: VoiceRequest =
        level >= 3
          ? { key: 'hint.solution', params: { a: ACTIVE_TABLE, b } }
          : { key: 'hint.count', params: { a: ACTIVE_TABLE, b } };
      startCount([...lead, hintLine]);
    };

    const onAnswer = (value: number, btn: HTMLButtonElement): void => {
      if (locked || btn.disabled) return;
      const result = engine.answer(value);
      this.save();
      if (result.correct) {
        locked = true;
        this.audio.stopSpeaking();
        this.audio.sfx('chime');
        try {
          this.stage?.celebrate();
          this.stage?.burst('success');
        } catch {
          // sin 3D
        }
        answerBtns.forEach((other) => {
          other.disabled = true;
        });
        btn.classList.add('is-correct');
        btn.classList.remove('is-hint-correct', 'is-dimmed');
        const rect = btn.getBoundingClientRect();
        this.spawnDomBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 12);
        feedback.textContent = es.dominar.correct;
        feedback.className = 'dominate-feedback is-correct';
        this.audio.speakLine('praise.correct');
        this.resetTimers();
        this.schedule(1150, () => {
          const next = engine.nextQuestion();
          if (next) this.showQuestion();
          else this.finishSession();
        });
        return;
      }
      // Fallo: sin castigo, con pistas que van ayudando.
      btn.disabled = true;
      btn.classList.remove('is-hint-correct');
      btn.classList.add('is-dimmed');
      feedback.textContent = es.dominar.retry;
      feedback.className = 'dominate-feedback is-retry';
      this.wobble(feedback);
      this.audio.sfx('retry');
      renderHint(result.hintLevel, true);
    };

    this.render(card);
    this.audio.speakLine('question', { a: ACTIVE_TABLE, b });
  }

  /** Cuenta los huevos de la pista uno a uno, con voz y resaltado suave. */
  private runCountAnimation(groups: HTMLElement, counter: HTMLElement, total: number): void {
    this.clearTimers();
    const eggs = Array.from(groups.querySelectorAll<HTMLElement>('.picture-egg'));
    eggs.forEach((egg) => egg.classList.remove('is-counted', 'is-current'));
    groups.classList.add('is-counting');
    groups.classList.remove('is-done');

    if (prefersReducedMotion()) {
      eggs.forEach((egg) => egg.classList.add('is-counted'));
      groups.classList.remove('is-counting');
      groups.classList.add('is-done');
      counter.textContent = String(total);
      return;
    }

    let index = 0;
    const stepMs = total > 20 ? 165 : 225;
    const step = (): void => {
      if (index > 0) eggs[index - 1]?.classList.remove('is-current');
      if (index >= eggs.length) {
        groups.classList.remove('is-counting');
        groups.classList.add('is-done');
        counter.textContent = String(total);
        return;
      }
      eggs[index].classList.add('is-counted', 'is-current');
      counter.textContent = String(index + 1);
      index += 1;
      this.schedule(stepMs, step);
    };
    step();
  }

  private finishSession(): void {
    const engine = this.engine;
    if (!engine) return;
    const result = engine.finish();
    this.save();
    if (result.newlyHatched) this.showHatch();
    else this.showSummary();
  }

  // --------------------------------------------------------------- Hatch

  private showHatch(): void {
    this.resetTimers();
    this.audio.stopSpeaking();
    this.screen = 'hatch';
    this.updateTopbar();
    this.setStageMood('hatch');
    try {
      this.stage?.setGroups(null);
    } catch {
      // sin 3D
    }
    const info = tableInfo(ACTIVE_TABLE);
    const reduce = prefersReducedMotion();
    try {
      this.stage?.setHatched(true, { pop: true });
    } catch {
      // sin 3D
    }

    let revealed = false;
    const badge = el('span', { class: 'hatch-badge' }, [
      createIcon('sparkle', 20),
      el('span', { text: es.hatch.badge }),
    ]);
    const title = el('h2', {
      class: 'card-title hatch-title',
      id: 'hatch-title',
      tabindex: '-1',
      text: es.hatch.heading(info.name),
    });
    const body = el('p', { class: 'hatch-body', text: es.hatch.body(info.name, info.nickname) });
    const heading = el('div', { class: 'hatch-heading', hidden: true }, [badge, title, body]);
    const waiting = el('p', { class: 'hatch-waiting', text: es.hatch.waiting });
    const toNursery = this.makeButton('btn-primary', es.hatch.toNursery, () => this.showNursery());
    const playAgain = this.makeButton('btn-secondary', es.hatch.playAgain, () => this.startSession());
    const actions = el('div', { class: 'stack-actions hatch-actions', hidden: true }, [toNursery, playAgain]);
    const sparks = el('div', { class: 'hatch-sparks', 'aria-hidden': 'true' }, [
      ...Array.from({ length: 10 }, () => el('i', { class: 'hatch-spark' })),
    ]);
    const skipBtn = el('button', {
      class: 'btn btn-ghost btn-small hatch-skip',
      id: 'hatch-skip',
      type: 'button',
      text: es.hatch.skip,
      'aria-label': es.hatch.skipAria,
    });
    const skipWrap = el('div', { class: 'hatch-skip-wrap' }, [skipBtn]);
    const card = el(
      'section',
      {
        class: 'card screen-hatch is-waiting',
        'aria-labelledby': 'hatch-title',
        'aria-busy': 'true',
      },
      [sparks, heading, waiting, actions, skipWrap],
    );
    this.render(card);

    const reveal = (withSound: boolean): void => {
      if (revealed) return;
      revealed = true;
      card.classList.remove('is-waiting');
      card.classList.add('is-celebrating');
      card.removeAttribute('aria-busy');
      heading.hidden = false;
      waiting.hidden = true;
      skipWrap.hidden = true;
      actions.hidden = false;
      if (withSound) {
        this.audio.sfx('hatch');
        this.audio.speakLine('hatch', { table: ACTIVE_TABLE });
      }
      const rect = card.getBoundingClientRect();
      this.spawnDomBurst(rect.left + rect.width / 2, rect.top + rect.height * 0.3, 26, true);
      try {
        title.focus({ preventScroll: true });
      } catch {
        // sin foco
      }
    };

    skipBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.resetTimers();
      try {
        this.stage?.finishHatch();
      } catch {
        // sin 3D
      }
      reveal(true);
    });

    if (reduce) {
      reveal(true);
      return;
    }
    this.audio.unlock();
    this.audio.sfx('wobble');
    this.schedule(HATCH_TIMING.crackMs, () => this.audio.sfx('crack'));
    this.schedule(HATCH_TIMING.popMs, () => reveal(true));
  }

  // ------------------------------------------------------------- Resumen

  private showSummary(): void {
    this.resetTimers();
    this.audio.stopSpeaking();
    this.screen = 'resumen';
    this.updateTopbar();
    this.setStageMood('play');
    try {
      this.stage?.setGroups(null);
    } catch {
      // sin 3D
    }
    this.syncNest();

    const ready = countReady((fact) => boxOf(this.progress, fact), ACTIVE_TABLE);
    const mastered = countMastered((fact) => boxOf(this.progress, fact), ACTIVE_TABLE);
    const hatched = isHatched(this.progress, ACTIVE_TABLE);

    this.audio.sfx('complete');
    this.audio.speakLine('summary.complete');
    try {
      this.stage?.burst('sparkle');
    } catch {
      // sin 3D
    }

    const backHome = this.makeButton('btn-primary', es.nursery.backHome, () => this.showHome(), {
      ariaLabel: es.nursery.backHomeAria,
    });
    const playAgain = this.makeButton('btn-secondary', es.resumen.playAgain, () => this.startSession());

    const card = el('section', { class: 'card screen-resumen', 'aria-labelledby': 'resumen-title' }, [
      el('span', { class: 'summary-badge', 'aria-hidden': 'true' }, [createIcon('sparkle', 22)]),
      el('h2', { class: 'card-title', id: 'resumen-title', text: es.resumen.title }),
      el('p', { class: 'hatch-body', text: es.resumen.body }),
      el('div', { class: 'stat-row' }, [
        el('span', { class: 'stat-chip is-sun', text: es.resumen.ready(ready) }),
        el('span', { class: 'stat-chip', text: es.resumen.mastered(mastered) }),
      ]),
      el('p', { class: 'summary-hint', text: hatched ? es.resumen.hintHatched : es.resumen.hintNotHatched }),
      el('div', { class: 'stack-actions' }, [backHome, playAgain]),
    ]);
    this.render(card);
  }

  // ------------------------------------------------------------ Guardería

  private showNursery(): void {
    this.resetTimers();
    this.audio.stopSpeaking();
    this.screen = 'guarderia';
    this.updateTopbar();
    this.setStageMood('play');
    try {
      this.stage?.setGroups(null);
    } catch {
      // sin 3D
    }
    this.syncNest();

    const collection = deriveCollection(this.progress);
    const grid = el(
      'div',
      {
        class: 'collection-grid',
        role: 'list',
        'aria-label': es.nursery.collectionAria(collection.hatchedCount),
      },
      collection.slots.map((slot) => this.renderSlot(slot)),
    );

    const playBtn = this.makeButton('btn-primary', es.nursery.playTable3, () => this.startSession(), {
      ariaLabel: es.nursery.playTable3Aria,
    });
    playBtn.prepend(createIcon('replay', 20));
    playBtn.classList.add('btn-with-icon');
    const backBtn = this.makeButton('btn-secondary', es.nursery.backHome, () => this.showHome(), {
      ariaLabel: es.nursery.backHomeAria,
    });

    const card = el('section', { class: 'card screen-guarderia', 'aria-labelledby': 'guarderia-title' }, [
      el('div', { class: 'card-head' }, [
        el('span', { class: 'step-pill', text: es.nursery.collectionPill }),
        el('span', {
          class: 'progress-pill',
          text: es.nursery.dragonsCount(collection.hatchedCount),
        }),
      ]),
      el('h2', { class: 'card-title', id: 'guarderia-title', text: es.nursery.title }),
      grid,
      el('div', { class: 'nursery-actions' }, [playBtn, backBtn]),
    ]);
    this.render(card);
  }

  /** Anillo de progreso SVG reutilizable (mini para ranuras, mediano para la ficha). */
  private makeRing(
    value: number,
    total: number,
    label: string,
    ariaLabel: string,
    extraClass = '',
  ): HTMLElement {
    const radius = 34;
    const circumference = 2 * Math.PI * radius;
    const ratio = total > 0 ? Math.max(0, Math.min(1, value / total)) : 0;
    const offset = circumference * (1 - ratio);
    const visual = el('div', { class: 'ring-visual' });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 84 84');
    svg.setAttribute('aria-hidden', 'true');
    const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    track.setAttribute('class', 'ring-track');
    track.setAttribute('cx', '42');
    track.setAttribute('cy', '42');
    track.setAttribute('r', String(radius));
    const valueCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    valueCircle.setAttribute('class', 'ring-value');
    valueCircle.setAttribute('cx', '42');
    valueCircle.setAttribute('cy', '42');
    valueCircle.setAttribute('r', String(radius));
    valueCircle.setAttribute('stroke-dasharray', circumference.toFixed(2));
    valueCircle.setAttribute('stroke-dashoffset', offset.toFixed(2));
    svg.append(track, valueCircle);
    visual.append(svg);
    return el('div', { class: `ring ${extraClass}`.trim(), role: 'img', 'aria-label': ariaLabel }, [
      visual,
      el('span', { class: 'ring-label', 'aria-hidden': 'true', text: label }),
    ]);
  }

  /** Una ranura de la colección (huevo, dragón o silueta bloqueada). */
  private renderSlot(slot: CollectionSlot): HTMLElement {
    const btn = el('button', {
      class: `slot slot-${slot.state}`,
      type: 'button',
      'data-table': String(slot.table),
      'data-state': slot.state,
    });
    applyEggVars(btn, slot.info);

    if (slot.state === 'hatched') {
      btn.setAttribute('aria-label', es.nursery.slotAriaHatched(slot.info.name, slot.table, slot.mastered));
    } else if (slot.state === 'egg') {
      btn.setAttribute('aria-label', es.nursery.slotAriaEgg(slot.info.name, slot.table, slot.ready));
    } else {
      btn.setAttribute('aria-label', es.nursery.slotAriaLocked(slot.info.name, slot.table));
    }

    const top = el('span', { class: 'slot-top' }, [
      el('span', { class: 'slot-table', text: es.nursery.slotTable(slot.table) }),
    ]);
    const art = el('span', { class: 'slot-art', 'aria-hidden': 'true' });
    let stateLine: string;

    if (slot.state === 'hatched') {
      const url = getDragonPortrait(slot.table);
      if (url) {
        art.append(el('img', { class: 'slot-dragon', src: url, alt: '', draggable: 'false' }));
      } else {
        art.append(
          el('span', { class: 'slot-dragon-fallback' }, [createIcon('sparkle', 30)]),
        );
      }
      art.append(
        this.makeRing(
          slot.mastered,
          slot.total,
          `${slot.mastered}/${slot.total}`,
          es.nursery.masteryAria(slot.table, slot.mastered),
          'ring-mini is-teal',
        ),
      );
      stateLine = es.nursery.stateHatched;
    } else if (slot.state === 'egg') {
      art.append(
        el('span', {
          class: 'egg egg-variant egg-big slot-egg',
          'data-pattern': slot.info.eggPattern,
        }),
      );
      art.append(
        this.makeRing(
          slot.ready,
          slot.total,
          `${slot.ready}/${slot.total}`,
          es.nursery.stateEgg(slot.ready),
          'ring-mini is-warm',
        ),
      );
      stateLine = es.nursery.stateEgg(slot.ready);
    } else {
      art.append(el('span', { class: 'slot-silhouette' }, [createIcon('lock', 18)]));
      stateLine = es.nursery.stateLocked;
    }

    btn.append(
      top,
      art,
      el('span', { class: 'slot-name', text: slot.info.name }),
      el('span', { class: 'slot-state', text: stateLine }),
    );
    btn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.openSlotModal(slot.table);
    });
    return el('div', { class: 'slot-item', role: 'listitem' }, [btn]);
  }

  // --------------------------------------------------- ficha de la guardería

  private disposeSlotShowcase(): void {
    if (!this.slotShowcase) return;
    try {
      this.slotShowcase.dispose();
    } catch {
      // sin 3D
    }
    this.slotShowcase = null;
  }

  private openSlotModal(table: number): void {
    if (this.modalOpen) return;
    const slot = deriveSlotForTable(this.progress, table);
    if (!slot) return;
    this.modalOpen = true;
    this.modalKind = 'slot';
    this.slotReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (slot.state === 'hatched') this.audio.sfx('sparkle');
    else if (slot.state === 'egg') this.audio.sfx('pop');
    this.ui.toggleAttribute('inert', true);
    this.ui.setAttribute('aria-hidden', 'true');
    this.renderSlotModal(slot);
    this.announce(es.live.slotOpen(slot.info.name));
  }

  private closeSlotModal(announce = true): void {
    if (this.modalKind !== 'slot') return;
    this.disposeSlotShowcase();
    this.modalOpen = false;
    this.modalKind = null;
    clear(this.modalRoot);
    this.ui.removeAttribute('inert');
    this.ui.removeAttribute('aria-hidden');
    if (announce) this.announce(es.live.slotClosed);
    this.slotReturnFocus?.focus({ preventScroll: true });
    this.slotReturnFocus = null;
  }

  private renderSlotModal(slot: CollectionSlot): void {
    this.disposeSlotShowcase();
    clear(this.modalRoot);
    const backdrop = el('div', { class: 'modal-backdrop' });
    const modal = el('section', {
      class: `modal slot-modal slot-modal-${slot.state}`,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'slot-title',
      tabindex: '-1',
    });
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) this.closeSlotModal();
    });
    this.modalRoot.append(backdrop);
    backdrop.append(modal);

    const closeX = el(
      'button',
      { class: 'icon-btn', id: 'slot-x', type: 'button', 'aria-label': es.common.close },
      [createIcon('close', 22)],
    );
    closeX.addEventListener('click', () => {
      this.audio.sfx('tap');
      this.closeSlotModal();
    });

    const head = el('div', { class: 'modal-head slot-head' }, [
      el('div', { class: 'slot-heading' }, [
        el('span', { class: 'slot-table', text: es.nursery.slotTable(slot.table) }),
        el('h2', { id: 'slot-title', text: slot.info.name }),
      ]),
      closeX,
    ]);

    const stageBox = el('div', { class: `slot-stage is-${slot.state}` });
    applyEggVars(stageBox, slot.info);
    const canvas = el('canvas', { class: 'slot-canvas', 'aria-hidden': 'true' });
    stageBox.append(canvas);

    const copy = el('div', { class: 'slot-copy' }, [
      el('p', { class: 'slot-nickname', text: slot.info.nickname }),
      el('p', { class: 'slot-description', text: slot.info.description }),
    ]);

    const statusRow = el('div', { class: 'slot-status' });
    if (slot.state === 'hatched') {
      statusRow.append(
        this.makeRing(
          slot.mastered,
          slot.total,
          `${slot.mastered}/${slot.total}`,
          es.nursery.masteryAria(slot.table, slot.mastered),
          'ring-md is-teal',
        ),
        el('div', { class: 'slot-status-copy' }, [
          el('strong', { text: es.nursery.stateHatched }),
          el('span', {
            text: `${es.nursery.mastered(slot.mastered)} ${es.nursery.masteredCaption}`,
          }),
        ]),
      );
    } else if (slot.state === 'egg') {
      statusRow.append(
        this.makeRing(
          slot.ready,
          slot.total,
          `${slot.ready}/${slot.total}`,
          es.nursery.stateEgg(slot.ready),
          'ring-md is-warm',
        ),
        el('div', { class: 'slot-status-copy' }, [
          el('strong', { text: es.nursery.detailEgg(slot.ready) }),
          el('span', { text: es.nursery.detailEggHint }),
        ]),
      );
    } else {
      statusRow.append(
        el('span', { class: 'slot-lock-badge', 'aria-hidden': 'true' }, [createIcon('lock', 18)]),
        el('div', { class: 'slot-status-copy' }, [
          el('strong', { text: es.nursery.detailLocked }),
          el('span', { text: es.nursery.detailLockedHint }),
        ]),
      );
    }

    modal.append(head, stageBox, copy, statusRow);

    // Tabla del dragón para repasar en familia (solo si ya nació).
    if (slot.state === 'hatched') {
      const tableGrid = el('div', { class: 'table-grid' });
      for (const fact of factsForTable(slot.table)) {
        const mastered = boxOf(this.progress, fact) >= MASTERED_BOX;
        tableGrid.append(
          el('div', { class: `table-fact${mastered ? ' is-mastered' : ''}` }, [
            el('span', { text: `${slot.table} × ${fact.b}` }),
            el('strong', { text: `= ${fact.product}` }),
          ]),
        );
      }
      const tablePanel = el(
        'div',
        {
          class: 'table-panel',
          id: 'slot-table-panel',
          role: 'group',
          'aria-label': es.nursery.tableAria(slot.table),
          hidden: true,
        },
        [tableGrid],
      );
      const tableLabel = el('span', { text: es.nursery.seeTable });
      const tableBtn = el(
        'button',
        {
          class: 'btn btn-secondary slot-table-btn',
          id: 'slot-table-btn',
          type: 'button',
          'aria-expanded': 'false',
          'aria-controls': 'slot-table-panel',
        },
        [createIcon('sparkle', 18), tableLabel],
      );
      tableBtn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.sfx('tap');
        const open = tablePanel.hidden;
        tablePanel.hidden = !open;
        tableBtn.setAttribute('aria-expanded', String(open));
        tableLabel.textContent = open ? es.nursery.hideTable : es.nursery.seeTable;
        if (open) tablePanel.scrollIntoView({ block: 'nearest' });
      });
      modal.append(tableBtn, tablePanel);
    }

    const footerClose = el('button', {
      class: 'btn btn-primary',
      id: 'slot-close',
      type: 'button',
      text: es.common.close,
    });
    footerClose.addEventListener('click', () => {
      this.audio.sfx('tap');
      this.closeSlotModal();
    });
    modal.append(el('div', { class: 'modal-footer' }, [footerClose]));

    modal.addEventListener('keydown', (event) => this.trapModalFocus(event));

    // El visor 3D necesita el modal ya en el DOM para medir el lienzo.
    const mode = slot.state === 'hatched' ? 'dragon' : slot.state === 'egg' ? 'egg' : 'silhouette';
    const showcase = createShowcase(canvas, { table: slot.table, mode });
    if (showcase) {
      this.slotShowcase = showcase;
    } else {
      canvas.remove();
      const fallback = el('div', { class: 'slot-stage-fallback', 'aria-hidden': 'true' });
      if (slot.state === 'hatched') {
        const url = getDragonPortrait(slot.table);
        if (url) fallback.append(el('img', { class: 'slot-fallback-dragon', src: url, alt: '' }));
        else fallback.append(createIcon('sparkle', 48));
      } else {
        fallback.append(
          el('span', {
            class: 'egg egg-variant egg-xl',
            'data-pattern': slot.info.eggPattern,
          }),
        );
      }
      stageBox.append(fallback);
    }

    modal.focus({ preventScroll: true });
  }

  // -------------------------------------------------------------- Ajustes

  private openSettings(): void {
    if (this.modalOpen) return;
    this.modalOpen = true;
    this.modalKind = 'settings';
    this.resetConfirmOpen = false;
    this.settingsReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.ui.toggleAttribute('inert', true);
    this.ui.setAttribute('aria-hidden', 'true');
    this.renderSettings('voice-switch');
    this.announce(es.live.settingsOpen);
  }

  private closeSettings(announce = true): void {
    if (!this.modalOpen || this.modalKind !== 'settings') return;
    this.audio.stopSpeaking();
    this.modalOpen = false;
    this.modalKind = null;
    this.resetConfirmOpen = false;
    clear(this.modalRoot);
    this.ui.removeAttribute('inert');
    this.ui.removeAttribute('aria-hidden');
    this.updateMuteButton();
    if (announce) this.announce(es.live.settingsClosed);
    this.settingsReturnFocus?.focus({ preventScroll: true });
    this.settingsReturnFocus = null;
  }

  private renderSettings(focusId: string | null): void {
    clear(this.modalRoot);
    const backdrop = el('div', { class: 'modal-backdrop' });
    const modal = el('section', {
      class: 'modal',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'settings-title',
      tabindex: '-1',
    });
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) this.closeSettings();
    });
    this.modalRoot.append(backdrop);
    backdrop.append(modal);

    const closeX = el('button', { class: 'icon-btn', id: 'settings-x', type: 'button', 'aria-label': es.settings.closeAria }, [
      createIcon('close', 22),
    ]);
    closeX.addEventListener('click', () => {
      this.audio.sfx('tap');
      this.closeSettings();
    });

    modal.append(
      el('div', { class: 'modal-head' }, [el('h2', { id: 'settings-title', text: es.settings.title }), closeX]),
    );

    const makeSwitch = (key: HintTarget, label: string, hint: string): HTMLElement => {
      const on = this.progress.settings[key];
      const sw = el('button', {
        class: 'switch',
        id: `${key}-switch`,
        type: 'button',
        role: 'switch',
        'aria-checked': String(on),
        'aria-label': label,
        text: on ? es.settings.switchOn : es.settings.switchOff,
      });
      sw.addEventListener('click', () => {
        this.audio.unlock();
        this.toggleSetting(key);
      });
      return el('div', { class: 'setting-row' }, [
        el('div', { class: 'setting-copy' }, [el('strong', { text: label }), el('span', { text: hint })]),
        sw,
      ]);
    };

    const voiceOn = this.progress.settings.voice;
    const previewBtn = el('button', {
      class: 'btn btn-secondary btn-small voice-preview-btn',
      id: 'voice-preview-btn',
      type: 'button',
      'aria-label': es.settings.listenVoiceAria,
      disabled: !voiceOn,
    }, [createIcon('speaker', 18), el('span', { text: es.settings.listenVoice })]);
    previewBtn.addEventListener('click', () => {
      if (!this.progress.settings.voice) return;
      this.audio.unlock();
      this.audio.sfx('tap');
      this.audio.speakLine('settings.preview');
    });

    modal.append(
      makeSwitch('voice', es.settings.voice, es.settings.voiceHint),
      makeSwitch('sound', es.settings.sound, es.settings.soundHint),
      el('div', { class: 'setting-row setting-preview' }, [
        el('div', { class: 'setting-copy' }, [
          el('strong', { text: es.settings.listenVoice }),
          el('span', { text: es.settings.listenVoiceHint }),
        ]),
        previewBtn,
      ]),
    );

    if (this.resetConfirmOpen) {
      const cancel = el('button', {
        class: 'btn btn-secondary btn-small',
        id: 'reset-no',
        type: 'button',
        text: es.settings.resetNo,
      });
      const confirm = el('button', {
        class: 'btn btn-danger btn-small',
        id: 'reset-yes',
        type: 'button',
        text: es.settings.resetYes,
      });
      cancel.addEventListener('click', () => {
        this.audio.sfx('tap');
        this.resetConfirmOpen = false;
        this.renderSettings('reset-btn');
      });
      confirm.addEventListener('click', () => this.confirmReset());
      modal.append(
        el('div', { class: 'reset-confirm' }, [
          el('p', { text: es.settings.resetConfirm }),
          el('div', { class: 'reset-confirm-actions' }, [cancel, confirm]),
        ]),
      );
    } else {
      const resetBtn = el('button', {
        class: 'btn btn-danger',
        id: 'reset-btn',
        type: 'button',
        text: es.settings.reset,
      });
      resetBtn.addEventListener('click', () => {
        this.audio.sfx('tap');
        this.resetConfirmOpen = true;
        this.renderSettings('reset-yes');
      });
      modal.append(resetBtn);
    }

    const footerClose = el('button', {
      class: 'btn btn-primary',
      id: 'settings-close',
      type: 'button',
      text: es.settings.close,
    });
    footerClose.addEventListener('click', () => {
      this.audio.sfx('tap');
      this.closeSettings();
    });
    modal.append(el('div', { class: 'modal-footer' }, [footerClose]));

    modal.addEventListener('keydown', (event) => this.trapModalFocus(event));
    const target = (focusId ? modal.querySelector<HTMLElement>(`#${focusId}`) : null) ?? modal;
    target.focus({ preventScroll: true });
  }

  private trapModalFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const modal = event.currentTarget as HTMLElement;
    const focusables = Array.from(
      modal.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'),
    ).filter((node) => !node.hidden);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === modal)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private toggleSetting(key: HintTarget): void {
    const next = !this.progress.settings[key];
    setSetting(this.progress, key, next);
    this.save();
    this.applySettings();
    if (key === 'sound') {
      if (next) {
        this.audio.unlock();
        this.audio.sfx('chime');
      }
    } else if (next) {
      this.audio.speakLine('settings.voiceOn');
    } else {
      this.audio.stopSpeaking();
    }
    this.renderSettings(`${key}-switch`);
    this.updateMuteButton();
  }

  private confirmReset(): void {
    this.progress = resetProgress(this.storage);
    this.applySettings();
    this.engine = null;
    this.closeSettings(false);
    this.showHome();
    this.audio.unlock();
    this.audio.sfx('sparkle');
    this.announce(es.settings.resetDone);
  }
}

/** Crea la aplicación sobre el DOM de index.html. */
export function createApp(options: AppOptions): App {
  return new App(options);
}
