import './style.css';
import { es } from './i18n/es';
import { createAudio } from './audio/audio';
import { createStage } from './scene/stage';
import { createApp } from './ui/app';

function setupStage(): ReturnType<typeof createStage> {
  const canvas = document.getElementById('stage');
  if (!(canvas instanceof HTMLCanvasElement)) return null;
  const stage = createStage(canvas);
  if (!stage) document.body.classList.add('no-webgl');
  return stage;
}

/** Registra el service worker solo en la build de producción (PWA/offline). */
function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL || '/';
  const register = (): void => {
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {
      // Sin service worker (p. ej. navegación privada) el juego funciona igual.
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

function boot(): void {
  document.title = es.meta.title;
  const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (description) description.content = es.meta.description;

  const stage = setupStage();
  const audio = createAudio({ sound: true, voice: true });
  createApp({ stage, audio });
  registerServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
