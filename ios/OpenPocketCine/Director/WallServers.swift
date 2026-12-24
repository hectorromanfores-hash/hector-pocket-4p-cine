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

    /// Announces this device as a director and receives the phones that accept it (PhoneWire).
    final class WallPhones {
        var changed: (([WallSource]) -> Void)?
        var failed: ((String) -> Void)?

        private static let port: NWEndpoint.Port = 47990
        private static let limit = 3
        private let queue = DispatchQueue(label: "hrf.wall.phones")
        private var listener: NWListener?
        private var links: [String: (source: WallSource, connection: NWConnection)] = [:]
        private var order: [String] = []
        private var names: [String: String] = [:]
        private var running = false

        func start() {
            queue.async {
                self.running = true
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
                self.publish()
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
                guard let self, case .failed = state else { return }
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
                        } else if kind == .hello, let id = self.join(payload, connection) {
                            key = id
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

        private func join(_ payload: Data, _ connection: NWConnection) -> String? {
            guard let hello = (try? JSONSerialization.jsonObject(with: payload)) as? [String: Any],
                let id = hello["id"] as? String, !id.isEmpty
            else { return nil }
            let old = links[id]
            guard old != nil || links.count < Self.limit else { return nil }
            let model = String((hello["name"] as? String ?? "Móvil").prefix(40))
            if names[id] == nil {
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

    /// Just enough of an RTMP server for one sender: DJI Fly's livestream to a custom address.
    final class WallDrone {
        static let port: UInt16 = 1935
        let source = WallSource(id: "dron", name: "Dron", isPhone: false)
        private let queue = DispatchQueue(label: "hrf.wall.drone")
        private var listener: NWListener?
        private var session: RTMPSession?
        private var running = false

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
                self.session?.close()
                self.session = nil
            }
        }

        private func listen() {
            guard running, listener == nil, let port = NWEndpoint.Port(rawValue: Self.port) else { return }
            let parameters = NWParameters.tcp
            parameters.allowLocalEndpointReuse = true
            guard let listener = try? NWListener(using: parameters, on: port) else { return }
            listener.newConnectionHandler = { [weak self] connection in
                guard let self else { return }
                self.session?.close()   // the newest sender wins: a controller that reconnects
                let session = RTMPSession(connection, source: self.source, queue: self.queue)
                self.session = session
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

        /// This device's address on the Wi-Fi, for the controller.
        static var address: String? {
            var list: UnsafeMutablePointer<ifaddrs>?
            guard getifaddrs(&list) == 0 else { return nil }
            defer { freeifaddrs(list) }
            var item = list
            while let current = item {
                defer { item = current.pointee.ifa_next }
                guard let address = current.pointee.ifa_addr, address.pointee.sa_family == UInt8(AF_INET),
                    String(cString: current.pointee.ifa_name) == "en0"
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
        private let source: WallSource
        private let queue: DispatchQueue
        private var streams: [Int: Stream] = [:]
        private var chunk = 128
        private var received = 0
        private var acknowledged = 0
        private var closed = false

        init(_ connection: NWConnection, source: WallSource, queue: DispatchQueue) {
            self.connection = connection
            self.source = source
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
                source.configuration(content)
            } else if body[1] == 1 {
                source.show(content, key: body[0] >> 4 == 1)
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
                message(type: 5, Self.big32(2_500_000))
                message(type: 6, Self.big32(2_500_000) + Data([2]))
                message(type: 1, Self.big32(4096))
                command(
                    "_result", number, [("fmsVer", "FMS/3,0,1,123")],
                    [("level", "status"), ("code", "NetConnection.Connect.Success"), ("description", "OK")])
            case "createStream":
                message(type: 20, Self.text("_result") + number + Data([5]) + Self.double(1), stream: 0)
            case "publish":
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
