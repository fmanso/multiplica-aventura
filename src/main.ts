import './style.css';
import { es } from './i18n/es';
import { createStage } from './scene/stage';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`No se encontró el elemento #${id}`);
  }
  return element as T;
}

/** Vuelca los textos de `i18n/es.ts` en el DOM (única fuente de textos visibles). */
function applyTexts(): void {
  document.title = es.meta.title;
  const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (description) description.content = es.meta.description;

  byId('game-title').textContent = es.home.title;
  byId('tagline').textContent = es.home.tagline;
  byId('fallback-note').textContent = es.webglFallback;

  const playBtn = byId<HTMLButtonElement>('play-btn');
  playBtn.textContent = es.home.play;
  playBtn.setAttribute('aria-label', es.home.playAriaLabel);

  byId('soon-title').textContent = es.soon.title;
  byId('soon-text').textContent = es.soon.text;

  const backBtn = byId<HTMLButtonElement>('back-btn');
  backBtn.textContent = es.soon.back;
  backBtn.setAttribute('aria-label', es.soon.backAriaLabel);
}

function setupUi(stage: ReturnType<typeof createStage>): void {
  const ui = byId('ui');
  const playBtn = byId<HTMLButtonElement>('play-btn');
  const backBtn = byId<HTMLButtonElement>('back-btn');
  const homeActions = byId('home-actions');
  const soonPanel = byId('soon-panel');

  let soonOpen = false;

  const setSoonOpen = (open: boolean, moveFocus = true): void => {
    soonOpen = open;
    homeActions.hidden = open;
    soonPanel.hidden = !open;
    playBtn.setAttribute('aria-expanded', String(open));
    ui.classList.toggle('is-soon', open);

    if (moveFocus) {
      if (open) {
        soonPanel.focus({ preventScroll: true });
      } else {
        playBtn.focus({ preventScroll: true });
      }
    }
  };

  playBtn.addEventListener('click', () => {
    stage?.celebrate();
    setSoonOpen(true);
  });

  backBtn.addEventListener('click', () => {
    setSoonOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && soonOpen) {
      setSoonOpen(false);
    }
  });
}

function setupStage(): ReturnType<typeof createStage> {
  const canvas = byId<HTMLCanvasElement>('stage');
  const stage = createStage(canvas);

  if (!stage) {
    document.body.classList.add('no-webgl');
    const fallbackNote = byId('fallback-note');
    fallbackNote.hidden = false;
    return null;
  }

  return stage;
}

function boot(): void {
  applyTexts();
  const stage = setupStage();
  setupUi(stage);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
