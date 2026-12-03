// The live page: draws the project the local service is watching.

import type { SiteState } from '../core/server';
import { ARCHETYPES } from '../site/arch';
import { Site } from '../site/site';
import { blit, startLoop } from '../ui/loop';
import { WindowCamera } from '../ui/window-camera';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

// The floating window asks for a bare page it can lay over the desktop.
if (new URLSearchParams(location.search).get('view') === 'window') {
  document.body.dataset.view = 'window';
}

const site = new Site();
const canvas = el<HTMLCanvasElement>('view');
const camera = document.body.dataset.view === 'window' ? new WindowCamera(canvas) : null;

let lastFocus: ReturnType<Site['focus']> = null;

function draw(frame: ImageData): void {
  const focus = camera && site.focus();
  if (focus) {
    if (!lastFocus || focus.completedFloors > lastFocus.completedFloors || focus.crackRevision > lastFocus.crackRevision) {
      camera.overview();
    }
    lastFocus = focus;
    camera.draw(frame, focus);
  } else {
    blit(canvas, frame);
  }
}

// The native drag overlay forwards a stationary release in viewport coordinates.
window.addEventListener('message', (event) => {
  if (event.source !== window.parent || window.parent === window) return;
  const { type, x, y } = event.data ?? {};
  if (type === 'codecrane:click' && Number.isFinite(x) && Number.isFinite(y)) camera?.click(x, y);
});
window.addEventListener('codecrane:click', (event) => {
  const { x, y } = (event as CustomEvent<{ x: number; y: number }>).detail;
  camera?.click(x, y);
});

/** A window that frames this page cannot look inside it, so say when a frame is up. */
function announce(): void {
  if (window.parent !== window) window.parent.postMessage('codecrane:drawn', '*');
}
let ready = false;

function apply(state: SiteState): void {
  site.archetype = state.archetype;
  site.seed = state.seed;
  site.style = state.style;
  site.agentActive = state.agentActive;
  site.setMetrics(state.metrics);
  // The code that already exists is already built. Only later changes animate.
  if (!ready) {
    site.settle();
    ready = true;
    // Draw now instead of waiting for the next animation tick, which a background window may delay.
    draw(site.render(undefined, !!camera));
    announce();
  }
  document.title = `${state.name} — CodeCrane`;
  el('name').textContent = state.name;
  const failing = state.metrics.failingTests;
  el('facts').textContent =
    `${state.loc.toLocaleString('en-US')} lines · ${state.files} files · ` +
    ARCHETYPES[state.archetype].label.toLowerCase() +
    (failing > 0 ? ` · ${failing} failing test${failing === 1 ? '' : 's'}` : '') +
    (state.agentActive ? ' · agent at work' : '');
  el('caption').dataset.agent = String(state.agentActive);
  el('facts').title = state.reason ?? (state.chosen ? '' : 'Building type guessed from project size');
}

const source = new EventSource('/events');
source.onmessage = (e) => {
  el('caption').dataset.link = 'up';
  apply(JSON.parse(e.data) as SiteState);
};
// EventSource reconnects by itself; this only tells the user it is trying.
source.onerror = () => {
  el('caption').dataset.link = 'down';
};

startLoop({
  site: () => site,
  trackCamera: !!camera,
  onFrame: (frame) => {
    if (!ready) return;
    draw(frame);
    el('caption').dataset.busy = String(site.busy);
    announce();
  },
});
