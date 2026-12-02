//! The floating window for Windows and Linux (it also runs on macOS): a
//! frameless, transparent, always-on-top window in the corner of the screen.
//!
//!   codecrane-window --url http://localhost:4747/?view=window [--watch-stdin] [--self-test]
//!
//! It speaks the same protocol as the macOS window: one JSON line on stdout
//! when it is up. With --watch-stdin it exits when its stdin closes, which is
//! how it notices that the process that launched it has died.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod geometry;

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use geometry::{anchored, corner, resolve, same_spot, Rect, Saved, Size, MARGIN};
use serde_json::{json, Value};
use tauri::menu::{CheckMenuItem, CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder};
use tauri::{
    AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, State, Url, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry,
};

struct Options {
    url: String,
    watch_stdin: bool,
    self_test: bool,
}

fn fail(message: &str) -> ! {
    eprintln!("codecrane-window: {message}");
    std::process::exit(2)
}

fn is_local(url: &str) -> bool {
    matches!(
        Url::parse(url).ok().as_ref().and_then(|u| u.host_str()),
        Some("localhost") | Some("127.0.0.1")
    )
}

fn parse_options() -> Options {
    let mut url = None;
    let mut watch_stdin = false;
    let mut self_test = false;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--url" => url = args.next(),
            "--watch-stdin" => watch_stdin = true,
            "--self-test" => self_test = true,
            other => fail(&format!("unknown argument {other}")),
        }
    }
    match url {
        Some(url) if url.starts_with("http://") && is_local(&url) => Options { url, watch_stdin, self_test },
        _ => fail("--url must point at this machine, for example http://localhost:4747/"),
    }
}

fn report(fields: Value) {
    let mut out = std::io::stdout();
    let _ = writeln!(out, "{fields}");
    let _ = out.flush();
}

/// Everything the window remembers while it runs.
struct Shell {
    url: String,
    store: PathBuf,
    saved: Mutex<Saved>,
    /// Where we last put the window ourselves. A move to anywhere else is the user's.
    expected: Mutex<Option<(i32, i32)>>,
    /// Moves are only recorded once the window has settled after opening.
    armed: AtomicBool,
    /// What the framed page last told us: "", "loaded" or "drawn".
    page: Mutex<String>,
    menu: Mutex<Option<Menu<Wry>>>,
    checks: Mutex<Vec<(Size, CheckMenuItem<Wry>)>>,
}

fn load(store: &Path) -> Saved {
    std::fs::read_to_string(store)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save(store: &Path, saved: &Saved) {
    if let Ok(text) = serde_json::to_string(saved) {
        let _ = std::fs::write(store, text);
    }
}

fn work_area(monitor: &Monitor) -> Rect {
    let area = monitor.work_area();
    Rect {
        x: area.position.x,
        y: area.position.y,
        w: area.size.width as i32,
        h: area.size.height as i32,
    }
}

fn margin(scale: f64) -> i32 {
    (MARGIN * scale).round() as i32
}

fn frame(window: &WebviewWindow) -> tauri::Result<Rect> {
    let pos = window.outer_position()?;
    let size = window.outer_size()?;
    Ok(Rect { x: pos.x, y: pos.y, w: size.width as i32, h: size.height as i32 })
}

/// Move the window ourselves, noting the spot so the move is not taken for a drag.
fn place(window: &WebviewWindow, shell: &Shell, pos: (i32, i32)) -> tauri::Result<()> {
    *shell.expected.lock().unwrap() = Some(pos);
    window.set_position(PhysicalPosition::new(pos.0, pos.1))
}

/// Change size keeping the bottom-right corner where it is, so the window grows up and to the left.
fn resize(app: &AppHandle, size: Size) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else { return Ok(()) };
    let shell = app.state::<Shell>();
    let new_size = size.physical(window.scale_factor()?);
    let pos = anchored(frame(&window)?, new_size);
    window.set_size(PhysicalSize::new(new_size.0 as u32, new_size.1 as u32))?;
    place(&window, &shell, pos)?;

    {
        let mut saved = shell.saved.lock().unwrap();
        saved.size = size;
        // A window that was dragged somewhere keeps its new origin for next time.
        if saved.moved {
            saved.x = pos.0;
            saved.y = pos.1;
        }
        save(&shell.store, &saved);
    }
    // Menu and window calls wait for the main thread, which may itself be waiting
    // for one of our locks. So no lock is ever held across such a call.
    let checks = shell.checks.lock().unwrap().clone();
    for (s, item) in &checks {
        let _ = item.set_checked(*s == size);
    }
    Ok(())
}

fn move_to_corner(app: &AppHandle) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else { return Ok(()) };
    let shell = app.state::<Shell>();
    let Some(monitor) = window.current_monitor()?.or(app.primary_monitor()?) else { return Ok(()) };
    let now = frame(&window)?;
    let pos = corner((now.w, now.h), work_area(&monitor), margin(monitor.scale_factor()));
    {
        let mut saved = shell.saved.lock().unwrap();
        saved.moved = false;
        save(&shell.store, &saved);
    }
    place(&window, &shell, pos)
}

fn open_in_browser(url: &str) {
    let page = url.split('?').next().unwrap_or(url);
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("open").arg(page).spawn();
    #[cfg(target_os = "windows")]
    let _ = std::process::Command::new("cmd").args(["/c", "start", "", page]).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let _ = std::process::Command::new("xdg-open").arg(page).spawn();
}

#[tauri::command]
fn show_menu(window: WebviewWindow, shell: State<Shell>) {
    // Clone the menu out first: showing it can block until it closes.
    let menu = shell.menu.lock().unwrap().clone();
    if let Some(menu) = menu {
        let _ = window.popup_menu(&menu);
    }
}

#[tauri::command]
fn page_state(state: String, shell: State<Shell>) {
    let mut page = shell.page.lock().unwrap();
    if *page != "drawn" && (state == "loaded" || state == "drawn") {
        *page = state;
    }
}

fn build_menu(app: &AppHandle, current: Size) -> tauri::Result<(Menu<Wry>, Vec<(Size, CheckMenuItem<Wry>)>)> {
    let title = MenuItemBuilder::with_id("title", "CodeCrane").enabled(false).build(app)?;
    let mut checks = Vec::new();
    for size in Size::ALL {
        let item = CheckMenuItemBuilder::with_id(size.id(), size.title())
            .checked(size == current)
            .build(app)?;
        checks.push((size, item));
    }
    let menu = MenuBuilder::new(app)
        .item(&title)
        .separator()
        .items(&[&checks[0].1, &checks[1].1, &checks[2].1])
        .separator()
        .text("corner", "Move to Corner")
        .text("browser", "Open in Browser")
        .separator()
        .text("quit", "Quit CodeCrane")
        .build()?;
    Ok((menu, checks))
}

fn setup(app: &mut tauri::App, options: &Options) -> Result<(), Box<dyn std::error::Error>> {
    // A companion, not an app: no Dock icon on macOS.
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Accessory);

    let handle = app.handle().clone();
    let dir = app.path().app_config_dir()?;
    std::fs::create_dir_all(&dir)?;
    // The self-test uses its own file so it never disturbs the real window's position.
    let store = dir.join(if options.self_test { "window.selftest.json" } else { "window.json" });
    if options.self_test {
        let _ = std::fs::remove_file(&store);
    }
    let saved = load(&store);

    let (menu, checks) = build_menu(&handle, saved.size)?;
    app.manage(Shell {
        url: options.url.clone(),
        store,
        saved: Mutex::new(saved),
        expected: Mutex::new(None),
        armed: AtomicBool::new(false),
        page: Mutex::new(String::new()),
        menu: Mutex::new(Some(menu)),
        checks: Mutex::new(checks),
    });
    app.on_menu_event(|app, event| {
        let id = event.id().as_ref();
        let result = match id {
            "corner" => move_to_corner(app),
            "browser" => {
                open_in_browser(&app.state::<Shell>().url);
                Ok(())
            }
            "quit" => {
                app.exit(0);
                Ok(())
            }
            _ => match Size::ALL.into_iter().find(|s| s.id() == id) {
                Some(size) => resize(app, size),
                None => Ok(()),
            },
        };
        if let Err(err) = result {
            eprintln!("codecrane-window: {err}");
        }
    });

    let (width, height) = saved.size.logical();
    let script = format!(
        "window.__CODECRANE_URL__ = {}; window.__CODECRANE_ERRORS__ = []; \
         window.addEventListener('error', (e) => window.__CODECRANE_ERRORS__.push(String(e.message || e))); \
         window.addEventListener('unhandledrejection', (e) => window.__CODECRANE_ERRORS__.push(String(e.reason)));",
        serde_json::to_string(&options.url)?
    );
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("CodeCrane")
        .inner_size(width, height)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        // Showing up must not pull the cursor out of the editor.
        .focused(false)
        .visible(false)
        .initialization_script(&script)
        // Only the window's own page and the local service may load, in the window or in its frame.
        // (Some platforms ask about frames here too.) The service's page gets no access either way.
        .on_navigation(|url| {
            url.scheme() == "tauri"
                || url.scheme() == "about"
                || matches!(url.host_str(), Some("tauri.localhost" | "localhost" | "127.0.0.1"))
        })
        .build()?;

    // Open on the screen the pointer is on.
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or(app.primary_monitor()?)
        .ok_or("no screen to open on")?;
    let scale = monitor.scale_factor();
    let size = saved.size.physical(scale);
    let screens: Vec<Rect> = app.available_monitors()?.iter().map(work_area).collect();
    let work = work_area(&monitor);
    let pos = resolve(&saved, size, work, &screens, margin(scale));

    let shell = app.state::<Shell>();
    window.set_size(PhysicalSize::new(size.0 as u32, size.1 as u32))?;
    place(&window, &shell, pos)?;
    window.show()?;

    let events = handle.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::Moved(pos) = event {
            let shell = events.state::<Shell>();
            if !shell.armed.load(Ordering::Relaxed) {
                return;
            }
            let here = (pos.x, pos.y);
            if shell.expected.lock().unwrap().is_some_and(|e| same_spot(e, here)) {
                return;
            }
            // Only a drag by the user is worth remembering.
            let mut saved = shell.saved.lock().unwrap();
            saved.moved = true;
            saved.x = here.0;
            saved.y = here.1;
            save(&shell.store, &saved);
        }
    });

    report(json!({
        "event": "ready",
        "frame": [pos.0, pos.1, size.0, size.1],
        "visible": [work.x, work.y, work.w, work.h],
        "scale": scale,
    }));

    if options.watch_stdin {
        let app = handle.clone();
        thread::spawn(move || {
            let mut buffer = [0u8; 64];
            let mut stdin = std::io::stdin();
            // The launcher never writes. Reading returns only when it is gone.
            while matches!(stdin.read(&mut buffer), Ok(n) if n > 0) {}
            app.exit(0);
        });
    }

    let app = handle.clone();
    let self_test = options.self_test;
    thread::spawn(move || {
        // Opening a window produces a few moves of its own. Let them pass.
        thread::sleep(Duration::from_millis(400));
        // On Linux the window's frame is whatever the last event about it said, and the
        // one for opening can be missed: the frame then stays at one pixel until the window
        // moves, and changing its size would send it to the wrong place. So move it, and back.
        if let Some(window) = app.get_webview_window("main") {
            let shell = app.state::<Shell>();
            for _ in 0..20 {
                if frame(&window).is_ok_and(|f| f.w > 1 && f.h > 1) {
                    break;
                }
                let _ = place(&window, &shell, (pos.0 - 2, pos.1));
                thread::sleep(Duration::from_millis(200));
                let _ = place(&window, &shell, pos);
                thread::sleep(Duration::from_millis(300));
            }
        }
        thread::sleep(Duration::from_millis(800));
        app.state::<Shell>().armed.store(true, Ordering::Relaxed);
        if self_test {
            let code = run_self_test(&app, work, scale);
            app.exit(code);
        }
    });
    Ok(())
}

/// Exercises placement, dragging, resizing and the page, then reports. Returns the exit code.
fn run_self_test(app: &AppHandle, work: Rect, scale: f64) -> i32 {
    let mut checks: Vec<Value> = Vec::new();
    let mut check = |name: &str, ok: bool, detail: String| {
        checks.push(json!({ "name": name, "ok": ok, "detail": detail }));
    };
    let pause = || thread::sleep(Duration::from_millis(500));
    let shell = app.state::<Shell>();
    let Some(window) = app.get_webview_window("main") else {
        report(json!({ "event": "selftest", "ok": false, "checks": [] }));
        return 1;
    };
    let now = || frame(&window).unwrap_or(Rect { x: 0, y: 0, w: 0, h: 0 });
    let gap = margin(scale);
    let in_corner = |f: Rect| same_spot((f.x + f.w, f.y + f.h), (work.x + work.w - gap, work.y + work.h - gap));

    let start = now();
    check("starts in the bottom-right corner", in_corner(start), format!("{start:?} in {work:?}"));
    let medium = Size::Medium.physical(scale);
    check("starts at medium size", same_spot((start.w, start.h), medium), format!("{start:?}"));
    check("floats above normal windows", window.is_always_on_top().unwrap_or(false), String::new());
    check("has no frame", !window.is_decorated().unwrap_or(true), String::new());
    check("is visible", window.is_visible().unwrap_or(false), String::new());

    // A drag: the window reports a move we did not make ourselves. The spot leaves
    // room to grow up and to the left, since the system keeps windows on screen.
    let dragged = (work.x + work.w / 2, work.y + work.h / 2);
    let _ = window.set_position(PhysicalPosition::new(dragged.0, dragged.1));
    pause();
    let saved = *shell.saved.lock().unwrap();
    check(
        "remembers where it was dragged",
        saved.moved && same_spot((saved.x, saved.y), dragged),
        format!("{saved:?}"),
    );
    check(
        "reopens where it was left",
        same_spot(resolve(&saved, medium, work, &[work], gap), dragged),
        String::new(),
    );

    let before = now();
    let _ = resize(app, Size::Large);
    pause();
    let after = now();
    check(
        "resizing keeps the bottom-right corner in place",
        same_spot((after.x + after.w, after.y + after.h), (before.x + before.w, before.y + before.h))
            && same_spot((after.w, after.h), Size::Large.physical(scale)),
        format!("{before:?} -> {after:?}"),
    );
    check("remembers the size", shell.saved.lock().unwrap().size == Size::Large, String::new());
    check("remembers it on disk", load(&shell.store).size == Size::Large, String::new());

    let _ = move_to_corner(app);
    pause();
    let cornered = now();
    check(
        "moves back to the corner on request",
        in_corner(cornered) && !shell.saved.lock().unwrap().moved,
        format!("{cornered:?}"),
    );

    let lost = Saved { size: Size::Medium, moved: true, x: 99_999, y: 99_999 };
    check(
        "falls back to the corner when the saved spot is off screen",
        resolve(&lost, medium, work, &[work], gap) == corner(medium, work, gap),
        String::new(),
    );

    // The framed page tells us when it has drawn. Give it ten seconds.
    let mut page = String::new();
    for _ in 0..40 {
        page = shell.page.lock().unwrap().clone();
        if page == "drawn" {
            break;
        }
        thread::sleep(Duration::from_millis(250));
    }
    let mut detail = format!("page said {page:?}");
    if page != "drawn" {
        // Ask the window's own page what it sees. Its answer comes back in the address.
        let _ = window.eval(
            "(async () => { \
               let call = 'not tried'; \
               try { await window.__TAURI__.core.invoke('page_state', { state: 'probe' }); call = 'ok'; } \
               catch (e) { call = 'refused: ' + e; } \
               location.hash = encodeURIComponent(JSON.stringify({ \
                 call, url: window.__CODECRANE_URL__ || null, \
                 frame: (document.getElementById('page') || {}).src || null, \
                 errors: window.__CODECRANE_ERRORS__ || null })); \
             })()",
        );
        pause();
        pause();
        if let Ok(url) = window.url() {
            detail = format!("{detail}; shell page: {}", url.fragment().unwrap_or("no answer"));
        }
    }
    check("loads the page and it draws", page == "drawn", detail);

    let _ = std::fs::remove_file(&shell.store);
    let ok = checks.iter().all(|c| c["ok"] == true);
    report(json!({ "event": "selftest", "ok": ok, "checks": checks }));
    if ok { 0 } else { 1 }
}

fn main() {
    let options = parse_options();
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![show_menu, page_state])
        .setup(move |app| setup(app, &options))
        .run(tauri::generate_context!())
        .expect("the window could not start");
}
