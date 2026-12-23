/** Iconos SVG propios, sin recursos externos. */

export type IconName =
  | 'gear'
  | 'speaker'
  | 'speakerOff'
  | 'home'
  | 'lock'
  | 'egg'
  | 'sparkle'
  | 'close'
  | 'replay'
  | 'check'
  | 'back';

const PATHS: Record<IconName, string> = {
  gear:
    '<circle cx="12" cy="12" r="3.4"/><path d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.8 1.8M16.8 16.8l1.8 1.8M18.6 5.4l-1.8 1.8M7.2 16.8l-1.8 1.8"/>',
  speaker:
    '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="currentColor" stroke-linejoin="round"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6M17.9 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  speakerOff:
    '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="currentColor" stroke-linejoin="round"/><path d="M15.8 9.6l5 4.8M20.8 9.6l-5 4.8"/>',
  home: '<path d="M3.8 11.6L12 4.4l8.2 7.2"/><path d="M6.3 10.4v9.2h11.4v-9.2"/><path d="M9.8 19.6v-5h4.4v5"/>',
  lock: '<rect x="5.4" y="10.4" width="13.2" height="9.6" rx="2.6"/><path d="M8.4 10.4V8a3.6 3.6 0 0 1 7.2 0v2.4"/>',
  egg: '<path d="M12 3.4c3.6 0 6.5 5 6.5 9.3a6.5 6.5 0 0 1-13 0c0-4.3 2.9-9.3 6.5-9.3z"/>',
  sparkle:
    '<path d="M11 3.2l1.8 4.9 4.9 1.9-4.9 1.9L11 16.8l-1.8-4.9L4.3 10l4.9-1.9z" fill="currentColor" stroke="none"/><path d="M18.6 14.8l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" fill="currentColor" stroke="none"/>',
  close: '<path d="M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8"/>',
  replay: '<path d="M4.2 12a7.8 7.8 0 1 0 2.5-5.7"/><path d="M4 4.6v4h4"/>',
  check: '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
  back: '<path d="M19 12H5.4M11.2 6l-6 6 6 6"/>',
};

export function createIcon(name: IconName, size = 24): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('icon');
  svg.innerHTML = PATHS[name];
  return svg;
}
