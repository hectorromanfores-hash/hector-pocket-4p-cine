#if targetEnvironment(simulator)
    import SwiftUI

    /// Only in the simulator: both ends of the internet link in one app, through the real meeting point.
    struct NetSelfTest: View {
        static var wanted: Bool { ProcessInfo.processInfo.environment["HRF_NETTEST"] == "1" }
        @StateObject private var run = Run()

        @MainActor final class Run: ObservableObject {
            @Published var text = "empezando"
            private var dir: NetPipe?, member: NetPipe?
            private let began = Date()
            private var frames = 0

            private func say(_ what: String) { text = what + String(format: " %.1f s", Date().timeIntervalSince(began)) }

            func start() {
                let room = String((0..<24).map { _ in "abcdefghijkmnpqrstuvwxyz23456789".randomElement()! })
                let big = Data([3, 1]) + Data((0..<120_000).map { UInt8(truncatingIfNeeded: $0) })
                dir = NetPipe(.dir, room: room) { [weak self] key, event in
                    guard let self else { return }
                    switch event {
                    case .ready where self.member == nil:
                        self.say("director listo")
                        self.member = NetPipe(.member, room: room) { [weak self] _, event in
                            guard let self else { return }
                            switch event {
                            case .ready: self.member?.link("cam")
                            case .open:
                                self.say("abierto")
                                self.member?.send("cam", big)
                            case .data(let back): self.say(back == Data([0x10, 7]) ? "INTERNET OK" : "respuesta mala")
                            case .problem: self.say("fallo del miembro")
                            default: break
                            }
                        }
                    case .data(let got): self.dir?.send(key, got == big ? Data([0x10, 7]) : Data([0x10, 0]))
                    case .problem: self.say("fallo del director")
                    default: break
                    }
                }
            }
        }

        var body: some View { Text(run.text).accessibilityIdentifier("nettest").onAppear { run.start() } }
    }
#endif
