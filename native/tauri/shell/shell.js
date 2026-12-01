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
