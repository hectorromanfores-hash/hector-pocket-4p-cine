#if !targetEnvironment(macCatalyst)
    import Foundation
    import Network
    import UIKit

    /// Reads exact amounts from a connection, one request at a time.
    private final class WallReader {
        let connection: NWConnection
        var failed: (() -> Void)?

        init(_ connection: NWConnection) { self.connection = connection }

        func read(_ count: Int, _ next: @escaping (Data) -> Void) {
            guard count > 0 else {
                next(Data())
                return
            }
            connection.receive(minimumIncompleteLength: count, maximumLength: count) { [weak self] data, _, _, error in
                guard let data, data.count == count, error == nil else {
                    self?.failed?()
                    return
                }
                next(Data(data))
            }
        }
    }

    struct WallRequest: Identifiable, Equatable {
        var id: String
        var name: String
    }

    /// Announces this device as a director and receives the phones that accept it (PhoneWire).
    final class WallPhones {
        var changed: (([WallSource]) -> Void)?
        /// Phones waiting for the director's yes.
        var asked: (([WallRequest]) -> Void)?

        private static let port: NWEndpoint.Port = 47990
        /// Where it really listens, for the people who come through the internet (WallNet). Main thread.
        private(set) var door: UInt16 = 47990
        /// How many phones fit beside the other cameras. Main thread writes, this queue reads.
        private var limit = 6
        private let queue = DispatchQueue(label: "hrf.wall.phones")
        private var listener: NWListener?
        private var links: [String: (source: WallSource, connection: NWConnection)] = [:]
        private var order: [String] = []
        private var names: [String: String] = [:]
        private var running = false
        private var waiting: [(request: WallRequest, hello: Data, connection: NWConnection, admit: (String?) -> Void)] = []
        private var refused: Set<String> = []
        private static let acceptedKey = "hrf.wall-accepted"
        private var accepted: Set<String> {
            get { Set(UserDefaults.standard.stringArray(forKey: Self.acceptedKey) ?? []) }
            set { UserDefaults.standard.set(Array(newValue), forKey: Self.acceptedKey) }
        }

        func setLimit(_ count: Int) { queue.async { self.limit = max(0, count) } }

        func answer(_ id: String, allow: Bool) {
            queue.async {
                guard let index = self.waiting.firstIndex(where: { $0.request.id == id }) else { return }
                let entry = self.waiting.remove(at: index)
                if allow {
                    self.accepted.insert(id)
                    entry.admit(self.join(entry.hello, entry.connection))
                } else {
                    self.refused.insert(id)
                    self.refuse(entry.connection)
                    entry.admit(nil)
                }
                self.publishRequests()
            }
        }

        /// Takes a phone off the wall; it can ask again.
        func dismiss(_ id: String) {
            queue.async {
                self.accepted.remove(id)
                guard let link = self.links[id] else { return }
                self.links[id] = nil
                self.order.removeAll { $0 == id }
                self.refuse(link.connection)
                self.publish()
            }
        }

        private func refuse(_ connection: NWConnection) {
            let json: [String: Any] = ["v": PhoneWire.version, "refused": true]
            let data = (try? JSONSerialization.data(withJSONObject: json)) ?? Data()
            connection.send(
                content: PhoneWire.frame(.watching, data), completion: .contentProcessed { _ in connection.cancel() })
        }

        private func publishRequests() {
            let requests = waiting.map(\.request)
            DispatchQueue.main.async { self.asked?(requests) }
        }

        func start() {
            queue.async {
                self.running = true
                self.refused.removeAll()
                self.listen(on: Self.port)
            }
        }

        func stop() {
            queue.async {
                self.running = false
                self.listener?.cancel()
                self.listener = nil
                self.links.values.forEach { $0.connection.cancel() }
                self.links.removeAll()
                self.order.removeAll()
                self.waiting.forEach { $0.connection.cancel() }
                self.waiting.removeAll()
                self.publish()
                self.publishRequests()
            }
        }

        private func listen(on port: NWEndpoint.Port) {
            guard running, listener == nil else { return }
            let tcp = NWProtocolTCP.Options()
            tcp.noDelay = true
            tcp.enableKeepalive = true
            tcp.keepaliveIdle = 3
            tcp.keepaliveInterval = 2
            tcp.keepaliveCount = 3
            let parameters = NWParameters(tls: nil, tcp: tcp)
            parameters.allowLocalEndpointReuse = true
            guard let listener = try? NWListener(using: parameters, on: port) else {
                if port != .any { listen(on: .any) }
                return
            }
            let device = UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"
            listener.service = NWListener.Service(name: "Director \(device)", type: PhoneWire.service)
            listener.newConnectionHandler = { [weak self] connection in self?.accept(connection) }
            listener.stateUpdateHandler = { [weak self] state in
                guard let self else { return }
                if case .ready = state, let port = self.listener?.port?.rawValue { DispatchQueue.main.async { self.door = port } }
                guard case .failed = state else { return }
                self.listener?.cancel()
                self.listener = nil
                self.queue.asyncAfter(deadline: .now() + 2) { self.listen(on: .any) }
            }
            self.listener = listener
            listener.start(queue: queue)
        }

        private func accept(_ connection: NWConnection) {
            let reader = WallReader(connection)
            var key: String?
            reader.failed = { [weak self] in
                connection.cancel()
                if let self, self.waiting.contains(where: { $0.connection === connection }) {
                    self.waiting.removeAll { $0.connection === connection }
                    self.publishRequests()
                }
                guard let self, let id = key, self.links[id]?.connection === connection else { return }
                self.links[id] = nil
                self.order.removeAll { $0 == id }
                self.publish()
            }
            connection.stateUpdateHandler = { state in
                if case .failed = state { reader.failed?() }
            }
            connection.start(queue: queue)
            func step() {
                reader.read(4) { head in
                    let length = head.reduce(0) { $0 << 8 | Int($1) }
                    guard (1...8_000_000).contains(length) else {
                        reader.failed?()
                        return
                    }
                    reader.read(length) { [weak self] body in
                        guard let self, let kind = PhoneWire.Kind(rawValue: body[0]) else {
                            reader.failed?()
                            return
                        }
                        let payload = Data(body.dropFirst())
                        if let id = key {
                            self.handle(kind, payload, id)
                        } else if kind == .hello, !self.waiting.contains(where: { $0.connection === connection }),
                            let request = Self.request(payload)
                        {
                            if self.accepted.contains(request.id) {
                                guard let id = self.join(payload, connection) else {
                                    reader.failed?()
                                    return
                                }
                                key = id
                            } else if self.refused.contains(request.id) {
                                self.refuse(connection)
                                return
                            } else {
                                // One request per phone: the newest connection replaces the old one.
                                for old in self.waiting where old.request.id == request.id { old.connection.cancel() }
                                self.waiting.removeAll { $0.request.id == request.id }
                                self.waiting.append((request, payload, connection, { key = $0 }))
                                let json: [String: Any] = ["v": PhoneWire.version, "wait": true]
                                let data = (try? JSONSerialization.data(withJSONObject: json)) ?? Data()
                                connection.send(content: PhoneWire.frame(.watching, data), completion: .contentProcessed { _ in })
                                self.publishRequests()
                            }
                        } else if self.waiting.contains(where: { $0.connection === connection }) {
                            // Its picture is not looked at until the director says yes.
                        } else {
                            reader.failed?()
                            return
                        }
                        step()
                    }
                }
            }
            step()
        }

        private static func request(_ payload: Data) -> WallRequest? {
            guard let hello = (try? JSONSerialization.jsonObject(with: payload)) as? [String: Any],
                let id = hello["id"] as? String, !id.isEmpty
            else { return nil }
            return WallRequest(id: id, name: String((hello["name"] as? String ?? "Móvil").prefix(40)))
        }

        private func join(_ payload: Data, _ connection: NWConnection) -> String? {
            guard let hello = (try? JSONSerialization.jsonObject(with: payload)) as? [String: Any],
                let id = hello["id"] as? String, !id.isEmpty
            else { return nil }
            let old = links[id]
            guard old != nil || links.count < limit else {
                refuse(connection)
                return nil
            }
            let model = String((hello["name"] as? String ?? "Móvil").prefix(40))
            if let custom = WallNames.custom(id) {
                names[id] = custom
            } else if names[id] == nil {
                var name = model
                var number = 2
                while names.values.contains(name) {
                    name = "\(model) \(number)"
                    number += 1
                }
                names[id] = name
            }
            let source = old?.source ?? WallSource(id: id, name: names[id] ?? model, isPhone: true)
            let send: ([String: Any], PhoneWire.Kind) -> Void = { [weak connection] json, kind in
                guard let data = try? JSONSerialization.data(withJSONObject: json) else { return }
                connection?.send(content: PhoneWire.frame(kind, data), completion: .contentProcessed { _ in })
            }
            source.command = { send($0, .command) }
            source.needKeyframe = { send(["cmd": "keyframe"], .command) }
            links[id] = (source, connection)
            old?.connection.cancel()
            if !order.contains(id) { order.append(id) }
            send(["v": PhoneWire.version], .watching)
            send(["cmd": "keyframe"], .command)
            publish()
            return id
        }

        private func handle(_ kind: PhoneWire.Kind, _ payload: Data, _ id: String) {
            guard let source = links[id]?.source else { return }
            switch kind {
            case .video where payload.count > 9:
                source.annexB(Data(payload.dropFirst(9)), key: payload[0] & 1 == 1)
            case .status:
                if let json = (try? JSONSerialization.jsonObject(with: payload)) as? [String: Any] {
                    DispatchQueue.main.async { source.status = json }
                }
            default: break
            }
        }

        private func publish() {
            let sources = order.compactMap { links[$0]?.source }
            DispatchQueue.main.async { self.changed?(sources) }
        }
    }

    /// Just enough of an RTMP server for DJI Fly's livestreams. Each drone has its own address:
    /// live/dron, live/dron2…
    final class WallDrone {
        static let port: UInt16 = 1935
        private(set) var sources: [WallSource] = []   // main thread
        private var table: [Int: WallSource] = [:]     // this queue
        private let queue = DispatchQueue(label: "hrf.wall.drone")
        private var listener: NWListener?
        private var sessions: [RTMPSession] = []
        private var running = false

        static func path(_ number: Int) -> String { number == 1 ? "live/dron" : "live/dron\(number)" }

        func add() {
            let number = (1...9).first { n in !sources.contains { $0.drone == n } } ?? 9
            let id = "dron\(number)"
            let source = WallSource(id: id, name: WallNames.custom(id) ?? (number == 1 ? "Dron" : "Dron \(number)"), isPhone: false)
            source.drone = number
            sources.append(source)
            queue.async { self.table[number] = source }
            start()
        }

        func remove(_ id: String) {
            guard let source = sources.first(where: { $0.id == id }) else { return }
            sources.removeAll { $0.id == id }
            queue.async {
                self.table[source.drone] = nil
                for session in self.sessions where session.source === source { session.close() }
                self.sessions.removeAll { $0.source === source }
            }
            if sources.isEmpty { stop() }
        }

        func start() {
            queue.async {
                self.running = true
                self.listen()
            }
        }

        func stop() {
            queue.async {
                self.running = false
                self.listener?.cancel()
                self.listener = nil
                self.sessions.forEach { $0.close() }
                self.sessions.removeAll()
            }
        }

        private func listen() {
            guard running, listener == nil, let port = NWEndpoint.Port(rawValue: Self.port) else { return }
            let parameters = NWParameters.tcp
            parameters.allowLocalEndpointReuse = true
            guard let listener = try? NWListener(using: parameters, on: port) else { return }
            listener.newConnectionHandler = { [weak self] connection in
                guard let self else { return }
                self.sessions.removeAll(where: \.closed)
                let session = RTMPSession(connection, queue: self.queue)
                session.claim = { [weak self, weak session] path in
                    guard let self, let session else { return nil }
                    let number = Int(path.reversed().prefix { $0.isNumber }.reversed().map(String.init).joined()) ?? 1
                    // An address nobody asked for goes to the only drone there is.
                    guard let source = self.table[number] ?? (self.table.count == 1 ? self.table.values.first : nil)
                    else { return nil }
                    // The newest sender wins: a controller that reconnects.
                    for old in self.sessions where old !== session && old.source === source { old.close() }
                    return source
                }
                self.sessions.append(session)
                session.start()
            }
            listener.stateUpdateHandler = { [weak self] state in
                guard let self, case .failed = state else { return }
                self.listener?.cancel()
                self.listener = nil
                self.queue.asyncAfter(deadline: .now() + 2) { self.listen() }
            }
            self.listener = listener
            listener.start(queue: queue)
        }

        /// This device's address for the controller: its Wi-Fi or, sharing its data, its own network.
        /// Sharing its data, its network appears when the first one joins, always with the same address.
        static var address: String? { address(on: "bridge") ?? (sharing ? "172.20.10.1" : address(on: "en0")) }
        static var sharing = false
        /// Someone is already on this device's hotspot (iOS does not say it before).
        static var hosting: Bool { address(on: "bridge") != nil }

        private static func address(on wanted: String) -> String? {
            var list: UnsafeMutablePointer<ifaddrs>?
            guard getifaddrs(&list) == 0 else { return nil }
            defer { freeifaddrs(list) }
            var item = list
            while let current = item {
                defer { item = current.pointee.ifa_next }
                guard let address = current.pointee.ifa_addr, address.pointee.sa_family == UInt8(AF_INET),
                    String(cString: current.pointee.ifa_name).hasPrefix(wanted)
                else { continue }
                var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                if getnameinfo(address, socklen_t(address.pointee.sa_len), &host, socklen_t(host.count), nil, 0, NI_NUMERICHOST) == 0 {
                    return String(cString: host)
                }
            }
            return nil
        }
    }

    private final class RTMPSession {
        private struct Stream {
            var stamp: [UInt8] = [0, 0, 0]
            var length = 0
            var type: UInt8 = 0
            var id: [UInt8] = [0, 0, 0, 0]
            var extended = false
            var body = Data()
        }

        private let connection: NWConnection
        private(set) var source: WallSource?
        /// Which drone publishes at this address; nil refuses it.
        var claim: ((String) -> WallSource?)?
        private var app = ""
        private let queue: DispatchQueue
        private var streams: [Int: Stream] = [:]
        private var chunk = 128
        private var received = 0
        private var acknowledged = 0
        private(set) var closed = false

        init(_ connection: NWConnection, queue: DispatchQueue) {
            self.connection = connection
            self.queue = queue
        }

        func close() {
            closed = true
            connection.cancel()
        }

        func start() {
            connection.start(queue: queue)
            // C0 + C1, answered with S0 + S1 + S2; then C2.
            read(1537) { hello in
                guard hello[0] == 3 else {
                    self.close()
                    return
                }
                var reply = Data([3])
                reply.append(Data(count: 8))
                reply.append(Data((0..<1528).map { _ in UInt8.random(in: 0...255) }))
                reply.append(Data(hello.dropFirst()))
                self.send(reply)
                self.read(1536) { _ in self.next() }
            }
        }

        private func read(_ count: Int, _ done: @escaping (Data) -> Void) {
            guard !closed else { return }
            guard count > 0 else {
                done(Data())
                return
            }
            connection.receive(minimumIncompleteLength: count, maximumLength: count) { data, _, _, error in
                guard let data, data.count == count, error == nil else {
                    self.close()
                    return
                }
                self.received += count
                if self.received - self.acknowledged > 1_000_000 {
                    self.acknowledged = self.received
                    self.message(type: 3, Self.big32(UInt32(truncatingIfNeeded: self.received)))
                }
                done(Data(data))
            }
        }

        private func send(_ data: Data) { connection.send(content: data, completion: .contentProcessed { _ in }) }

        private static func big32(_ value: UInt32) -> Data { withUnsafeBytes(of: value.bigEndian) { Data($0) } }

        // MARK: chunks in

        private func next() {
            read(1) { first in
                let kind = Int(first[0] >> 6), low = Int(first[0] & 0x3F)
                switch low {
                case 0: self.read(1) { self.header(kind, 64 + Int($0[0])) }
                case 1: self.read(2) { self.header(kind, 64 + Int($0[0]) + Int($0[1]) * 256) }
                default: self.header(kind, low)
                }
            }
        }

        private func header(_ kind: Int, _ id: Int) {
            read([11, 7, 3, 0][kind]) { bytes in
                var stream = self.streams[id] ?? Stream()
                if kind < 3 {
                    stream.stamp = [bytes[0], bytes[1], bytes[2]]
                    stream.extended = stream.stamp == [0xFF, 0xFF, 0xFF]
                }
                if kind < 2 {
                    stream.length = Int(bytes[3]) << 16 | Int(bytes[4]) << 8 | Int(bytes[5])
                    stream.type = bytes[6]
                }
                if kind == 0 { stream.id = [bytes[7], bytes[8], bytes[9], bytes[10]] }
                if kind < 3 { stream.body = Data() }
                guard stream.length <= 8_000_000 else {
                    self.close()
                    return
                }
                self.read(stream.extended ? 4 : 0) { _ in
                    let part = min(self.chunk, stream.length - stream.body.count)
                    self.read(part) { data in
                        stream.body.append(data)
                        if stream.body.count >= stream.length {
                            let body = stream.body
                            stream.body = Data()
                            self.streams[id] = stream
                            self.handle(stream.type, body)
                        } else {
                            self.streams[id] = stream
                        }
                        self.next()
                    }
                }
            }
        }

        private func handle(_ type: UInt8, _ body: Data) {
            switch type {
            case 1 where body.count >= 4:
                let size = body.prefix(4).reduce(0) { $0 << 8 | Int($1) } & 0x7FFF_FFFF
                if (1...8_000_000).contains(size) { chunk = size }
            case 9: video(body)
            case 20: order(body)
            case 17: order(Data(body.dropFirst()))
            default: break
            }
        }

        /// FLV video tag with H.264: a configuration record once, then length-prefixed pictures.
        private func video(_ body: Data) {
            guard body.count > 5, body[0] & 0x80 == 0, body[0] & 0x0F == 7 else { return }
            let content = Data(body.dropFirst(5))
            if body[1] == 0 {
                source?.configuration(content)
            } else if body[1] == 1 {
                source?.show(content, key: body[0] >> 4 == 1)
            }
        }

        // MARK: orders (AMF0)

        private func order(_ body: Data) {
            let bytes = [UInt8](body)
            guard bytes.count > 3, bytes[0] == 2 else { return }
            let length = Int(bytes[1]) << 8 | Int(bytes[2])
            guard bytes.count >= 3 + length + 9, bytes[3 + length] == 0 else { return }
            let name = String(decoding: bytes[3..<3 + length], as: UTF8.self)
            let number = Data(bytes[(3 + length)..<(3 + length + 9)])   // the transaction, sent back as it came
            switch name {
            case "connect":
                app = Self.value("app", in: bytes) ?? ""
                message(type: 5, Self.big32(2_500_000))
                message(type: 6, Self.big32(2_500_000) + Data([2]))
                message(type: 1, Self.big32(4096))
                command(
                    "_result", number, [("fmsVer", "FMS/3,0,1,123")],
                    [("level", "status"), ("code", "NetConnection.Connect.Success"), ("description", "OK")])
            case "createStream":
                message(type: 20, Self.text("_result") + number + Data([5]) + Self.double(1), stream: 0)
            case "publish":
                // After the number: null, then the stream's name.
                var at = 3 + length + 9
                if at < bytes.count, bytes[at] == 5 { at += 1 }
                var stream = ""
                if at + 3 <= bytes.count, bytes[at] == 2 {
                    let size = Int(bytes[at + 1]) << 8 | Int(bytes[at + 2])
                    if at + 3 + size <= bytes.count { stream = String(decoding: bytes[(at + 3)..<(at + 3 + size)], as: UTF8.self) }
                }
                let path = (app + "/" + stream).split(separator: "?").first.map(String.init) ?? ""
                source = claim?(path.trimmingCharacters(in: CharacterSet(charactersIn: "/")))
                guard source != nil else {
                    close()
                    return
                }
                let zero = Self.double(0)
                var out = Self.text("onStatus")
                out.append(zero)
                out.append(5)
                out.append(Self.object([("level", "status"), ("code", "NetStream.Publish.Start"), ("description", "OK")]))
                message(type: 20, out, stream: 1)
            case "deleteStream", "FCUnpublish": break
            default: break
            }
        }

        /// A text property of an AMF0 object, found by its name.
        private static func value(_ name: String, in bytes: [UInt8]) -> String? {
            let key = [0, UInt8(name.utf8.count)] + Array(name.utf8) + [2]
            guard bytes.count > key.count + 2 else { return nil }
            for start in 0..<(bytes.count - key.count - 2) where Array(bytes[start..<(start + key.count)]) == key {
                let at = start + key.count
                let size = Int(bytes[at]) << 8 | Int(bytes[at + 1])
                guard at + 2 + size <= bytes.count else { return nil }
                return String(decoding: bytes[(at + 2)..<(at + 2 + size)], as: UTF8.self)
            }
            return nil
        }

        private static func text(_ value: String) -> Data {
            let raw = Data(value.utf8)
            return Data([2, UInt8(raw.count >> 8), UInt8(raw.count & 0xFF)]) + raw
        }

        private static func double(_ value: Double) -> Data {
            Data([0]) + withUnsafeBytes(of: value.bitPattern.bigEndian) { Data($0) }
        }

        private static func object(_ pairs: [(String, String)]) -> Data {
            var out = Data([3])
            for (key, value) in pairs {
                let raw = Data(key.utf8)
                out.append(contentsOf: [UInt8(raw.count >> 8), UInt8(raw.count & 0xFF)])
                out.append(raw)
                out.append(text(value))
            }
            out.append(contentsOf: [0, 0, 9])
            return out
        }

        private func command(_ name: String, _ number: Data, _ first: [(String, String)], _ second: [(String, String)]) {
            message(type: 20, Self.text(name) + number + Self.object(first) + Self.object(second), stream: 0)
        }

        private var outChunk = 128

        private func message(type: UInt8, _ body: Data, stream: UInt8 = 0) {
            let channel: UInt8 = type == 20 ? 3 : 2
            var out = Data([channel, 0, 0, 0, UInt8(body.count >> 16 & 0xFF), UInt8(body.count >> 8 & 0xFF), UInt8(body.count & 0xFF), type, stream, 0, 0, 0])
            var offset = 0
            while offset < body.count {
                if offset > 0 { out.append(0xC0 | channel) }
                let end = min(offset + outChunk, body.count)
                out.append(body.subdata(in: offset..<end))
                offset = end
            }
            send(out)
            if type == 1 { outChunk = 4096 }
        }
    }
#endif
