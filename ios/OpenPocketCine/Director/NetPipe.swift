#if !targetEnvironment(macCatalyst)
    import Foundation
    import Network
    import UIKit
    import WebKit

    /// The link through the internet (enlace.html: WebRTC, encrypted, from one device to the other).
    /// It carries whole PhoneWire frames: 1 byte kind, payload.
    @MainActor final class NetPipe: NSObject, WKScriptMessageHandler {
        enum Role: String { case dir, member }
        enum Event {
            case ready, problem, open, shut, key
            /// The director's app is not there; or the two networks do not let their devices talk directly.
            case alone, blocked
            case data(Data)
            case rate(Int)
        }

        private var web: WKWebView?
        private let event: (String, Event) -> Void
        private(set) var ready = false
        private let network = NWPathMonitor()
        private var way: String?

        init?(_ role: Role, room: String, event: @escaping (String, Event) -> Void) {
            self.event = event
            super.init()
            guard NetGroup.valid(room), let file = Bundle.main.url(forResource: "enlace", withExtension: "html"),
                let html = try? String(contentsOf: file, encoding: .utf8)
            else { return nil }
            let setup = WKWebViewConfiguration()
            setup.websiteDataStore = .nonPersistent()
            setup.userContentController.add(self, name: "hrf")
            var start = "window.HRF_ROLE='\(role.rawValue)';window.HRF_ROOM='\(room)';"
            #if targetEnvironment(simulator)
                if ProcessInfo.processInfo.environment["HRF_RELAY"] == "1" { start += "window.HRF_RELAY=1;" }
            #endif
            setup.userContentController.addUserScript(
                WKUserScript(source: start, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: setup)
            web.alpha = 0.02
            web.isUserInteractionEnabled = false
            web.accessibilityElementsHidden = true
            self.web = web
            // A page outside every window is slowed down by the system.
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            scenes.flatMap(\.windows).first(where: \.isKeyWindow)?.addSubview(web)
            web.loadHTMLString(html, baseURL: URL(string: NetGroup.page))
            // From the Wi-Fi to mobile data and back: the old lines are dead and nobody says so.
            network.pathUpdateHandler = { [weak self] path in
                let now = path.status == .satisfied ? path.availableInterfaces.first?.name ?? "" : ""
                MainActor.assumeIsolated { self?.moved(to: now) }
            }
            network.start(queue: .main)
        }

        private func moved(to now: String) {
            defer { if !now.isEmpty { way = now } }
            guard let way, !now.isEmpty, way != now else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in self?.run("hrfRenew()") }
        }

        private func run(_ script: String) { web?.evaluateJavaScript(script, completionHandler: nil) }
        private static func quoted(_ text: String) -> String { "'" + text.filter { $0.isLetter || $0.isNumber || "-/_".contains($0) } + "'" }

        func link(_ key: String) { run("hrfLink(\(Self.quoted(key)))") }
        func close(_ key: String) { run("hrfClose(\(Self.quoted(key)))") }
        func send(_ key: String, _ body: Data) { run("hrfSend(\(Self.quoted(key)),'\(body.base64EncodedString())')") }

        func stop() {
            guard let web else { return }
            self.web = nil
            network.cancel()
            web.configuration.userContentController.removeScriptMessageHandler(forName: "hrf")
            web.evaluateJavaScript("hrfStop()", completionHandler: nil)
            // The page needs a moment to say goodbye.
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { web.removeFromSuperview() }
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard web != nil, let body = message.body as? [String: Any], let name = body["e"] as? String else { return }
            let key = body["k"] as? String ?? "", value = body["v"] as? String ?? ""
            switch name {
            case "ready":
                ready = true
                event("", .ready)
            case "problem": event("", .problem)
            case "open": event(key, .open)
            case "shut": event(key, .shut)
            case "key": event(key, .key)
            case "alone": event(key, .alone)
            case "blocked": event(key, .blocked)
            case "rate": event(key, .rate(Int(value) ?? 0))
            case "data": if let data = Data(base64Encoded: value), !data.isEmpty { event(key, .data(data)) }
            default: break
            }
        }
    }

    /// The code of a group: the director makes it once, the others keep the one they were given.
    enum NetGroup {
        static let page = "https://hectorromanfores-hash.github.io/hector-pocket-4p-cine/grupo/"
        private static let mineKey = "hrf.group-mine", joinedKey = "hrf.group-joined"

        static func valid(_ code: String) -> Bool {
            (16...40).contains(code.count) && code.allSatisfy { $0.isASCII && ($0.isNumber || $0.isLowercase) }
        }

        /// The group this device directs.
        static var mine: String? { UserDefaults.standard.string(forKey: mineKey) }

        @discardableResult static func make() -> String {
            var random = SystemRandomNumberGenerator()
            let letters = Array("abcdefghijkmnpqrstuvwxyz23456789")
            let code = String((0..<24).map { _ in letters.randomElement(using: &random)! })
            UserDefaults.standard.set(code, forKey: mineKey)
            return code
        }

        static func link(_ code: String) -> URL { URL(string: page + "#" + code)! }

        /// The group this device belongs to.
        static var joined: String? { UserDefaults.standard.string(forKey: joinedKey) }
        static func join(_ code: String?) { UserDefaults.standard.set(code, forKey: joinedKey) }

        /// From the web link, the app's own link or the bare code.
        static func read(_ text: String) -> String? {
            let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
            let tail = text.split(whereSeparator: { "#/ ".contains($0) }).last.map(String.init) ?? ""
            return valid(tail) ? tail : nil
        }
    }

    /// The director's end: each person who comes through the internet gets a local line to the same
    /// door as the phones on this Wi-Fi (WallPhones), so both are treated alike.
    @MainActor final class WallNet: ObservableObject {
        @Published private(set) var ready = false
        @Published private(set) var problem = false
        private(set) var room = ""
        private var pipe: NetPipe?
        private var lines: [String: NetLine] = [:]
        var port: () -> UInt16 = { 47990 }

        func start() {
            guard pipe == nil, let mine = NetGroup.mine else { return }
            room = mine
            pipe = NetPipe(.dir, room: mine) { [weak self] key, event in self?.handle(key, event) }
        }

        func stop() {
            pipe?.stop()
            pipe = nil
            lines.values.forEach { $0.close() }
            lines.removeAll()
            ready = false
        }

        func renew() {
            stop()
            NetGroup.make()
            start()
        }

        private func handle(_ key: String, _ event: NetPipe.Event) {
            switch event {
            case .ready:
                ready = true
                problem = false
            case .problem: problem = true
            case .data(let body):
                let line = lines[key] ?? open(key)
                line.send(body)
            case .shut: lines.removeValue(forKey: key)?.close()
            default: break
            }
        }

        private func open(_ key: String) -> NetLine {
            let line = NetLine(port: port())
            line.frame = { [weak self] body in self?.pipe?.send(key, body) }
            line.ended = { [weak self, weak line] in
                guard let self, let line, self.lines[key] === line else { return }
                self.lines[key] = nil
                // What was said last («no te ha aceptado») still has to arrive.
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.pipe?.close(key) }
            }
            lines[key] = line
            return line
        }
    }

    /// The end of whoever films or carries a camera: one line for each picture it shows.
    @MainActor final class NetMember: ObservableObject {
        static let shared = NetMember()

        @Published private(set) var room = NetGroup.joined
        @Published private(set) var problem = false
        private var pipe: NetPipe?
        private var lines: [String: (NetPipe.Event) -> Void] = [:]

        func join(_ code: String) {
            guard code != room else { return }
            stop()
            NetGroup.join(code)
            room = code
        }

        func leave() {
            stop()
            NetGroup.join(nil)
            room = nil
        }

        private func stop() {
            pipe?.stop()
            pipe = nil
            let gone = Array(lines.values)
            lines.removeAll()
            gone.forEach { $0(.shut) }
        }

        func link(_ key: String, _ event: @escaping (NetPipe.Event) -> Void) {
            guard let room else { return }
            lines[key] = event
            if pipe == nil {
                pipe = NetPipe(.member, room: room) { [weak self] key, event in
                    guard let self else { return }
                    switch event {
                    case .ready:
                        self.problem = false
                        self.lines.keys.forEach { self.pipe?.link($0) }
                    case .problem: self.problem = true
                    default: self.lines[key]?(event)
                    }
                }
            } else if pipe?.ready == true {
                pipe?.link(key)
            }
        }

        func close(_ key: String) {
            guard lines.removeValue(forKey: key) != nil else { return }
            pipe?.close(key)
            if lines.isEmpty { stop() }
        }

        func send(_ key: String, _ kind: PhoneWire.Kind, _ payload: Data) {
            guard let pipe else { return }
            var body = Data(capacity: payload.count + 1)
            body.append(kind.rawValue)
            body.append(payload)
            pipe.send(key, body)
        }
    }
#endif
