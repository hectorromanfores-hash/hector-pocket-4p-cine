#if !targetEnvironment(macCatalyst)
    import Foundation
    import Network
    import UIKit

    /// The link between a filming phone and the director's screen, over the shared Wi-Fi.
    /// Frame: 4-byte big-endian length of what follows, 1 byte kind, payload. Same on every platform.
    enum PhoneWire {
        static let service = "_hrfcam._tcp"
        static let version = 1

        enum Kind: UInt8 {
            case hello = 0x01, status = 0x02, video = 0x03
            case command = 0x10, watching = 0x11
        }

        static func frame(_ kind: Kind, _ payload: Data) -> Data {
            var out = Data(capacity: payload.count + 5)
            withUnsafeBytes(of: UInt32(payload.count + 1).bigEndian) { out.append(contentsOf: $0) }
            out.append(kind.rawValue)
            out.append(payload)
            return out
        }
    }

    struct PhoneCommand {
        var name: String
        var on: Bool
        var value: Double?
        var key = ""
        var text = ""
    }

    /// Finds directors on the network, asks once before sending them the picture, and keeps the link up.
    final class PhoneLink: ObservableObject {
        struct Director: Identifiable, Equatable {
            var id: String
            var endpoint: NWEndpoint
        }

        @Published private(set) var asking: Director?
        @Published private(set) var connected: String?
        @Published private(set) var networkDenied = false
        @Published private(set) var versionMismatch = false
        /// Linked, but the director has not accepted this phone yet.
        @Published private(set) var waiting = false

        var onCommand: ((PhoneCommand) -> Void)?
        var onNeedKeyframe: (() -> Void)?

        private let queue = DispatchQueue(label: "hrf.phone-link")
        private var browser: NWBrowser?
        private var connection: NWConnection?
        private var target: Director?
        private var found: [Director] = []
        private var refused: Set<String> = []
        private var running = false
        private var ready = false
        private var pending = 0
        private var dropping = false
        private var lastStatus = Data()
        // The group's director, reached through the internet when there is none on this Wi-Fi.
        private var tunnelOpen = false
        private var tunnelLive = false
        private var tunnelRefused = false
        /// The director of this Wi-Fi stopped answering (its owner walked away): the internet goes first for a while.
        private var preferTunnel = Date.distantPast
        private static let tunnelKey = "cam"
        static let farName = "El director"
        /// Bits a second worth sending.
        var onRate: ((Int) -> Void)?
        private let acceptedKey = "hrf.accepted-directors"

        private var accepted: Set<String> {
            get { Set(UserDefaults.standard.stringArray(forKey: acceptedKey) ?? []) }
            set { UserDefaults.standard.set(Array(newValue), forKey: acceptedKey) }
        }

        static var deviceID: String {
            let key = "hrf.device-id"
            if let id = UserDefaults.standard.string(forKey: key) { return id }
            let id = UUID().uuidString
            UserDefaults.standard.set(id, forKey: key)
            return id
        }

        func start() {
            queue.async {
                guard !self.running else { return }
                self.running = true
                self.browse()
                DispatchQueue.main.async { MainActor.assumeIsolated { self.openTunnel() } }
            }
        }

        func stop() {
            queue.async {
                self.running = false
                self.browser?.cancel()
                self.browser = nil
                self.drop()
                self.target = nil
                self.tunnelOpen = false
                DispatchQueue.main.async {
                    self.asking = nil
                    MainActor.assumeIsolated { NetMember.shared.close(Self.tunnelKey) }
                }
            }
        }

        func answer(_ director: Director, allow: Bool) {
            asking = nil
            queue.async {
                if allow {
                    self.accepted.insert(director.id)
                    self.connect(director)
                } else {
                    self.refused.insert(director.id)
                    self.choose()
                }
            }
        }

        /// Stops showing the picture to the current director and forgets the permission.
        func forgetDirector() {
            queue.async {
                if self.tunnelLive {
                    self.tunnelRefused = true
                    DispatchQueue.main.async { MainActor.assumeIsolated { NetMember.shared.close(Self.tunnelKey) } }
                }
                if let target = self.target {
                    self.accepted.remove(target.id)
                    self.refused.insert(target.id)
                }
                self.drop()
                self.target = nil
            }
        }

        /// Lets a refused director ask again.
        func searchAgain() {
            queue.async {
                self.refused.removeAll()
                self.tunnelRefused = false
                self.choose()
                DispatchQueue.main.async { MainActor.assumeIsolated { self.openTunnel() } }
            }
        }

        // MARK: through the internet

        @MainActor private func openTunnel() {
            guard NetMember.shared.room != nil else { return }
            NetMember.shared.link(Self.tunnelKey) { [weak self] event in
                guard let self else { return }
                self.queue.async { self.tunnel(event) }
            }
        }

        private func tunnel(_ event: NetPipe.Event) {
            guard running else { return }
            switch event {
            case .open:
                tunnelOpen = true
                enterTunnel()
            case .shut:
                tunnelOpen = false
                if tunnelLive { drop() }
                choose()
            case .data(let body): if tunnelLive { handle(body) }
            case .key: if tunnelLive { onNeedKeyframe?() }
            case .rate(let rate): if tunnelLive { onRate?(rate) }
            default: break
            }
        }

        private func enterTunnel() {
            guard running, tunnelOpen, !tunnelLive, !tunnelRefused, connection == nil else { return }
            tunnelLive = true
            ready = true
            pending = 0
            dropping = false
            onRate?(1_200_000)
            sendHello()
            DispatchQueue.main.async {
                self.asking = nil
                self.connected = Self.farName
            }
            onNeedKeyframe?()
        }

        // MARK: discovery

        private func browse() {
            let parameters = NWParameters.tcp
            parameters.includePeerToPeer = false
            let browser = NWBrowser(for: .bonjour(type: PhoneWire.service, domain: nil), using: parameters)
            browser.browseResultsChangedHandler = { [weak self] results, _ in
                guard let self else { return }
                self.found = results.compactMap { result in
                    guard case .service(let name, _, _, _) = result.endpoint else { return nil }
                    return Director(id: name, endpoint: result.endpoint)
                }.sorted { $0.id < $1.id }
                self.setDenied(false)
                self.choose()
            }
            browser.stateUpdateHandler = { [weak self, weak browser] state in
                guard let self else { return }
                switch state {
                case .waiting(let error):
                    if case .dns(let code) = error, code == -65570 { self.setDenied(true) }
                case .failed:
                    browser?.cancel()
                    self.queue.asyncAfter(deadline: .now() + 2) {
                        if self.running { self.browse() }
                    }
                default: break
                }
            }
            self.browser = browser
            browser.start(queue: queue)
        }

        private func setDenied(_ denied: Bool) {
            DispatchQueue.main.async { if self.networkDenied != denied { self.networkDenied = denied } }
        }

        private func choose() {
            guard running, connection == nil else { return }
            if let known = found.first(where: { accepted.contains($0.id) }), Date() >= preferTunnel {
                if tunnelLive { drop() }
                connect(known)
                return
            }
            if tunnelLive { return }
            if tunnelOpen, !tunnelRefused {
                enterTunnel()
                return
            }
            let next = found.first { !refused.contains($0.id) }
            DispatchQueue.main.async { if self.asking != next { self.asking = next } }
        }

        // MARK: connection

        private func connect(_ director: Director) {
            guard running, connection == nil else { return }
            target = director
            let tcp = NWProtocolTCP.Options()
            tcp.noDelay = true
            tcp.enableKeepalive = true
            tcp.keepaliveIdle = 3
            tcp.keepaliveInterval = 2
            tcp.keepaliveCount = 3
            tcp.connectionTimeout = 6
            let connection = NWConnection(to: director.endpoint, using: NWParameters(tls: nil, tcp: tcp))
            self.connection = connection
            connection.stateUpdateHandler = { [weak self, weak connection] state in
                guard let self, let connection, connection === self.connection else { return }
                switch state {
                case .ready:
                    self.ready = true
                    self.pending = 0
                    self.dropping = false
                    self.onRate?(PhoneMonitorEncoder.nearby)
                    self.sendHello()
                    self.receive(connection)
                    DispatchQueue.main.async { self.connected = director.id }
                    self.onNeedKeyframe?()
                case .failed, .waiting:
                    self.retry()
                default: break
                }
            }
            connection.start(queue: queue)
        }

        private func drop() {
            ready = false
            tunnelLive = false
            connection?.stateUpdateHandler = nil
            connection?.cancel()
            connection = nil
            DispatchQueue.main.async {
                if self.connected != nil { self.connected = nil }
                if self.waiting { self.waiting = false }
            }
        }

        private func retry() {
            if NetGroup.joined != nil { preferTunnel = Date().addingTimeInterval(20) }
            drop()
            queue.asyncAfter(deadline: .now() + 1.5) { self.choose() }
        }

        private func sendHello() {
            let name = UserDefaults.standard.string(forKey: "hrf.my-name").flatMap { $0.isEmpty ? nil : $0 } ?? UIDevice.current.model
            let info = Bundle.main.infoDictionary
            let hello: [String: Any] = [
                "v": PhoneWire.version, "id": Self.deviceID, "name": name,
                "app": info?["CFBundleShortVersionString"] as? String ?? "",
            ]
            send(.hello, (try? JSONSerialization.data(withJSONObject: hello)) ?? Data())
            if !lastStatus.isEmpty { send(.status, lastStatus) }
        }

        private func send(_ kind: PhoneWire.Kind, _ payload: Data) {
            guard ready else { return }
            if tunnelLive {
                DispatchQueue.main.async { MainActor.assumeIsolated { NetMember.shared.send(Self.tunnelKey, kind, payload) } }
                return
            }
            guard let connection else { return }
            let data = PhoneWire.frame(kind, payload)
            pending += data.count
            connection.send(
                content: data,
                completion: .contentProcessed { [weak self] _ in self?.pending -= data.count })
        }

        func sendStatus(_ status: [String: Any]) {
            guard let data = try? JSONSerialization.data(withJSONObject: status) else { return }
            queue.async {
                self.lastStatus = data
                self.send(.status, data)
            }
        }

        /// `annexB` is one H.264 picture. A slow network skips pictures up to the next key one.
        func sendVideo(_ annexB: Data, key: Bool, micros: UInt64) {
            queue.async {
                guard self.ready else { return }
                if self.dropping || self.pending > 600_000 {
                    if !key || self.pending > 600_000 {
                        if !self.dropping { self.onNeedKeyframe?() }
                        self.dropping = true
                        return
                    }
                    self.dropping = false
                }
                var payload = Data(capacity: annexB.count + 9)
                payload.append(key ? 1 : 0)
                withUnsafeBytes(of: micros.bigEndian) { payload.append(contentsOf: $0) }
                payload.append(annexB)
                self.send(.video, payload)
            }
        }

        private func receive(_ connection: NWConnection) {
            connection.receive(minimumIncompleteLength: 4, maximumLength: 4) { [weak self] head, _, done, error in
                guard let self, connection === self.connection else { return }
                guard let head, head.count == 4, error == nil else {
                    self.retry()
                    return
                }
                let length = head.reduce(0) { $0 << 8 | Int($1) }
                guard (1...65_536).contains(length) else {
                    self.retry()
                    return
                }
                connection.receive(minimumIncompleteLength: length, maximumLength: length) {
                    [weak self] body, _, _, error in
                    guard let self, connection === self.connection else { return }
                    guard let body, body.count == length, error == nil else {
                        self.retry()
                        return
                    }
                    self.handle(body)
                    self.receive(connection)
                }
            }
        }

        private func handle(_ body: Data) {
            guard let first = body.first, let kind = PhoneWire.Kind(rawValue: first) else { return }
            let json = (try? JSONSerialization.jsonObject(with: body.dropFirst())) as? [String: Any] ?? [:]
            switch kind {
            case .watching:
                let other = json["v"] as? Int ?? PhoneWire.version
                if json["refused"] as? Bool == true {
                    // The director said no: this phone stops asking until «Volver a buscar».
                    if tunnelLive {
                        tunnelRefused = true
                        DispatchQueue.main.async { MainActor.assumeIsolated { NetMember.shared.close(Self.tunnelKey) } }
                    }
                    if let target { refused.insert(target.id); accepted.remove(target.id) }
                    drop()
                    target = nil
                    return
                }
                let waits = json["wait"] as? Bool ?? false
                DispatchQueue.main.async {
                    self.versionMismatch = other != PhoneWire.version
                    self.waiting = waits
                }
            case .command:
                guard let name = json["cmd"] as? String else { return }
                if name == "keyframe" {
                    onNeedKeyframe?()
                    return
                }
                let command = PhoneCommand(
                    name: name, on: json["on"] as? Bool ?? false, value: json["value"] as? Double,
                    key: json["key"] as? String ?? "", text: json["text"] as? String ?? "")
                DispatchQueue.main.async { self.onCommand?(command) }
            default: break
            }
        }
    }
#endif
