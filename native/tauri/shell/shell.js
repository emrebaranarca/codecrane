// The window's own page. It frames the CodeCrane page, which gets no access
// to the window, and relays the two things the user can do: drag and right-click.

const { invoke } = window.__TAURI__.core;
const page = document.getElementById('page');
const grab = document.getElementById('grab');

// Set by the window before this script runs.
const src = window.__CODECRANE_URL__;
const origin = new URL(src).origin;

page.addEventListener('load', () => invoke('page_state', { state: 'loaded' }));
page.src = src;

// The framed page says when it has drawn a frame. Only its word is taken.
window.addEventListener('message', (event) => {
  if (event.origin === origin && event.data === 'codecrane:drawn') {
    invoke('page_state', { state: 'drawn' });
  }
});

grab.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  invoke('show_menu');
});

// Wait for movement before handing off to the native drag, so taps reach the page.
let press;
grab.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  press = { id: event.pointerId, x: event.clientX, y: event.clientY };
  grab.setPointerCapture(event.pointerId);
});
const moved = (event) => Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 4;
grab.addEventListener('pointermove', (event) => {
  if (press?.id !== event.pointerId || !moved(event)) return;
  press = undefined;
  grab.releasePointerCapture(event.pointerId);
  void window.__TAURI__.window.getCurrentWindow().startDragging();
});
grab.addEventListener('pointerup', (event) => {
  if (press?.id !== event.pointerId) return;
  if (!moved(event)) {
    page.contentWindow.postMessage({ type: 'codecrane:click', x: event.clientX, y: event.clientY }, origin);
  }
  press = undefined;
});
grab.addEventListener('lostpointercapture', (event) => {
  if (press?.id === event.pointerId) press = undefined;
});
