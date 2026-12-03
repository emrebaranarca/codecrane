// The floating window: a frameless, transparent, always-on-top panel in the
// corner of the screen that shows the page the local service serves.
//
//   codecrane-window --url http://localhost:4747/?view=window [--parent PID] [--self-test]
//
// It prints one JSON line when the window is up, so the launcher can tell.

import AppKit
import WebKit

// MARK: - Options

struct Options {
    var url: URL
    /// Process to follow: when it dies, so do we.
    var parent: pid_t?
    var selfTest = false
    /// For debugging: save what the window shows to this PNG, then exit.
    var snapshot: String?
}

func parseOptions() -> Options {
    var url: URL?
    var parent: pid_t?
    var selfTest = false
    var snapshot: String?
    var args = CommandLine.arguments.dropFirst().makeIterator()
    while let arg = args.next() {
        switch arg {
        case "--url": url = args.next().flatMap(URL.init(string:))
        case "--parent": parent = args.next().flatMap { pid_t($0) }
        case "--self-test": selfTest = true
        case "--snapshot": snapshot = args.next()
        default: fail("unknown argument \(arg)")
        }
    }
    guard let url, let host = url.host, isLocal(host) else {
        fail("--url must point at this machine, for example http://localhost:4747/")
    }
    return Options(url: url, parent: parent, selfTest: selfTest, snapshot: snapshot)
}

func isLocal(_ host: String) -> Bool {
    host == "localhost" || host == "127.0.0.1"
}

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("codecrane-window: \(message)\n".utf8))
    exit(2)
}

func report(_ fields: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: fields, options: [.sortedKeys]) else { return }
    FileHandle.standardOutput.write(data + Data("\n".utf8))
}

// MARK: - Sizes and placement

enum Size: String, CaseIterable {
    case small, medium, large

    var points: NSSize {
        switch self {
        case .small: return NSSize(width: 200, height: 250)
        case .medium: return NSSize(width: 280, height: 350)
        case .large: return NSSize(width: 400, height: 500)
        }
    }

    var title: String { rawValue.capitalized }
}

/// Gap between the window and the screen edges.
let margin: CGFloat = 16

/// Bottom-right corner of the usable screen area (inside the Dock and menu bar).
func cornerOrigin(for size: NSSize, in visible: NSRect) -> NSPoint {
    NSPoint(x: visible.maxX - size.width - margin, y: visible.minY + margin)
}

/// True when enough of the frame is on some screen to grab it.
func isReachable(_ frame: NSRect, screens: [NSRect]) -> Bool {
    screens.contains { screen in
        let shared = frame.intersection(screen)
        return shared.width >= 60 && shared.height >= 60
    }
}

/// Remembers the size, and the position once the user has dragged the window somewhere.
struct Placement {
    let store: UserDefaults

    var size: Size {
        get { store.string(forKey: "size").flatMap(Size.init(rawValue:)) ?? .medium }
        nonmutating set { store.set(newValue.rawValue, forKey: "size") }
    }

    /// Where the user left the window, or nil while it should sit in the corner.
    var origin: NSPoint? {
        get {
            guard store.bool(forKey: "moved") else { return nil }
            return NSPoint(x: store.double(forKey: "x"), y: store.double(forKey: "y"))
        }
        nonmutating set {
            if let p = newValue {
                store.set(true, forKey: "moved")
                store.set(Double(p.x), forKey: "x")
                store.set(Double(p.y), forKey: "y")
            } else {
                store.set(false, forKey: "moved")
            }
        }
    }

    func frame(visible: NSRect, screens: [NSRect]) -> NSRect {
        let size = self.size.points
        if let saved = origin {
            let frame = NSRect(origin: saved, size: size)
            if isReachable(frame, screens: screens) { return frame }
        }
        return NSRect(origin: cornerOrigin(for: size, in: visible), size: size)
    }
}

// MARK: - Views

/// Never takes focus: clicking the building must not pull the cursor out of the editor.
final class Panel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

/// Sits on top of the page. A drag moves the window; a right-click opens the menu.
final class DragView: NSView {
    var click: ((CGPoint) -> Void)?
    private var press: NSEvent?

    override func mouseDown(with event: NSEvent) {
        press = event
    }

    override func mouseDragged(with event: NSEvent) {
        guard let press, moved(from: press, to: event) else { return }
        self.press = nil
        window?.performDrag(with: press)
    }

    override func mouseUp(with event: NSEvent) {
        guard let press else { return }
        self.press = nil
        if !moved(from: press, to: event) {
            let point = convert(event.locationInWindow, from: nil)
            click?(CGPoint(x: point.x, y: bounds.height - point.y))
        }
    }

    private func moved(from: NSEvent, to: NSEvent) -> Bool {
        hypot(to.locationInWindow.x - from.locationInWindow.x,
              to.locationInWindow.y - from.locationInWindow.y) >= 4
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

// MARK: - App

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, NSWindowDelegate {
    let options: Options
    let placement: Placement
    var panel: Panel!
    var web: WKWebView!
    var sizeItems: [Size: NSMenuItem] = [:]
    /// True while we move the window ourselves, so that is not mistaken for a drag.
    var placing = false
    var retries = 0
    var loaded = false

    init(options: Options) {
        self.options = options
        // The self-test uses its own store so it never disturbs the real window's position.
        let store = options.selfTest
            ? UserDefaults(suiteName: "dev.codecrane.window.selftest")!
            : UserDefaults.standard
        if options.selfTest { store.removePersistentDomain(forName: "dev.codecrane.window.selftest") }
        placement = Placement(store: store)
    }

    var visibleFrame: NSRect { (NSScreen.main ?? NSScreen.screens[0]).visibleFrame }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let frame = placement.frame(visible: visibleFrame, screens: NSScreen.screens.map(\.visibleFrame))
        panel = Panel(
            contentRect: frame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.delegate = self

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        let content = NSView(frame: NSRect(origin: .zero, size: frame.size))
        web = WKWebView(frame: content.bounds, configuration: config)
        web.autoresizingMask = [.width, .height]
        web.navigationDelegate = self
        // Let the desktop show through wherever the page paints nothing.
        web.setValue(false, forKey: "drawsBackground")
        content.addSubview(web)

        let drag = DragView(frame: content.bounds)
        drag.autoresizingMask = [.width, .height]
        drag.menu = buildMenu()
        drag.click = { [weak self] point in
            self?.web.evaluateJavaScript(
                "window.dispatchEvent(new CustomEvent('codecrane:click', {detail:{x:\(point.x),y:\(point.y)}}))"
            )
        }
        content.addSubview(drag)

        panel.contentView = content
        panel.orderFrontRegardless()
        web.load(URLRequest(url: options.url))

        if let parent = options.parent {
            Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in
                if kill(parent, 0) != 0 && errno == ESRCH { NSApp.terminate(nil) }
            }
        }
        report(["event": "ready", "frame": rect(panel.frame), "visible": rect(visibleFrame),
                "level": panel.level.rawValue, "window": panel.windowNumber])
        if options.selfTest {
            runSelfTest()
        } else if let path = options.snapshot {
            saveSnapshot(to: path)
        }
    }

    /// Wait for the page to draw, write it out as a PNG with its transparency, and exit.
    func saveSnapshot(to path: String) {
        waitForPage(attempts: 40) { [self] result in
            guard result == "window:drawn" else { fail("the page never drew (\(result))") }
            web.takeSnapshot(with: nil) { image, error in
                guard let tiff = image?.tiffRepresentation,
                      let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])
                else { fail("could not take a snapshot: \(error?.localizedDescription ?? "no image")") }
                do {
                    try png.write(to: URL(fileURLWithPath: path))
                } catch {
                    fail("could not write \(path): \(error.localizedDescription)")
                }
                report(["event": "snapshot", "path": path])
                exit(0)
            }
        }
    }

    // MARK: Menu

    func buildMenu() -> NSMenu {
        let menu = NSMenu()
        menu.autoenablesItems = false
        let title = menu.addItem(withTitle: "CodeCrane", action: nil, keyEquivalent: "")
        title.isEnabled = false
        menu.addItem(.separator())
        for size in Size.allCases {
            let item = menu.addItem(withTitle: size.title, action: #selector(pickSize(_:)), keyEquivalent: "")
            item.target = self
            item.representedObject = size.rawValue
            item.state = size == placement.size ? .on : .off
            sizeItems[size] = item
        }
        menu.addItem(.separator())
        menu.addItem(withTitle: "Move to Corner", action: #selector(moveToCorner), keyEquivalent: "").target = self
        menu.addItem(withTitle: "Open in Browser", action: #selector(openInBrowser), keyEquivalent: "").target = self
        menu.addItem(.separator())
        menu.addItem(withTitle: "Quit CodeCrane", action: #selector(quit), keyEquivalent: "").target = self
        return menu
    }

    @objc func pickSize(_ sender: NSMenuItem) {
        guard let raw = sender.representedObject as? String, let size = Size(rawValue: raw) else { return }
        resize(to: size)
    }

    /// Change size keeping the bottom-right corner where it is, so the window grows up and to the left.
    func resize(to size: Size) {
        placement.size = size
        for (s, item) in sizeItems { item.state = s == size ? .on : .off }
        let old = panel.frame
        let next = NSRect(x: old.maxX - size.points.width, y: old.minY,
                          width: size.points.width, height: size.points.height)
        move(to: next)
        // A window that was dragged somewhere keeps its new origin for next time.
        if placement.origin != nil { placement.origin = next.origin }
    }

    @objc func moveToCorner() {
        placement.origin = nil
        let size = placement.size.points
        move(to: NSRect(origin: cornerOrigin(for: size, in: visibleFrame), size: size))
    }

    @objc func openInBrowser() {
        var parts = URLComponents(url: options.url, resolvingAgainstBaseURL: false)
        parts?.query = nil
        if let url = parts?.url { NSWorkspace.shared.open(url) }
    }

    @objc func quit() {
        NSApp.terminate(nil)
    }

    func move(to frame: NSRect) {
        placing = true
        panel.setFrame(frame, display: true)
        placing = false
    }

    // MARK: Window

    func windowDidMove(_ notification: Notification) {
        // Only a drag by the user is worth remembering.
        if !placing { placement.origin = panel.frame.origin }
    }

    // MARK: Page

    /// The page may only ever be the local service. Anything else is refused.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let host = action.request.url?.host ?? ""
        decisionHandler(isLocal(host) ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
    }

    /// The service may still be starting. Try again for a few seconds before giving up.
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        retries += 1
        guard retries <= 20 else { fail("the page at \(options.url) did not load: \(error.localizedDescription)") }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [self] in
            web.load(URLRequest(url: options.url))
        }
    }

    // MARK: Self-test

    /// Exercises placement, dragging, resizing and the page, then exits 0 if all held.
    func runSelfTest() {
        var checks: [[String: Any]] = []
        func check(_ name: String, _ ok: Bool, _ detail: String = "") {
            checks.append(["name": name, "ok": ok, "detail": detail])
        }
        func near(_ a: CGFloat, _ b: CGFloat) -> Bool { abs(a - b) < 0.5 }

        let visible = visibleFrame
        let start = panel.frame
        check("starts in the bottom-right corner",
              near(start.maxX, visible.maxX - margin) && near(start.minY, visible.minY + margin),
              "\(rect(start)) in \(rect(visible))")
        check("starts at medium size", start.size == Size.medium.points)
        check("floats above normal windows", panel.level == .floating)
        check("is transparent", !panel.isOpaque && panel.backgroundColor == .clear)
        check("shows on every desktop", panel.collectionBehavior.contains(.canJoinAllSpaces))
        check("does not take focus", !panel.canBecomeKey)

        // A drag: the window reports a move we did not flag as our own.
        let dragged = NSPoint(x: visible.minX + 120, y: visible.minY + 140)
        panel.setFrameOrigin(dragged)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [self] in
            check("remembers where it was dragged", placement.origin == dragged,
                  "saved \(String(describing: placement.origin))")
            let restored = placement.frame(visible: visible, screens: [visible])
            check("reopens where it was left", restored.origin == dragged)

            let before = panel.frame
            resize(to: .large)
            check("resizing keeps the bottom-right corner in place",
                  near(panel.frame.maxX, before.maxX) && near(panel.frame.minY, before.minY)
                      && panel.frame.size == Size.large.points)
            check("remembers the size", placement.size == .large)

            moveToCorner()
            check("moves back to the corner on request",
                  near(panel.frame.maxX, visible.maxX - margin) && near(panel.frame.minY, visible.minY + margin)
                      && placement.origin == nil)

            placement.origin = NSPoint(x: 99_999, y: 99_999)
            let lost = placement.frame(visible: visible, screens: [visible])
            check("falls back to the corner when the saved spot is off screen",
                  near(lost.maxX, visible.maxX - margin))

            waitForPage(attempts: 40) { [self] result in
                check("loads the page in window view", result == "window:drawn", "page said \(result)")
                placement.store.removePersistentDomain(forName: "dev.codecrane.window.selftest")
                let ok = checks.allSatisfy { $0["ok"] as? Bool == true }
                report(["event": "selftest", "ok": ok, "checks": checks])
                exit(ok ? 0 : 1)
            }
        }
    }

    /// Ask the page whether it is in window view and has drawn a frame.
    func waitForPage(attempts: Int, done: @escaping (String) -> Void) {
        let script = """
        (() => { const c = document.getElementById('view');
          return (document.body.dataset.view || 'none') + ':' + (c && c.width > 0 ? 'drawn' : 'blank'); })()
        """
        web.evaluateJavaScript(script) { [self] value, _ in
            let result = value as? String ?? "no answer"
            if result == "window:drawn" || attempts <= 1 {
                done(result)
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [self] in
                    waitForPage(attempts: attempts - 1, done: done)
                }
            }
        }
    }
}

func rect(_ r: NSRect) -> [CGFloat] { [r.minX, r.minY, r.width, r.height] }

let app = NSApplication.shared
let delegate = App(options: parseOptions())
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
