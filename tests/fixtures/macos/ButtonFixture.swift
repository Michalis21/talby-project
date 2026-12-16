// Tiny AppKit window with one button; clicking it writes a marker file. Used by the macOS CI proof
// that the Swift helper can click a control by name through the Accessibility API.
import AppKit

final class Handler: NSObject {
    let marker: String
    init(marker: String) { self.marker = marker }
    @objc func pressed() { try? "clicked".write(toFile: marker, atomically: true, encoding: .utf8) }
}

let marker = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "/tmp/talby-click-marker"
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let handler = Handler(marker: marker)
let window = NSWindow(contentRect: NSRect(x: 200, y: 200, width: 320, height: 160), styleMask: [.titled], backing: .buffered, defer: false)
window.title = "Talby Fixture"
let button = NSButton(title: "Archive now", target: handler, action: #selector(Handler.pressed))
button.frame = NSRect(x: 80, y: 60, width: 160, height: 32)
window.contentView?.addSubview(button)
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
try? "ready".write(toFile: marker + ".ready", atomically: true, encoding: .utf8)
app.run()
