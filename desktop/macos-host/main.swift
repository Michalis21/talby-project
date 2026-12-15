// TalbyMacHost: macOS counterpart of the Windows helpers. One JSON request per line on stdin,
// one JSON reply per line on stdout ({"ok":true,...} or {"ok":false,"error":"..."}).
// Needs Accessibility (clicks, typing) and Screen Recording (screenshots, OCR) permission,
// which only the user can grant in System Settings. Without them it says so and does nothing.
import Foundation
import AppKit
import ApplicationServices
import Vision
import CoreGraphics

func reply(_ object: [String: Any]) {
    var out = object
    if out["ok"] == nil { out["ok"] = true }
    if let data = try? JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]),
       let text = String(data: data, encoding: .utf8) {
        print(text); fflush(stdout)
    }
}
func fail(_ message: String) { reply(["ok": false, "error": message]) }

func frontmost() -> NSRunningApplication? { NSWorkspace.shared.frontmostApplication }

func trusted() -> Bool { AXIsProcessTrusted() }

func attr(_ el: AXUIElement, _ name: String) -> AnyObject? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(el, name as CFString, &value) == .success ? value : nil
}
func text(_ el: AXUIElement) -> String {
    for key in ["AXTitle", "AXDescription", "AXValue", "AXLabel"] {
        if let s = attr(el, key) as? String, !s.isEmpty { return s }
    }
    return ""
}
func fold(_ s: String) -> String { s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).trimmingCharacters(in: .whitespaces) }

func find(_ el: AXUIElement, _ name: String, depth: Int, found: inout [AXUIElement]) {
    if depth > 12 || found.count > 20 { return }
    let role = attr(el, "AXRole") as? String ?? ""
    if ["AXButton", "AXMenuItem", "AXCheckBox", "AXRadioButton", "AXLink", "AXTab", "AXPopUpButton", "AXMenuBarItem"].contains(role), fold(text(el)) == name { found.append(el) }
    if let kids = attr(el, "AXChildren") as? [AXUIElement] { for k in kids { find(k, name, depth: depth + 1, found: &found) } }
}

func click(at point: CGPoint) {
    let src = CGEventSource(stateID: .hidSystemState)
    for type in [CGEventType.leftMouseDown, .leftMouseUp] {
        CGEvent(mouseEventSource: src, mouseType: type, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
    }
}

func typeText(_ s: String) {
    let src = CGEventSource(stateID: .hidSystemState)
    for unit in s.utf16 {
        var u = unit
        for down in [true, false] {
            let e = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: down)
            e?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &u)
            e?.post(tap: .cghidEventTap)
        }
        usleep(4000)
    }
}

func screenshotPath(_ path: String) -> Bool {
    // CGWindowListCreateImage is unavailable in current macOS SDKs; the system tool uses the same
    // Screen Recording permission and returns a non-zero status when it is missing.
    let task = Process()
    task.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    task.arguments = ["-x", "-t", "png", path]
    do { try task.run() } catch { return false }
    task.waitUntilExit()
    return task.terminationStatus == 0 && FileManager.default.fileExists(atPath: path)
}

func ocr(_ path: String) -> [[String: Any]]? {
    guard let image = NSImage(contentsOfFile: path), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return nil }
    var words: [[String: Any]] = []
    let request = VNRecognizeTextRequest { req, _ in
        for obs in (req.results as? [VNRecognizedTextObservation]) ?? [] {
            guard let top = obs.topCandidates(1).first else { continue }
            let b = obs.boundingBox // normalized, origin bottom-left
            words.append(["text": top.string, "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height])
        }
    }
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([request])
    return words
}

func answer(_ line: String) {
    guard let data = line.data(using: .utf8), let req = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let action = req["action"] as? String else { return fail("Invalid request.") }
    switch action {
    case "ping", "version":
        reply(["protocol": 1, "platform": "macos-" + (ProcessInfo.processInfo.machineHardwareName), "accessibility": trusted()])
    case "foreground":
        guard let app = frontmost() else { return fail("No foreground app.") }
        reply(["window": ["app": app.localizedName ?? "", "pid": Int(app.processIdentifier), "title": ""]])
    case "click-front":
        guard trusted() else { return fail("Accessibility permission is off. Turn it on in System Settings > Privacy & Security > Accessibility.") }
        guard let app = frontmost(), let name = req["name"] as? String else { return fail("Nothing to click.") }
        let root = AXUIElementCreateApplication(app.processIdentifier)
        var hits: [AXUIElement] = []
        find(root, fold(name), depth: 0, found: &hits)
        if hits.isEmpty { return reply(["clicked": false, "matches": 0]) }
        let pick = (req["pick"] as? Int ?? 1) - 1
        if hits.count > 1 && req["pick"] == nil { return reply(["clicked": false, "matches": hits.count]) }
        let target = hits[max(0, min(pick, hits.count - 1))]
        let ok = AXUIElementPerformAction(target, "AXPress" as CFString) == .success
        reply(["clicked": ok, "matches": hits.count, "method": "ax-press"])
    case "click-point":
        guard trusted() else { return fail("Accessibility permission is off.") }
        guard let x = req["x"] as? Double, let y = req["y"] as? Double else { return fail("Missing point.") }
        click(at: CGPoint(x: x, y: y)); reply(["clicked": true])
    case "type":
        guard trusted() else { return fail("Accessibility permission is off.") }
        typeText(req["text"] as? String ?? ""); reply(["typed": true])
    case "screenshot":
        guard let path = req["path"] as? String else { return fail("Missing path.") }
        if screenshotPath(path) { reply(["saved": true]) } else { fail("Screen Recording permission is off or capture failed.") }
    case "ocr":
        guard let path = req["path"] as? String, let words = ocr(path) else { return fail("Could not read the image.") }
        reply(["words": words])
    case "dark-mode":
        let dark = UserDefaults.standard.string(forKey: "AppleInterfaceStyle") == "Dark"
        reply(["dark": dark])
    default:
        fail("Unknown action.")
    }
}

extension ProcessInfo {
    var machineHardwareName: String {
        var sysinfo = utsname(); uname(&sysinfo)
        return withUnsafePointer(to: &sysinfo.machine) { $0.withMemoryRebound(to: CChar.self, capacity: 1) { String(cString: $0) } }
    }
}

if CommandLine.arguments.contains("--once") {
    if let line = readLine() { answer(line) } else { answer("{\"action\":\"ping\"}") }
} else {
    while let line = readLine() { if !line.isEmpty { answer(line) } }
}
