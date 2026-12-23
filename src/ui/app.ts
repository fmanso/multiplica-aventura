import type { AudioController } from '../audio/audio';
import { resolveVoiceLine, type VoiceRequest } from '../audio/voice';
import {
  RECALL_COUNT,
  SessionEngine,
  makeOptions,
} from '../game/session';
import { MASTERED_BOX, countMastered, countReady, factsForTable } from '../game/facts';
import {
  deriveCollection,
  deriveSlotForTable,
  nextRecommendedTable,
  type CollectionSlot,
} from '../game/collection';
import {
  RECOMMENDED_ORDER,
  hexColor,
  tableInfo,
  type TableInfo,
} from '../game/tables';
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
import {
  MAX_EGGS_PER_CRATE,
  addEgg,
  buildHints,
  canUndo,
  createBuildBoard,
  eggsInNest,
  evaluateBuild,
  placedEggs,
  removeEgg,
  undoLastEgg,
  type BuildEvaluation,
  type BuildHint,
} from '../game/build';
import { createShowcase, getDragonPortrait, type Showcase } from '../scene/showcase';
import {
  isRachaMoment,
  nextRacha,
  verCountKey,
  verHookKey,
  verStoryPlan,
  verTotalKey,
  verYourTurnKey,
} from '../game/verStory';
import { es } from '../i18n/es';
import { byId, clear, el, prefersReducedMotion, type Child } from './dom';
import { createIcon } from './icons';

export type ScreenName =
  | 'home'
  | 'map'
  | 'ver'
  | 'construir'
  | 'dominar'
  | 'hatch'
  | 'resumen'
  | 'guarderia';

export interface AppOptions {
  stage: Stage | null;
  audio: AudioController;
  /** undefined = localStorage del navegador; null = sin persistencia. */
  storage?: StorageLike | null;
  rng?: () => number;
}

type HintTarget = 'voice' | 'sound' | 'reducedMotion';

/** Claves de ánimo rotativas (aciertos) y colores de fila de la cuadrícula. */
const PRAISE_KEYS = ['praise.correct', 'praise.1', 'praise.2', 'praise.3', 'praise.4'] as const;
const RACHA_KEYS = ['racha.0', 'racha.1', 'racha.2'] as const;
const HIGHFIVE_KEYS = ['summary.highfive.0', 'summary.highfive.1'] as const;
const ARRAY_ROW_COLORS = ['#ffd45c', '#ff9d84', '#6fcabb', '#b79bea', '#ffb347', '#8fd18a', '#f08fb8', '#7fb5ea', '#e8c26a', '#d59a6c'];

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

/** Configura cuántas cajas van por fila en móvil (hasta 5) y en tableta (hasta 10). */
function applyCrateCols(node: HTMLElement, count: number): void {
  node.style.setProperty('--cols-narrow', String(Math.max(1, Math.min(count, 5))));
  node.style.setProperty('--cols-wide', String(Math.max(1, Math.min(count, 10))));
}

interface PictureGroups {
  wrap: HTMLElement;
  cols: HTMLElement[][];
  eggs: HTMLElement[];
}

/** Dibuja `a` cajas (grupos) con `b` huevos cada una, con el mismo lenguaje visual que Ver. */
function makePictureGroups(a: number, b: number, hiddenOff: boolean, pictureEggs: boolean): PictureGroups {
  const wrap = el('div', {
    class: `ver-groups crate-grid${a >= 4 ? ' is-many' : ''}${b >= 7 ? ' is-tall' : ''}`,
    role: 'img',
    'aria-label': es.ver.cratesAria(b, a),
  });
  applyCrateCols(wrap, a);
  const cols: HTMLElement[][] = [];
  const eggs: HTMLElement[] = [];
  for (let g = 0; g < a; g += 1) {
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

export class App {
  private readonly stage: Stage | null;
  private readonly audio: AudioController;
  private readonly storage: StorageLike | null;
  private readonly rng: () => number;
  private readonly motionQuery: MediaQueryList;
  private progress: ProgressState;
  private engine: SessionEngine | null = null;
  private activeTable = 2;
  private screen: ScreenName = 'home';
  private timers = new Set<number>();
  private timerToken = 0;
  /** Nota creciente del xilófono al repartir huevos en la sesión. */
  private buildNoteStep = 0;
  private modalOpen = false;
  private modalKind: 'settings' | 'slot' | null = null;
  private resetConfirmOpen = false;
  private settingsReturnFocus: HTMLElement | null = null;
  private slotReturnFocus: HTMLElement | null = null;
  private slotShowcase: Showcase | null = null;
  /** Reproducciones de Ver por hecho (rota variantes del cuento en cada pasada). */
  private verPlays = new Map<string, number>();
  private praiseIndex = 0;
  private retryIndex = 0;
  private rachaIndex = 0;
  private highfiveIndex = 0;
  /** Aciertos seguidos en Dominar (racha de 3). */
  private correctStreak = 0;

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
    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.progress = loadProgress(this.storage);
    this.activeTable = nextRecommendedTable(this.progress) ?? 3;
    this.audio.setPrefs({ voice: this.progress.settings.voice, sound: this.progress.settings.sound });
    this.applyMotion();
    this.mountChrome();
    this.motionQuery.addEventListener('change', () => {
      if (this.progress.settings.reducedMotion === null) this.applyMotion();
    });
    this.showHome();
  }

  // ------------------------------------------------------------ utilidades

  private save(): void {
    saveProgress(this.progress, this.storage);
  }

  private applySettings(): void {
    this.audio.setPrefs({ voice: this.progress.settings.voice, sound: this.progress.settings.sound });
    this.applyMotion();
  }

  /** Movimiento reducido efectivo: ajuste guardado o preferencia del sistema. */
  private reduceMotion(): boolean {
    const pref = this.progress.settings.reducedMotion;
    return pref === null ? prefersReducedMotion() : pref;
  }

  /** Sincroniza el ajuste de movimiento con el DOM (CSS) y la escena 3D. */
  private applyMotion(): void {
    const reduced = this.reduceMotion();
    document.body.classList.toggle('reduce-motion', reduced);
    try {
      this.stage?.setReducedMotion(reduced);
    } catch {
      // sin 3D
    }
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

  private setStageGroups(counts: readonly number[] | null): void {
    try {
      this.stage?.setGroups(counts ? { counts } : null);
    } catch {
      // sin 3D
    }
  }

  /** El nido muestra el huevo o dragón de la tabla activa. */
  private syncNest(table: number = this.activeTable): void {
    try {
      this.stage?.setTable(table);
      this.stage?.setHatched(isHatched(this.progress, table));
    } catch {
      // sin 3D
    }
    this.applyTableTheme(table);
  }

  /** Pinta variables CSS con la paleta del dragón de la tabla (fondo, acentos, filas). */
  private applyTableTheme(table: number): void {
    const info = tableInfo(table);
    const p = info.palette;
    const root = document.documentElement.style;
    root.setProperty('--table-body', hexColor(p.body));
    root.setProperty('--table-body-light', hexColor(p.bodyLight));
    root.setProperty('--table-accent', hexColor(p.accent));
    root.setProperty('--table-accent-light', hexColor(p.accentLight));
    root.setProperty('--table-belly', hexColor(p.belly));
    root.setProperty('--table-cheek', hexColor(p.cheek));
    root.setProperty('--table-egg', hexColor(p.eggShell));
  }

  /** Retrato del dragón de la tabla (o alternativa CSS si no hay WebGL). */
  private makeDragonArt(table: number, className: string): HTMLElement {
    const art = el('span', { class: className, 'aria-hidden': 'true' });
    const url = getDragonPortrait(table);
    if (url) art.append(el('img', { class: 'dragon-img', src: url, alt: '', draggable: 'false' }));
    else art.append(el('span', { class: 'dragon-fallback' }, [createIcon('sparkle', 26)]));
    return art;
  }

  /** Duración aproximada (ms) de una tanda de voz según el texto resuelto. */
  private estimateSpeech(requests: VoiceRequest[]): number {
    let chars = 0;
    for (const request of requests) {
      const line = resolveVoiceLine(request.key, request.params);
      chars += line?.text.length ?? 26;
    }
    return Math.max(1200, Math.min(6500, 520 + chars * 58));
  }

  /** Reinicia una animación CSS corta en un elemento (pop, cheer…). */
  private retriggerClass(node: HTMLElement, className: string): void {
    node.classList.remove(className);
    void node.offsetWidth;
    node.classList.add(className);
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
    if (this.reduceMotion()) return;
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

  /** Momento de racha: destello con texto sobre el panel (3 aciertos seguidos). */
  private showRachaBurst(card: HTMLElement, streak: number): void {
    const rect = card.getBoundingClientRect();
    const flash = el('div', { class: 'racha-burst', role: 'status', 'aria-live': 'polite' }, [
      el('strong', { class: 'racha-title', text: es.racha.badge }),
      el('span', { class: 'racha-line', text: es.racha.line(streak) }),
    ]);
    flash.style.left = `${rect.left + rect.width / 2}px`;
    flash.style.top = `${rect.top + Math.min(rect.height * 0.26, 140)}px`;
    document.body.append(flash);
    window.setTimeout(() => flash.remove(), 1600);
  }

  /** Reinicia una animación CSS de oscilación suave en un elemento. */
  private wobble(node: HTMLElement): void {
    if (this.reduceMotion()) return;
    node.classList.remove('is-wobble');
    void node.offsetWidth;
    node.classList.add('is-wobble');
  }

  private chipText(): string {
    switch (this.screen) {
      case 'map':
        return es.map.title;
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
    this.setStageGroups(null);
    const next = nextRecommendedTable(this.progress);
    if (next !== null) this.activeTable = next;
    this.audio.setMusic('home', this.activeTable);
    this.syncNest();
    this.updateTopbar();

    const collection = deriveCollection(this.progress);
    const allHatched = next === null;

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
      'aria-label': es.home.playAriaLabel,
    }, [
      el('span', { class: 'play-label', text: es.home.play }),
      el('span', { class: 'play-sub', text: es.home.playSub }),
    ]);
    playBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.showMap();
    });

    const badgeText =
      next !== null ? es.home.nextRecommended(next, tableInfo(next).name) : es.home.allHatched;
    const badge = el('p', { class: `home-status${allHatched ? ' is-hatched' : ''}` }, [
      el('span', { class: 'status-dot', 'aria-hidden': 'true' }),
      el('span', { text: badgeText }),
    ]);

    const dragons = collection.hatchedCount;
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

  // ------------------------------------------------------------ mapa de tablas

  private showMap(): void {
    this.resetTimers();
    this.audio.stopSpeaking();
    this.engine = null;
    this.screen = 'map';
    this.setStageMood('home');
    this.setStageGroups(null);
    const collection = deriveCollection(this.progress);
    const next = collection.nextRecommended;
    if (next !== null) this.activeTable = next;
    this.audio.setMusic('map', this.activeTable);
    this.syncNest();
    this.updateTopbar();

    const cards = RECOMMENDED_ORDER.map((table, index) => {
      const slot = deriveSlotForTable(this.progress, table);
      if (!slot) return null;
      return this.renderMapCard(slot, table === next, index + 1);
    });

    const world = el('div', {
      class: 'map-grid map-path',
      role: 'list',
      'aria-label': es.map.listAria,
    });
    world.append(this.makeMapTrail());
    for (const card of cards) if (card) world.append(card);

    const card = el('section', { class: 'card screen-map', 'aria-labelledby': 'map-title' }, [
      el('div', { class: 'card-head' }, [
        el('span', { class: 'step-pill', text: es.map.collectionPill }),
        el('span', {
          class: 'progress-pill',
          text: es.map.dragonsPill(collection.hatchedCount),
        }),
      ]),
      el('h2', { class: 'card-title', id: 'map-title', text: es.map.title }),
      el('p', { class: 'map-subtitle', text: es.map.subtitle }),
      world,
    ]);
    this.render(card);
    this.announce(es.live.mapOpen);
  }

  /** Camino ondulado de la isla (SVG procedural): vertical en vertical y en serpiente en horizontal. */
  private makeMapTrail(): HTMLElement {
    const wrap = el('div', { class: 'map-trail', 'aria-hidden': 'true' });
    const ns = 'http://www.w3.org/2000/svg';
    const makePath = (d: string, className: string): SVGPathElement => {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', className);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('vector-effect', 'non-scaling-stroke');
      return path;
    };
    // Vertical: 5 filas alternando izquierda/derecha (paradas 1–10 en orden recomendado).
    const portrait = document.createElementNS(ns, 'svg');
    portrait.setAttribute('viewBox', '0 0 200 1000');
    portrait.setAttribute('preserveAspectRatio', 'none');
    portrait.setAttribute('class', 'map-trail-svg map-trail-portrait');
    const portraitD =
      'M 44 40 C 44 170, 156 180, 156 300 C 156 420, 44 380, 44 500 C 44 620, 156 580, 156 700 C 156 820, 44 780, 44 900 C 44 940, 52 960, 70 975';
    portrait.append(
      makePath(portraitD, 'trail-shadow'),
      makePath(portraitD, 'trail-main'),
    );
    for (const [y, x] of [[100, 44], [100, 156], [300, 156], [300, 44], [500, 44], [500, 156], [700, 156], [700, 44], [900, 44], [900, 156]]) {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', String(x));
      dot.setAttribute('cy', String(y));
      dot.setAttribute('r', '8');
      dot.setAttribute('class', 'trail-dot');
      portrait.append(dot);
    }
    // Horizontal / tableta: 5 arriba + 5 abajo, serpenteando de izquierda a derecha.
    const wide = document.createElementNS(ns, 'svg');
    wide.setAttribute('viewBox', '0 0 1000 300');
    wide.setAttribute('preserveAspectRatio', 'none');
    wide.setAttribute('class', 'map-trail-svg map-trail-wide');
    const wideD =
      'M 60 80 C 170 30, 300 125, 500 78 S 840 30, 945 82 C 990 112, 985 192, 940 218 C 800 268, 650 175, 500 220 S 170 268, 60 215';
    wide.append(makePath(wideD, 'trail-shadow'), makePath(wideD, 'trail-main'));
    for (const y of [75, 225]) {
      for (const x of [100, 300, 500, 700, 900]) {
        const dot = document.createElementNS(ns, 'circle');
        dot.setAttribute('cx', String(x));
        dot.setAttribute('cy', String(y));
        dot.setAttribute('r', '16');
        dot.setAttribute('class', 'trail-dot');
        wide.append(dot);
      }
    }
    wrap.append(portrait, wide);
    return wrap;
  }

  private renderMapCard(slot: CollectionSlot, isNext: boolean, stopIndex = 1): HTMLElement {
    const info = slot.info;
    const stateText = slot.state === 'hatched' ? es.map.stateHatched : es.map.stateEgg(slot.ready);
    const masteryText = es.map.mastery(slot.mastered);
    const btn = el('button', {
      class: `map-card is-${slot.state}${isNext ? ' is-next' : ''}`,
      type: 'button',
      'data-table': String(slot.table),
      'data-recommended': isNext ? 'true' : 'false',
      'aria-label': es.map.cardAria(slot.table, info.name, stateText, masteryText, isNext),
    });
    applyEggVars(btn, info);

    if (isNext) {
      btn.append(
        el('span', { class: 'map-next-badge map-flag', 'aria-hidden': 'true' }, [
          el('span', { class: 'map-flag-pole' }),
          el('span', { class: 'map-flag-cloth' }, [
            createIcon('sparkle', 11),
            el('span', { text: es.map.flagLabel }),
          ]),
        ]),
      );
    }

    const top = el('span', { class: 'map-top' }, [
      el('span', { class: 'map-table', text: es.map.tableChip(slot.table) }),
    ]);
    const art = el('span', { class: `map-art${slot.state === 'hatched' ? ' is-idle' : ''}`, 'aria-hidden': 'true' });
    if (slot.state === 'hatched') {
      const url = getDragonPortrait(slot.table);
      if (url) {
        art.append(el('img', { class: 'map-dragon', src: url, alt: '', draggable: 'false' }));
      } else {
        art.append(el('span', { class: 'map-dragon-fallback' }, [createIcon('sparkle', 20)]));
      }
    } else {
      art.append(
        el('span', {
          class: 'egg egg-variant map-egg',
          'data-pattern': info.eggPattern,
        }),
      );
    }
    const progress = slot.state === 'hatched' ? slot.mastered : slot.ready;
    const pedestal = el('span', { class: `map-pedestal is-${slot.state}` }, [
      art,
      el(
        'span',
        { class: 'map-dots', 'aria-hidden': 'true' },
        Array.from({ length: slot.total }, (_, index) => el('i', { class: index < progress ? 'is-on' : '' })),
      ),
    ]);

    btn.append(
      top,
      pedestal,
      el('span', { class: 'map-name', text: info.name }),
      el('span', { class: 'map-state', text: stateText }),
      el('span', { class: 'map-mastery', text: masteryText }),
    );
    btn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.startSession(slot.table);
    });
    return el('div', { class: 'map-item', role: 'listitem', 'data-stop': String(stopIndex) }, [btn]);
  }

  // -------------------------------------------------------------- sesión

  startSession(table: number = this.activeTable): void {
    this.activeTable = table;
    this.engine = new SessionEngine(this.progress, table, this.rng);
    this.correctStreak = 0;
    this.buildNoteStep = 0;
    this.announce(es.live.tableStart(table));
    this.audio.setMusic('play', table);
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
    this.audio.setMusic('play', engine.table);

    const a = fact.a;
    const b = fact.b;
    const total = fact.product;
    const reduce = this.reduceMotion();
    const voiceOn = this.progress.settings.voice;
    const info = tableInfo(a);

    // Variantes del mini-cuento: cada pasada (avance u "Otra vez") usa otras.
    const playIndex = this.verPlays.get(fact.id) ?? 0;
    this.verPlays.set(fact.id, playIndex + 1);
    const plan = verStoryPlan(a, b, playIndex);
    this.setStageGroups(Array.from({ length: a }, () => 0));

    const beatLabel = el('span', { class: 'ver-beat-label', text: es.ver.beatHook });
    const dots = [0, 1, 2].map((index) =>
      el('span', { class: `ver-beat-dot${index === 0 ? ' is-active' : ''}`, 'aria-hidden': 'true' }),
    );
    const beats = el('div', { class: 'ver-beats', 'aria-hidden': 'true' }, [
      beatLabel,
      el('span', { class: 'ver-beat-dots' }, dots),
    ]);

    const mascot = el('div', { class: 'ver-mascot', 'aria-hidden': 'true' }, [
      this.makeDragonArt(a, 'ver-mascot-art'),
    ]);
    const picture = el('div', { class: 'ver-picture' });
    const turnTitle = el('strong', { class: 'ver-cuenta-title', text: es.ver.yourTurnBadge });
    const turnHint = el('span', { class: 'ver-cuenta-hint', text: es.ver.yourTurnHint });
    const turnBadge = el('div', { class: 'ver-cuenta', hidden: true }, [turnTitle, turnHint]);
    const stageBox = el('div', { class: 'ver-stage' }, [mascot, picture, turnBadge]);
    const equation = el('div', { class: 'fact-big ver-equation', 'aria-hidden': 'true', text: `${a} × ${b}` });
    const caption = el('p', { class: 'caption', 'aria-live': 'polite' });
    const story = el('div', { class: 'ver-story' }, [beats, stageBox, equation, caption]);
    story.style.setProperty('--table-body', hexColor(info.palette.body));
    story.style.setProperty('--table-accent', hexColor(info.palette.accent));
    story.style.setProperty('--table-body-light', hexColor(info.palette.bodyLight));

    const nextBtn = this.makeButton(
      'btn-primary ver-next-btn',
      es.common.next,
      () => {
        if (phase === 'array') {
          advanceFromArray();
        } else {
          this.clearTimers();
          this.audio.stopSpeaking();
          startArray();
        }
      },
      { ariaLabel: es.ver.nextAriaLabel, id: 'ver-next-btn' },
    );
    const replayBtn = this.makeButton(
      'btn-ghost btn-small ver-replay-btn',
      es.ver.again,
      () => {
        this.showVerFact();
      },
      { ariaLabel: es.ver.againAria, id: 'ver-replay-btn' },
    );
    const skipBtn = this.makeButton(
      'btn-ghost',
      es.common.skip,
      () => {
        this.audio.stopSpeaking();
        engine.skipVer();
        if (engine.phase === 'construir' && !engine.currentBuildFact) this.showQuestion();
        else this.showBuildFact();
      },
      { ariaLabel: es.common.skipAriaLabel, id: 'ver-skip-btn' },
    );

    const card = el('section', { class: 'card screen-ver', 'aria-labelledby': 'ver-title' }, [
      el('div', { class: 'card-head' }, [
        el('span', { class: 'step-pill', text: es.steps.verStep }),
        el('span', { class: 'progress-pill', text: es.ver.eggProgress(engine.verIndex + 1, engine.verFacts.length) }),
      ]),
      el('h2', { class: 'card-title', id: 'ver-title', text: es.ver.title }),
      story,
      el('div', { class: 'card-actions ver-actions' }, [replayBtn, skipBtn, nextBtn]),
    ]);

    let phase: 'hook' | 'count' | 'turn' | 'reveal' | 'array' = 'hook';
    let advanced = false;
    let activeGroups: PictureGroups | null = null;

    const setBeat = (next: typeof phase, activeDot: number, label: string): void => {
      phase = next;
      card.dataset.beat = next;
      beatLabel.textContent = label;
      dots.forEach((dot, index) => dot.classList.toggle('is-active', index === activeDot));
    };

    /** Lanza una tanda de voz y sigue cuando termina (o tras `expectedMs` si no hay voz). */
    const say = (requests: VoiceRequest[], expectedMs: number, done: () => void, leadMs = 120): void => {
      let fired = false;
      const fire = (): void => {
        if (fired) return;
        fired = true;
        done();
      };
      if (!voiceOn) {
        this.schedule(expectedMs, fire);
        return;
      }
      this.schedule(expectedMs + 4200, fire);
      this.audio.speakLines(requests, { onDone: () => this.schedule(leadMs, fire) });
    };

    const setEquation = (withTotal: boolean, bounce = false): void => {
      clear(equation);
      equation.append(el('span', { text: `${a} × ${b}` }));
      if (withTotal) {
        equation.append(
          el('span', { class: 'eq-eq', text: ' = ' }),
          el('span', { class: 'eq-total', text: String(total) }),
        );
      }
      equation.classList.remove('is-bouncing');
      if (bounce && !reduce) this.retriggerClass(equation, 'is-bouncing');
    };

    const advanceFromArray = (): void => {
      if (advanced) return;
      advanced = true;
      this.audio.stopSpeaking();
      const hasMore = engine.advanceVer();
      if (hasMore) this.showVerFact();
      else this.showBuildFact();
    };

    // 1) Gancho: el dragón de la tabla presenta el cuadro y las cajas aparecen con ritmo.
    const startHook = (): void => {
      setBeat('hook', 0, es.ver.beatHook);
      clear(picture);
      const groups = makePictureGroups(a, b, true, false);
      activeGroups = groups;
      picture.append(groups.wrap);
      const crates = Array.from(groups.wrap.querySelectorAll<HTMLElement>('.crate'));
      crates.forEach((crate) => crate.classList.add('is-waiting'));

      const hookKey = verHookKey(plan.hook);
      const requests: VoiceRequest[] = [{ key: hookKey, params: { a, b } }];
      caption.textContent = resolveVoiceLine(hookKey, { a, b })?.text ?? es.ver.groupsLine(b, a);
      setEquation(false);
      if (!reduce) this.retriggerClass(mascot, 'is-popping');
      else mascot.classList.add('is-soft');

      if (reduce) {
        crates.forEach((crate) => crate.classList.remove('is-waiting'));
      } else {
        const gap = Math.max(100, Math.min(260, 1200 / a));
        const noteEvery = Math.max(1, Math.ceil(a / 6));
        for (let g = 0; g < a; g += 1) {
          this.schedule(120 + g * gap, () => {
            const crate = crates[g];
            if (!crate) return;
            crate.classList.remove('is-waiting');
            this.retriggerClass(crate, 'is-here');
            if (g % noteEvery === 0) this.audio.sfx('xylo', { step: Math.floor(g / noteEvery), table: a });
          });
        }
      }
      const spoken = this.estimateSpeech(requests);
      const expected = voiceOn ? spoken : reduce ? 900 : Math.max(1100, Math.min(spoken, 2500));
      say(requests, expected, startCount);
    };

    // 2) Contamos juntos: los huevos caen por grupos con xilófono que sube.
    const startCount = (): void => {
      setBeat('count', 1, es.ver.beatCount);
      const groups = activeGroups ?? makePictureGroups(a, b, true, false);
      activeGroups = groups;
      const crates = Array.from(groups.wrap.querySelectorAll<HTMLElement>('.crate'));
      const countKey = verCountKey(plan.count);
      const requests: VoiceRequest[] = [{ key: countKey, params: { a, b } }];
      caption.textContent = resolveVoiceLine(countKey, { a, b })?.text ?? es.ver.groupsLine(b, a);
      if (!reduce) this.retriggerClass(mascot, 'is-cheering');
      this.audio.stopSpeaking();

      const counts = Array.from({ length: a }, () => 0);
      const gap = reduce ? 0 : Math.max(120, Math.min(340, 1300 / a));
      if (reduce) this.audio.sfx('xylo', { step: 0, table: a });
      for (let g = 0; g < a; g += 1) {
        const at = 180 + g * gap;
        this.schedule(at, () => {
          const col = groups.cols[g];
          col?.forEach((egg, index) => {
            egg.style.transitionDelay = reduce ? '0ms' : `${Math.min(110, index * 14)}ms`;
            egg.classList.remove('is-off');
          });
          counts[g] = b;
          crates[g]?.classList.add('is-filled');
          if (!reduce) {
            this.audio.sfx('xylo', { step: g, table: a });
            if (a * b <= 12) {
              for (let index = 0; index < b; index += 1) {
                this.schedule(at + index * 70 + 20, () => this.audio.sfx('xylo', { step: g * b + index, table: a }));
              }
            }
          }
          this.setStageGroups([...counts]);
        });
      }
      const fillEnd = 180 + a * gap + 420;
      const spoken = this.estimateSpeech(requests);
      const expected = voiceOn ? spoken : Math.max(1100, reduce ? 1000 : fillEnd);
      say(requests, expected, startTurn, 200);
    };

    // Pausa "¡Cuenta tú!": redoble y turno para que el niño diga el total en voz alta.
    const startTurn = (): void => {
      setBeat('turn', 1, es.ver.beatTurn);
      turnBadge.hidden = false;
      if (!reduce) this.retriggerClass(turnBadge, 'is-showing');
      if (!reduce) this.audio.sfx('drumroll');
      if (voiceOn) {
        const turnKey = verYourTurnKey(plan.count + plan.hook + playIndex);
        this.audio.speakLine(turnKey);
      }
      this.schedule(reduce ? 1500 : 1900, startReveal);
    };

    // Revelación: pop, confeti y el total en grande.
    const startReveal = (): void => {
      setBeat('reveal', 1, es.ver.beatReveal);
      turnBadge.hidden = true;
      turnBadge.classList.remove('is-showing');
      if (activeGroups) {
        const crates = Array.from(activeGroups.wrap.querySelectorAll<HTMLElement>('.crate'));
        for (let g = 0; g < a; g += 1) {
          activeGroups.cols[g]?.forEach((egg, index) => {
            egg.style.transitionDelay = reduce ? '0ms' : `${Math.min(60, index * 8)}ms`;
            egg.classList.remove('is-off');
          });
          crates[g]?.classList.add('is-filled');
        }
        if (!reduce) this.retriggerClass(activeGroups.wrap, 'is-tada');
      }
      setEquation(true, !reduce);
      const totalKey = verTotalKey(plan.total);
      const requests: VoiceRequest[] = [{ key: totalKey, params: { a, b } }];
      const totalText = resolveVoiceLine(totalKey, { a, b })?.text ?? es.ver.groupsExclaim(total);
      clear(caption);
      caption.append(es.ver.groupsLine(b, a), ' ', el('span', { class: 'exclaim', text: totalText }));
      if (!reduce) this.retriggerClass(mascot, 'is-cheering');
      this.audio.sfx('tada');
      try {
        this.stage?.cheer();
      } catch {
        // sin 3D
      }
      if (!reduce) {
        const rect = picture.getBoundingClientRect();
        this.spawnDomBurst(rect.left + rect.width / 2, rect.top + rect.height * 0.5, 28, true);
      }
      const spoken = this.estimateSpeech(requests);
      say(requests, voiceOn ? spoken : reduce ? 900 : 1800, startArray, reduce ? 450 : 550);
    };

    // 3) La cuadrícula: filas de colores que se encienden fila a fila y total con zoom.
    const startArray = (): void => {
      setBeat('array', 2, es.ver.beatArray);
      clear(picture);
      this.setStageGroups(Array.from({ length: a }, () => b));
      const grid = el('div', {
        class: 'array-grid ver-array',
        role: 'img',
        'aria-label': es.ver.arrayAria(b, a),
        style: `grid-template-columns: repeat(${b}, auto); --cols: ${b}; --rows: ${a};`,
      });
      const rowEls: HTMLElement[] = [];
      const rowEggs: HTMLElement[][] = [];
      for (let row = 0; row < a; row += 1) {
        const rowEl = el('div', { class: 'array-row' });
        const color = ARRAY_ROW_COLORS[row % ARRAY_ROW_COLORS.length];
        const eggsRow: HTMLElement[] = [];
        for (let col = 0; col < b; col += 1) {
          const egg = makeEgg('array-egg is-off', col + row);
          egg.style.setProperty('--row-color', color);
          rowEl.append(egg);
          eggsRow.push(egg);
        }
        grid.append(rowEl);
        rowEls.push(rowEl);
        rowEggs.push(eggsRow);
      }
      picture.append(grid);
      caption.textContent = es.ver.arrayLine(b, a);
      setEquation(true, false);
      equation.classList.add('is-array');
      if (!reduce) this.retriggerClass(equation, 'is-bouncing');
      if (!reduce) this.retriggerClass(mascot, 'is-cheering');

      const rowGap = Math.max(85, Math.min(200, 1100 / a));
      if (reduce) {
        this.audio.sfx('xylo', { step: 0, table: a });
        for (const eggsRow of rowEggs) {
          eggsRow.forEach((egg) => {
            egg.classList.remove('is-off');
            egg.classList.add('is-row-lit');
          });
        }
      } else {
        for (let row = 0; row < a; row += 1) {
          const at = 170 + row * rowGap;
          this.schedule(at, () => {
            rowEggs[row].forEach((egg) => {
              egg.classList.remove('is-off');
              egg.classList.add('is-row-lit');
            });
            rowEls[row]?.classList.add('is-lit');
            this.audio.sfx('xylo', { step: row + 3, table: a });
          });
        }
      }
      const requests: VoiceRequest[] = [{ key: 'array', params: { a, b } }];
      const spoken = this.estimateSpeech(requests);
      const expected = voiceOn ? spoken : Math.max(1600, reduce ? 1400 : 170 + a * rowGap + 1300);
      say(requests, expected, advanceFromArray, reduce ? 900 : 1300);
    };

    this.render(card);
    startHook();
  }

  // ------------------------------------------------------------ Construir

  /**
   * M3.6 "Reparte los huevos": un nido con todos los huevos (`a × b`) y `a`
   * cajas grandes. Tocar una caja añade el siguiente huevo (sin bloquear al
   * llegar a `b`); tocar un huevo de una caja o "Deshacer" lo devuelve al
   * nido. Al vaciarse el nido se comprueba solo: exacto → celebración con
   * ecuación; si falta o sobra → pistas suaves por caja (nunca un X rojo).
   */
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
    this.audio.setMusic('play', engine.table);

    const a = fact.a;
    const b = fact.b;
    const target = fact.product;
    const reduce = this.reduceMotion();
    let board = createBuildBoard(a);
    let solved = false;
    let hintEval: BuildEvaluation | null = null;
    let boardVersion = 0;
    this.setStageGroups([...board.counts]);

    const crateEls: HTMLElement[] = [];
    const crateAddBtns: HTMLButtonElement[] = [];
    const eggBoxes: HTMLElement[] = [];
    const crateBadges: HTMLElement[] = [];
    const crateCounts: HTMLElement[] = [];

    // ------------------------------------------------------------- nido
    const nestEggsBox = el('div', {
      class: `nest-eggs${target > 18 ? ' is-packed' : ''}`,
      'aria-hidden': 'true',
    });
    const nestEggEls: HTMLElement[] = [];
    for (let i = 0; i < target; i += 1) {
      const egg = makeEgg('nest-egg', i);
      nestEggsBox.append(egg);
      nestEggEls.push(egg);
    }
    const nestCount = el('strong', { class: 'nest-count' });
    const nestEl = el('div', { class: 'build-nest', role: 'img' }, [
      nestEggsBox,
      el('span', { class: 'nest-pill' }, [nestCount]),
    ]);

    // ------------------------------------------------------------ cajas
    const crateNodes: HTMLElement[] = [];
    for (let c = 0; c < a; c += 1) {
      const eggsBox = el('div', { class: 'build-eggs' });
      const badge = el('span', { class: 'crate-badge', 'aria-hidden': 'true' });
      const countPill = el('span', {
        class: 'crate-count',
        'aria-hidden': 'true',
        text: es.construir.crateCount(0, b),
      });
      const addBtn = el('button', {
        class: 'crate-add',
        type: 'button',
        'aria-label': es.construir.crateAria(c + 1, 0, b),
      });
      const crate = el('div', { class: 'build-crate', 'data-crate': String(c) }, [
        addBtn,
        eggsBox,
        countPill,
        badge,
      ]);
      addBtn.addEventListener('click', () => addEggAt(c));
      const wrap = el('div', { class: 'build-crate-wrap' }, [
        crate,
        el('span', { class: 'crate-name', 'aria-hidden': 'true', text: es.construir.crateName(c + 1) }),
      ]);
      crateEls.push(crate);
      crateAddBtns.push(addBtn);
      eggBoxes.push(eggsBox);
      crateBadges.push(badge);
      crateCounts.push(countPill);
      crateNodes.push(wrap);
    }
    const cratesGrid = el(
      'div',
      {
        class: `build-crates crate-grid${a >= 4 ? ' is-many' : ''}${b >= 7 ? ' is-tall' : ''}${
          a === 1 ? ' is-single' : a === 2 ? ' is-double' : ''
        }`,
      },
      crateNodes,
    );
    applyCrateCols(cratesGrid, a);

    // ------------------------------------------------------ cabecera y pie
    const factBig = el('span', { class: 'fact-big', 'aria-hidden': 'true', text: `${a} × ${b} = ?` });
    const goal = el('p', { class: 'instruction', text: es.construir.goal(a, b) });
    const feedback = el('p', { class: 'build-feedback', role: 'status', 'aria-live': 'polite' });
    const undoBtn = this.makeButton('btn-ghost build-undo', es.construir.undo, () => onUndo(), {
      ariaLabel: es.construir.undoAria,
      tapSound: false,
    });
    undoBtn.prepend(createIcon('replay', 18));
    undoBtn.disabled = true;

    const card = el('section', { class: 'card screen-construir', 'aria-labelledby': 'construir-title' }, [
      el('div', { class: 'card-head' }, [
        el('span', { class: 'step-pill', text: es.steps.construirStep }),
        el('span', {
          class: 'progress-pill',
          text: es.construir.eggProgress(engine.buildIndex + 1, engine.buildFacts.length),
        }),
      ]),
      el('h2', { class: 'card-title', id: 'construir-title', text: es.construir.title }),
      el('div', { class: 'target-row', role: 'group', 'aria-label': es.construir.goalAria(a, b) }, [factBig, goal]),
      nestEl,
      cratesGrid,
      el('div', { class: 'build-footer' }, [feedback, el('div', { class: 'build-actions' }, [undoBtn])]),
    ]);

    // ------------------------------------------------------------- lógica UI
    const hintRequest = (hint: BuildHint): VoiceRequest => {
      switch (hint.kind) {
        case 'short':
          return { key: 'build.hintShort', params: { crate: hint.crate, n: hint.n } };
        case 'over':
          return { key: 'build.hintOver', params: { crate: hint.crate, n: hint.n } };
        case 'anyShort':
          return { key: 'build.hintAnyShort' };
        case 'anyOver':
          return { key: 'build.hintAnyOver' };
        case 'returnEgg':
          return { key: 'build.returnEgg' };
      }
    };

    const hintText = (hint: BuildHint): string => {
      switch (hint.kind) {
        case 'short':
          return es.construir.hintShort(hint.crate, hint.n);
        case 'over':
          return es.construir.hintOver(hint.crate, hint.n);
        case 'anyShort':
          return es.construir.hintAnyShort;
        case 'anyOver':
          return es.construir.hintAnyOver;
        case 'returnEgg':
          return es.construir.returnEgg;
      }
    };

    const refresh = (): void => {
      const evaluation = evaluateBuild(board.counts, b);
      const nestLeft = evaluation.nestLeft;
      const hintActive = hintEval !== null;

      nestEl.setAttribute('aria-label', es.construir.nestAria(nestLeft));
      nestCount.textContent = nestLeft === 0 ? es.construir.nestEmpty : es.construir.nestRemaining(nestLeft);
      nestEl.classList.toggle('is-empty', nestLeft === 0);
      for (let i = 0; i < nestEggEls.length; i += 1) {
        nestEggEls[i].classList.toggle('is-gone', i >= nestLeft);
      }

      for (let c = 0; c < a; c += 1) {
        const crateEval = evaluation.crates[c];
        const n = crateEval.count;
        const box = eggBoxes[c];
        clear(box);
        for (let i = 0; i < n; i += 1) {
          const eggBtn = el('button', {
            class: 'build-egg',
            type: 'button',
            'aria-label': es.construir.eggAria(c + 1, i + 1),
            disabled: solved,
          });
          eggBtn.append(makeEgg('build-egg-face', i + c));
          eggBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            removeEggAt(c);
          });
          box.append(eggBtn);
        }
        crateAddBtns[c].setAttribute('aria-label', es.construir.crateAria(c + 1, n, b));
        crateAddBtns[c].disabled = solved || nestLeft === 0 || n >= MAX_EGGS_PER_CRATE;
        crateCounts[c].textContent = es.construir.crateCount(n, b);

        const crateEl = crateEls[c];
        const badge = crateBadges[c];
        crateEl.classList.toggle('is-ready', crateEval.kind === 'exact');
        crateEl.classList.toggle('is-short', hintActive && crateEval.kind === 'short');
        crateEl.classList.toggle('is-over', hintActive && crateEval.kind === 'over');
        if (hintActive && crateEval.kind === 'short') {
          badge.textContent = es.construir.shortBadge(crateEval.missing);
          badge.className = 'crate-badge is-short';
        } else if (hintActive && crateEval.kind === 'over') {
          badge.textContent = es.construir.overBadge(crateEval.extra);
          badge.className = 'crate-badge is-over';
        } else if (crateEval.kind === 'exact') {
          badge.textContent = es.construir.crateReadyBadge;
          badge.className = 'crate-badge is-ready';
        } else {
          badge.textContent = '';
          badge.className = 'crate-badge';
        }
      }

      undoBtn.disabled = solved || !canUndo(board);
      if (!solved && !hintActive) {
        feedback.textContent = nestLeft > 0 ? es.construir.remaining(nestLeft) : es.construir.allGood;
        feedback.className = 'build-feedback';
      }
      this.setStageGroups([...board.counts]);
    };

    /** Huevo que vuela en arco entre el nido y una caja (sin movimiento si reduce-motion). */
    const hopEgg = (fromEl: HTMLElement | null, toEl: HTMLElement | null, tone: number, reverse = false): void => {
      if (reduce) return;
      const fromRect = (fromEl ?? nestEl).getBoundingClientRect();
      const toRect = (toEl ?? nestEl).getBoundingClientRect();
      if (fromRect.width === 0 || toRect.width === 0) return;
      const sx = fromRect.left + fromRect.width / 2;
      const sy = fromRect.top + fromRect.height / 2;
      const tx = toRect.left + toRect.width / 2;
      const ty = toRect.top + toRect.height / 2;
      const ghost = el('span', { class: 'build-hop', 'aria-hidden': 'true' }, [makeEgg('', tone)]);
      ghost.style.left = `${sx - 16}px`;
      ghost.style.top = `${sy - 16}px`;
      document.body.append(ghost);
      if (typeof ghost.animate !== 'function') {
        ghost.remove();
        return;
      }
      const dx = tx - sx;
      const dy = ty - sy;
      const lift = reverse ? 42 : 58;
      const anim = ghost.animate(
        [
          { transform: 'translate(0px, 0px) scale(0.7)', opacity: 0.85 },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - lift}px) scale(1.16)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${dx}px, ${dy}px) scale(0.72)`, opacity: 0.85 },
        ],
        { duration: reverse ? 300 : 360, easing: 'cubic-bezier(0.25, 0.7, 0.3, 1)' },
      );
      const remove = (): void => ghost.remove();
      if (typeof anim.addEventListener === 'function') {
        anim.addEventListener('finish', remove, { once: true });
        anim.addEventListener('cancel', remove, { once: true });
      }
      window.setTimeout(remove, 800);
    };

    const onSuccess = (): void => {
      if (solved) return;
      solved = true;
      hintEval = null;
      refresh();
      card.classList.add('is-solved');
      factBig.textContent = `${a} × ${b} = ${target}`;
      this.retriggerClass(factBig, 'is-reveal');
      feedback.textContent = es.construir.success(b, a);
      feedback.className = 'build-feedback is-success';
      this.audio.sfx('chime');
      this.audio.sfx('sparkle');
      try {
        this.stage?.cheer();
      } catch {
        // sin 3D
      }
      if (!reduce) {
        const rect = card.getBoundingClientRect();
        this.spawnDomBurst(rect.left + rect.width / 2, rect.top + rect.height * 0.32, 24, true);
      }
      this.audio.speakLine('build.success', { a, b });
      this.resetTimers();
      this.schedule(reduce ? 1200 : 1650, () => {
        const hasMore = engine.completeBuild();
        if (hasMore) this.showBuildFact();
        else this.showQuestion();
      });
    };

    const showHints = (evaluation: BuildEvaluation): void => {
      const hints = buildHints(evaluation);
      if (hints.length === 0) {
        onSuccess();
        return;
      }
      hintEval = evaluation;
      refresh();
      feedback.textContent = hints.map(hintText).join(' ');
      feedback.className = 'build-feedback is-warn';
      this.wobble(feedback);
      this.audio.sfx('retry');
      try {
        this.stage?.comfort();
      } catch {
        // sin 3D
      }
      this.audio.speakLines(hints.map(hintRequest));
    };

    /** Cuando el nido se vacía, espera un instante y comprueba el reparto. */
    const scheduleAutoCheck = (): void => {
      const version = boardVersion;
      this.schedule(reduce ? 360 : 640, () => {
        if (solved || version !== boardVersion) return;
        if (eggsInNest(board, b) > 0) return;
        const evaluation = evaluateBuild(board.counts, b);
        if (evaluation.exact) onSuccess();
        else showHints(evaluation);
      });
    };

    const addEggAt = (c: number): void => {
      if (solved) return;
      const before = board;
      const next = addEgg(before, c, b);
      if (next === before) return;
      const nestBefore = eggsInNest(before, b);
      const step = Math.min(11, this.buildNoteStep);
      this.buildNoteStep += 1;
      const tone = placedEggs(before) % 4;
      const becameReady = before.counts[c] < b && (next.counts[c] ?? 0) === b;
      board = next;
      boardVersion += 1;
      hintEval = null;
      refresh();
      this.retriggerClass(crateEls[c], 'is-bump');
      this.audio.unlock();
      this.audio.sfx('plop');
      this.audio.sfx('xylo', { step, table: engine.table });
      if (!reduce) {
        const leaving = nestEggEls[Math.max(0, Math.min(nestBefore - 1, nestEggEls.length - 1))] ?? null;
        hopEgg(leaving, crateEls[c], tone);
      }
      const nestLeft = eggsInNest(board, b);
      if (becameReady) {
        this.audio.sfx('sparkle');
        if (!reduce) {
          const rect = crateEls[c].getBoundingClientRect();
          this.spawnDomBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, 8);
        }
        // Si el nido acaba de vaciarse, la voz de éxito/pista ya lo cuenta.
        if (nestLeft > 0) this.audio.speakLine('build.crateReady');
      }
      if (nestLeft === 0) scheduleAutoCheck();
    };

    const removeEggAt = (c: number): void => {
      if (solved) return;
      const next = removeEgg(board, c);
      if (next === board) return;
      board = next;
      boardVersion += 1;
      hintEval = null;
      refresh();
      this.audio.unlock();
      this.audio.sfx('pop');
      if (!reduce) {
        const returned = eggsInNest(board, b);
        const targetEgg = nestEggEls[Math.min(returned, nestEggEls.length - 1)] ?? nestEl;
        hopEgg(crateEls[c], targetEgg, returned % 4, true);
      }
      crateAddBtns[c]?.focus({ preventScroll: true });
    };

    const onUndo = (): void => {
      if (solved || !canUndo(board)) return;
      const lastCrate = board.history[board.history.length - 1];
      board = undoLastEgg(board);
      boardVersion += 1;
      hintEval = null;
      refresh();
      this.audio.unlock();
      this.audio.sfx('pop');
      if (!reduce && lastCrate !== undefined) {
        const returned = eggsInNest(board, b);
        const targetEgg = nestEggEls[Math.min(returned, nestEggEls.length - 1)] ?? nestEl;
        hopEgg(crateEls[lastCrate] ?? null, targetEgg, returned % 4, true);
      }
    };

    // ----------------------------------------------------------- montaje
    this.render(card);
    refresh();
    // Primer reto de la sesión: instrucción de la mecánica nueva (tocar caja /
    // devolver huevo). Retos siguientes: "Pon N huevos en cada caja".
    if (engine.buildIndex === 0) this.audio.speakLine('build.howto');
    else this.audio.speakLine('build.instruction', { a, b });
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
    this.audio.setMusic('play', engine.table);
    this.setStageGroups(null);

    const a = fact.a;
    const b = fact.b;
    const total = fact.product;
    const options = makeOptions(fact, engine.rng);
    const questionNumber = engine.questionNumber;
    let locked = false;

    const equation = el('div', { class: 'equation', text: es.dominar.equation(b, a) });
    const listenBtn = el('button', {
      class: 'btn btn-listen',
      type: 'button',
      'aria-label': es.dominar.listenAriaLabel,
    }, [createIcon('speaker', 22), el('span', { text: es.common.listen })]);
    listenBtn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.sfx('tap');
      this.audio.speakLine('question', { a, b });
    });

    const feedback = el('p', { class: 'dominate-feedback', role: 'status', 'aria-live': 'polite' });
    const hintArea = el('div', { class: 'hint-area' });
    const grid = el('div', { class: 'answer-grid', role: 'group', 'aria-label': es.dominar.questionAria(b, a) });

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
      const retryKey = this.retryIndex % 2 === 0 ? 'retry.tryAgain' : 'retry.1';
      if (withRetry) this.retryIndex += 1;
      const lead: VoiceRequest[] = withRetry
        ? [{ key: retryKey }, ...(level >= 2 ? [{ key: 'dragon.oops' as const }] : [])]
        : [];

      if (level === 1) {
        const groups = makePictureGroups(a, b, false, true);
        groups.wrap.classList.add('hint-groups');
        hintArea.append(groups.wrap, el('p', { class: 'hint-caption', text: es.dominar.hint1(b, a) }));
        this.audio.speakLines([
          ...lead,
          { key: 'hint.groups', params: { a, b } },
        ]);
        return;
      }

      const groups = makePictureGroups(a, b, false, true);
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
        hintArea.append(el('p', { class: 'hint-equation', text: es.dominar.hint3(b, a) }));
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
        this.audio.speakLine('hint.count', { a, b });
      });

      const hintLine: VoiceRequest =
        level >= 3
          ? { key: 'hint.solution', params: { a, b } }
          : { key: 'hint.count', params: { a, b } };
      startCount([...lead, hintLine]);
    };

    const onAnswer = (value: number, btn: HTMLButtonElement): void => {
      if (locked || btn.disabled) return;
      const result = engine.answer(value);
      this.save();
      if (result.correct) {
        locked = true;
        this.audio.stopSpeaking();
        const previousStreak = this.correctStreak;
        this.correctStreak = nextRacha(previousStreak, true);
        const racha = isRachaMoment(previousStreak, true);
        this.audio.sfx('chime');
        try {
          this.stage?.cheer();
        } catch {
          // sin 3D
        }
        answerBtns.forEach((other) => {
          other.disabled = true;
        });
        btn.classList.add('is-correct');
        btn.classList.remove('is-hint-correct', 'is-dimmed');
        const rect = btn.getBoundingClientRect();
        this.spawnDomBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, racha ? 22 : 12, racha);
        feedback.textContent = es.dominar.correct;
        feedback.className = 'dominate-feedback is-correct';
        let delay = 1150;
        if (racha) {
          delay = 1700;
          this.audio.sfx('racha');
          const rachaKey = RACHA_KEYS[this.rachaIndex % RACHA_KEYS.length];
          this.rachaIndex += 1;
          feedback.textContent = es.racha.line(this.correctStreak);
          this.showRachaBurst(card, this.correctStreak);
          this.announce(es.racha.aria(this.correctStreak));
          this.audio.speakLine(rachaKey);
        } else {
          const praiseKey = PRAISE_KEYS[this.praiseIndex % PRAISE_KEYS.length];
          this.praiseIndex += 1;
          this.audio.speakLine(praiseKey);
        }
        this.resetTimers();
        this.schedule(delay, () => {
          const next = engine.nextQuestion();
          if (next) this.showQuestion();
          else this.finishSession();
        });
        return;
      }
      this.correctStreak = 0;
      btn.disabled = true;
      btn.classList.remove('is-hint-correct');
      btn.classList.add('is-dimmed');
      feedback.textContent = es.dominar.retry;
      feedback.className = 'dominate-feedback is-retry';
      this.wobble(feedback);
      this.audio.sfx('retry');
      try {
        this.stage?.comfort();
      } catch {
        // sin 3D
      }
      renderHint(result.hintLevel, true);
    };

    this.render(card);
    this.audio.speakLine('question', { a, b });
  }

  /** Cuenta los huevos de la pista con voz y resaltado suave (rápido si hay muchos). */
  private runCountAnimation(groups: HTMLElement, counter: HTMLElement, total: number): void {
    this.clearTimers();
    const eggs = Array.from(groups.querySelectorAll<HTMLElement>('.picture-egg'));
    eggs.forEach((egg) => egg.classList.remove('is-counted', 'is-current'));
    groups.classList.add('is-counting');
    groups.classList.remove('is-done');

    if (this.reduceMotion()) {
      eggs.forEach((egg) => egg.classList.add('is-counted'));
      groups.classList.remove('is-counting');
      groups.classList.add('is-done');
      counter.textContent = String(total);
      return;
    }

    let index = 0;
    const stepMs = total > 40 ? 80 : total > 20 ? 120 : 225;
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
    this.setStageGroups(null);
    this.audio.setMusic('off');
    const table = this.activeTable;
    const info = tableInfo(table);
    const reduce = this.reduceMotion();
    try {
      this.stage?.setTable(table);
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
    const cardReward = el('div', { class: 'hatch-card', 'aria-label': es.hatch.cardTitle(info.name) }, [
      el('div', { class: 'hatch-card-art' }, [this.makeDragonArt(table, 'hatch-card-dragon')]),
      el('div', { class: 'hatch-card-copy' }, [
        el('span', { class: 'hatch-card-badge' }, [
          createIcon('sparkle', 14),
          el('span', { text: es.hatch.cardBadge }),
        ]),
        el('strong', { class: 'hatch-card-name', text: es.hatch.cardTitle(info.name) }),
        el('span', { class: 'hatch-card-power-label', text: es.hatch.cardPowerLabel }),
        el('span', { class: 'hatch-card-power', text: info.power }),
        el('span', { class: 'hatch-card-hint', text: es.hatch.cardHint }),
      ]),
    ]);
    const heading = el('div', { class: 'hatch-heading', hidden: true }, [badge, title, body, cardReward]);
    const waiting = el('p', { class: 'hatch-waiting', text: es.hatch.waiting });
    const toNursery = this.makeButton('btn-primary', es.hatch.toNursery, () => this.showNursery(), {
      id: 'hatch-nursery',
    });
    const playAgain = this.makeButton('btn-secondary', es.hatch.playAgain, () => this.startSession(table), {
      id: 'hatch-again',
    });
    const chooseTable = this.makeButton('btn-ghost', es.hatch.chooseTable, () => this.showMap(), {
      id: 'hatch-map',
    });
    const actions = el('div', { class: 'stack-actions hatch-actions', hidden: true }, [
      toNursery,
      playAgain,
      chooseTable,
    ]);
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
        this.audio.speakLines([
          { key: 'hatch', params: { table } },
          { key: 'hatch.card' },
        ]);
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
    this.setStageGroups(null);
    this.syncNest();

    const table = this.activeTable;
    const info = tableInfo(table);
    this.audio.setMusic('home', table);
    const ready = countReady((fact) => boxOf(this.progress, fact), table);
    const mastered = countMastered((fact) => boxOf(this.progress, fact), table);
    const hatched = isHatched(this.progress, table);
    const next = nextRecommendedTable(this.progress);

    const highfiveIndex = this.highfiveIndex % HIGHFIVE_KEYS.length;
    this.highfiveIndex += 1;
    const highfiveKey = HIGHFIVE_KEYS[highfiveIndex];

    this.audio.sfx('complete');
    this.schedule(650, () => this.audio.sfx('highfive'));
    this.audio.speakLines([{ key: highfiveKey }, { key: 'summary.complete' }]);
    try {
      this.stage?.burst('sparkle');
    } catch {
      // sin 3D
    }
    if (!this.reduceMotion()) {
      const wide = window.innerWidth;
      this.spawnDomBurst(wide * 0.5, window.innerHeight * 0.32, 26, true);
    }

    const highfive = el('div', { class: 'summary-highfive', role: 'img', 'aria-label': es.resumen.highfiveAria(info.name) }, [
      this.makeDragonArt(table, 'highfive-dragon'),
      el('div', { class: 'highfive-bubble' }, [
        el('strong', { class: 'highfive-title', text: es.resumen.highfiveTitle }),
        el('span', { class: 'highfive-line', text: es.resumen.highfive[highfiveIndex] }),
      ]),
      el('span', { class: 'highfive-hand', 'aria-hidden': 'true' }, [createIcon('sparkle', 22)]),
    ]);

    let primary: HTMLButtonElement;
    if (next !== null && next !== table) {
      primary = this.makeButton(
        'btn-primary',
        es.resumen.nextRecommended(next, tableInfo(next).name),
        () => this.startSession(next),
        { id: 'summary-next', ariaLabel: es.resumen.nextRecommendedAria(next) },
      );
    } else {
      primary = this.makeButton(
        'btn-primary',
        es.resumen.replayTable(table),
        () => this.startSession(table),
        { id: 'summary-replay' },
      );
    }
    const chooseTable = this.makeButton('btn-secondary', es.resumen.chooseTable, () => this.showMap(), {
      id: 'summary-map',
    });
    const backHome = this.makeButton('btn-ghost', es.resumen.backHome, () => this.showHome(), {
      id: 'summary-home',
      ariaLabel: es.nursery.backHomeAria,
    });

    const card = el('section', { class: 'card screen-resumen', 'aria-labelledby': 'resumen-title' }, [
      el('span', { class: 'summary-badge', 'aria-hidden': 'true' }, [createIcon('sparkle', 22)]),
      el('h2', { class: 'card-title', id: 'resumen-title', text: es.resumen.title }),
      highfive,
      el('p', { class: 'summary-table', text: es.resumen.tableDone(table, info.name) }),
      el('p', { class: 'hatch-body', text: es.resumen.body }),
      el('div', { class: 'stat-row' }, [
        el('span', { class: 'stat-chip is-sun', text: es.resumen.ready(ready) }),
        el('span', { class: 'stat-chip', text: es.resumen.mastered(mastered) }),
      ]),
      el('p', { class: 'summary-hint', text: hatched ? es.resumen.hintHatched : es.resumen.hintNotHatched }),
      el('div', { class: 'stack-actions summary-actions' }, [primary, chooseTable, backHome]),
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
    this.setStageGroups(null);
    this.audio.setMusic('home', this.activeTable);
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

    const chooseBtn = this.makeButton('btn-primary', es.nursery.chooseTable, () => this.showMap(), {
      ariaLabel: es.nursery.chooseTableAria,
      id: 'nursery-choose-btn',
    });
    chooseBtn.prepend(createIcon('egg', 20));
    chooseBtn.classList.add('btn-with-icon');
    const backBtn = this.makeButton('btn-secondary', es.nursery.backHome, () => this.showHome(), {
      ariaLabel: es.nursery.backHomeAria,
      id: 'nursery-home-btn',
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
      el('div', { class: 'nursery-actions' }, [chooseBtn, backBtn]),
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

  /** Una ranura de la colección (huevo por nacer o dragón ya nacido). */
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
    } else {
      btn.setAttribute('aria-label', es.nursery.slotAriaEgg(slot.info.name, slot.table, slot.ready));
    }

    const top = el('span', { class: 'slot-top' }, [
      el('span', { class: 'slot-table', text: es.nursery.slotTable(slot.table) }),
    ]);
    const art = el('span', { class: 'slot-art', 'aria-hidden': 'true' });
    let stateLine: string;

    if (slot.state === 'hatched') {
      const url = getDragonPortrait(slot.table);
      if (url) {
        art.append(el('img', { class: 'slot-dragon is-idle', src: url, alt: '', draggable: 'false' }));
      } else {
        art.append(el('span', { class: 'slot-dragon-fallback' }, [createIcon('sparkle', 30)]));
      }
      art.append(el('span', { class: 'slot-sticker' }, [createIcon('sparkle', 12)]));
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
    } else {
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
    }

    btn.append(
      top,
      art,
      el('span', { class: 'slot-name', text: slot.info.name }),
      el('span', { class: `slot-power${slot.state === 'hatched' ? '' : ' is-hidden'}`, text: slot.info.power }),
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
    else this.audio.sfx('pop');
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

    // Carta coleccionable del dragón: nombre + poder de su tabla.
    const dragonCard = el('div', { class: `dragon-card-panel is-${slot.state}`, 'aria-label': es.nursery.cardAria(slot.info.name) }, [
      el('div', { class: 'dragon-card-head' }, [
        el('span', { class: 'dragon-card-badge' }, [
          createIcon('sparkle', 14),
          el('span', { text: slot.state === 'hatched' ? es.nursery.cardBadge : es.nursery.cardLabel }),
        ]),
        el('span', { class: 'dragon-card-table', text: es.nursery.slotTable(slot.table) }),
      ]),
      el('div', { class: 'dragon-card-body' }, [
        el('strong', { class: 'dragon-card-name', text: slot.info.name }),
        el('span', { class: 'dragon-card-power-label', text: es.nursery.powerLabel }),
        el('span', { class: 'dragon-card-power', text: slot.info.power }),
      ]),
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
    } else {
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
    }

    const playBtn = this.makeButton(
      'btn-primary',
      es.nursery.playTable,
      () => {
        this.closeSlotModal(false);
        this.startSession(slot.table);
      },
      {
        id: 'slot-play-btn',
        ariaLabel: es.nursery.playTableAria(slot.info.name, slot.table),
      },
    );

    // Tabla del dragón para repasar en familia: disponible en las 10 tablas.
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

    modal.append(
      head,
      stageBox,
      copy,
      dragonCard,
      statusRow,
      el('div', { class: 'slot-actions' }, [playBtn, tableBtn]),
      tablePanel,
    );

    const footerClose = el('button', {
      class: 'btn btn-secondary',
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
    const mode = slot.state === 'hatched' ? 'dragon' : 'egg';
    const showcase = createShowcase(canvas, { table: slot.table, mode, reducedMotion: this.reduceMotion() });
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
    this.audio.setMusicPaused(true);
    this.renderSettings('voice-switch');
    this.announce(es.live.settingsOpen);
  }

  private closeSettings(announce = true): void {
    if (!this.modalOpen || this.modalKind !== 'settings') return;
    this.audio.stopSpeaking();
    this.audio.setMusicPaused(false);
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
      const on = key === 'reducedMotion' ? this.reduceMotion() : this.progress.settings[key];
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
      this.audio.stopSpeaking();
      this.audio.setMusicPaused(true);
      this.audio.speakLine('settings.preview', undefined, {
        onDone: () => {
          if (this.modalOpen && this.modalKind === 'settings') this.audio.setMusicPaused(true);
          else this.audio.setMusicPaused(false);
        },
      });
    });

    modal.append(
      makeSwitch('voice', es.settings.voice, es.settings.voiceHint),
      makeSwitch('sound', es.settings.sound, es.settings.soundHint),
      makeSwitch('reducedMotion', es.settings.motion, es.settings.motionHint),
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
    if (key === 'reducedMotion') {
      const next = !this.reduceMotion();
      setSetting(this.progress, 'reducedMotion', next);
      this.save();
      this.applySettings();
      this.announce(next ? es.settings.motionOnConfirm : es.settings.motionOffConfirm);
      this.renderSettings('reducedMotion-switch');
      return;
    }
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
    this.engine = null;
    this.activeTable = nextRecommendedTable(this.progress) ?? 3;
    this.applySettings();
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
