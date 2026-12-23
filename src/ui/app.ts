import type { AudioController } from '../audio/audio';
import {
  ACTIVE_TABLE,
  BUILD_COUNT,
  RECALL_COUNT,
  SessionEngine,
  makeOptions,
} from '../game/session';
import { countMastered, countReady } from '../game/facts';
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
import type { Stage, StageMood } from '../scene/stage';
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
const TOTAL_TABLE_FACTS = 10;

function makeEgg(extraClass = '', tone = 0): HTMLSpanElement {
  return el('span', {
    class: `egg ${extraClass}`.trim(),
    'data-tone': String(((tone % 4) + 4) % 4),
    'aria-hidden': 'true',
  });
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
  private resetConfirmOpen = false;
  private settingsReturnFocus: HTMLElement | null = null;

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
        this.closeSettings();
      }
    });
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

    const nurseryBtn = el(
      'button',
      {
        class: 'btn btn-secondary btn-with-icon',
        id: 'nursery-btn',
        type: 'button',
        'aria-label': es.home.nurseryAriaLabel,
      },
      [createIcon('egg', 20), el('span', { text: es.home.nursery })],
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
      this.audio.speak(es.ver.arraySpeak(b));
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
    this.audio.speak(es.ver.groupsLine(b));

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
      this.audio.speak(es.ver.groupsExclaim(total));
      this.schedule(950, switchToArray);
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
        this.audio.speak(es.construir.successSpeak(b));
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
      for (let c = 0; c < 3; c += 1) {
        const n = counts[c];
        if (n < b) {
          crateEls[c].classList.add('is-short');
          crateBadges[c].textContent = es.construir.shortBadge(b - n);
          messages.push(es.construir.hintShort(c + 1, b - n));
        } else if (n > b) {
          crateEls[c].classList.add('is-over');
          crateBadges[c].textContent = es.construir.overBadge(n - b);
          messages.push(es.construir.hintOver(c + 1, n - b));
        }
      }
      const message = messages.length > 2 ? es.construir.hintEven(b) : messages.join(' ');
      feedback.textContent = message;
      feedback.className = 'build-feedback is-warn';
      this.audio.sfx('retry');
      this.audio.speak(message);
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
    this.audio.speak(es.construir.instructionSpeak(b));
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
      this.audio.speak(es.dominar.questionSpeak(b));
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

    const renderHint = (level: number): void => {
      this.resetTimers();
      this.audio.stopSpeaking();
      clear(hintArea);
      if (level <= 0) return;

      if (level === 1) {
        const groups = makePictureGroups(b, false, true);
        groups.wrap.classList.add('hint-groups');
        hintArea.append(groups.wrap, el('p', { class: 'hint-caption', text: es.dominar.hint1(b) }));
        this.audio.speak(es.dominar.hint1Speak(b));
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

      const startCount = (speakText: string): void => {
        this.runCountAnimation(groups.wrap, counter, total);
        this.audio.speak(speakText);
      };

      recount.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.sfx('tap');
        this.runCountAnimation(groups.wrap, counter, total);
        this.audio.speak(es.dominar.hint2Speak(total));
      });

      startCount(level >= 3 ? es.dominar.hint3Speak(b) : es.dominar.hint2Speak(total));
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
        feedback.textContent = es.dominar.correct;
        feedback.className = 'dominate-feedback is-correct';
        this.audio.speak(es.dominar.correct);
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
      this.audio.sfx('retry');
      renderHint(result.hintLevel);
    };

    this.render(card);
    this.audio.speak(es.dominar.questionSpeak(b));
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
      this.stage?.setHatched(true, { pop: true });
    } catch {
      // sin 3D
    }
    this.audio.sfx('hatch');
    this.audio.speak(es.hatch.speak);

    const title = el('h2', { class: 'card-title hatch-title', id: 'hatch-title', tabindex: '-1', text: es.hatch.title });
    const toNursery = this.makeButton('btn-primary', es.hatch.toNursery, () => this.showNursery());
    const playAgain = this.makeButton('btn-secondary', es.hatch.playAgain, () => this.startSession());
    const card = el('section', { class: 'card screen-hatch', 'aria-labelledby': 'hatch-title' }, [
      el('span', { class: 'hatch-badge' }, [createIcon('sparkle', 20), el('span', { text: es.hatch.dragonName })]),
      title,
      el('p', { class: 'hatch-body', text: es.hatch.body }),
      el('div', { class: 'stack-actions' }, [toNursery, playAgain]),
    ]);
    this.render(card);
    title.focus({ preventScroll: true });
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

    this.audio.sfx('chime');
    this.audio.speak(es.resumen.speak);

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

    const hatched = isHatched(this.progress, ACTIVE_TABLE);
    const ready = countReady((fact) => boxOf(this.progress, fact), ACTIVE_TABLE);
    const mastered = countMastered((fact) => boxOf(this.progress, fact), ACTIVE_TABLE);

    const heroCopy = hatched
      ? [
          el('p', { class: 'nursery-name', text: es.nursery.dragonName }),
          el('p', { class: 'nursery-status', text: es.nursery.hatched }),
        ]
      : [
          el('p', { class: 'nursery-name', text: es.nursery.eggName }),
          el('p', { class: 'nursery-status', text: es.nursery.notHatched(ready) }),
          el('p', { class: 'nursery-hint', text: es.nursery.notHatchedHint }),
        ];

    const hero = el('div', { class: 'nursery-hero' }, [
      el('span', { class: 'nursery-icon', 'aria-hidden': 'true' }, [createIcon(hatched ? 'sparkle' : 'egg', 30)]),
      el('div', { class: 'nursery-copy' }, heroCopy),
    ]);

    const radius = 34;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference * (1 - Math.max(0, Math.min(1, mastered / TOTAL_TABLE_FACTS)));
    const ring = el('div', { class: 'ring', role: 'img', 'aria-label': es.nursery.masteryAria(mastered) }, [
      el('div', { class: 'ring-visual', html: '' }),
      el('span', { class: 'ring-label', 'aria-hidden': 'true', text: `${mastered}/10` }),
    ]);
    const ringSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ringSvg.setAttribute('viewBox', '0 0 84 84');
    ringSvg.setAttribute('aria-hidden', 'true');
    const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    track.setAttribute('class', 'ring-track');
    track.setAttribute('cx', '42');
    track.setAttribute('cy', '42');
    track.setAttribute('r', String(radius));
    const value = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    value.setAttribute('class', 'ring-value');
    value.setAttribute('cx', '42');
    value.setAttribute('cy', '42');
    value.setAttribute('r', String(radius));
    value.setAttribute('stroke-dasharray', circumference.toFixed(2));
    value.setAttribute('stroke-dashoffset', offset.toFixed(2));
    ringSvg.append(track, value);
    ring.querySelector('.ring-visual')?.append(ringSvg);

    const mastery = el('div', { class: 'nursery-mastery' }, [
      ring,
      el('div', { class: 'mastery-copy' }, [
        el('h3', { text: es.nursery.masteryTitle }),
        el('p', { text: `${es.nursery.masteryValue(mastered)} ${es.nursery.masteryCaption}` }),
      ]),
    ]);

    const lockedTables = [1, 2, 4, 5, 6, 7, 8, 9, 10];
    const lockedGrid = el(
      'div',
      { class: 'locked-grid', role: 'list', 'aria-label': es.nursery.locked },
      lockedTables.map((table) =>
        el('div', { class: 'lock-tile', role: 'listitem', 'aria-label': es.nursery.lockedAria(table) }, [
          createIcon('lock', 16),
          el('span', { 'aria-hidden': 'true', text: `×${table}` }),
          el('small', { 'aria-hidden': 'true', text: es.nursery.locked }),
        ]),
      ),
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
        el('span', { class: 'step-pill', text: es.nursery.table3Title }),
        el('span', { class: 'progress-pill', text: es.nursery.table3Sub }),
      ]),
      el('h2', { class: 'card-title', id: 'guarderia-title', text: es.nursery.title }),
      hero,
      mastery,
      lockedGrid,
      el('div', { class: 'stack-actions' }, [playBtn, backBtn]),
    ]);
    this.render(card);
  }

  // -------------------------------------------------------------- Ajustes

  private openSettings(): void {
    if (this.modalOpen) return;
    this.modalOpen = true;
    this.resetConfirmOpen = false;
    this.settingsReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.ui.toggleAttribute('inert', true);
    this.ui.setAttribute('aria-hidden', 'true');
    this.renderSettings('voice-switch');
    this.announce(es.live.settingsOpen);
  }

  private closeSettings(announce = true): void {
    if (!this.modalOpen) return;
    this.modalOpen = false;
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

    modal.append(
      makeSwitch('voice', es.settings.voice, es.settings.voiceHint),
      makeSwitch('sound', es.settings.sound, es.settings.soundHint),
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
      this.audio.speak(es.settings.voiceOnConfirm);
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
