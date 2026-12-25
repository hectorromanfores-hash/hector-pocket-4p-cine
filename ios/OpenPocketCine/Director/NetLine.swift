#if !targetEnvironment(macCatalyst)
    import Foundation
    import Network

    /// A connection to this same device that carries one person's frames. Callbacks on the main thread.
    final class NetLine {
        var frame: ((Data) -> Void)?
        var ended: (() -> Void)?
        private let connection: NWConnection
        private let queue = DispatchQueue(label: "hrf.net-line")
        private var over = false

        init(port: UInt16) {
            let tcp = NWProtocolTCP.Options()
            tcp.noDelay = true
            connection = NWConnection(
                host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port) ?? 47990, using: NWParameters(tls: nil, tcp: tcp))
            connection.stateUpdateHandler = { [weak self] state in
                switch state {
                case .failed, .waiting: self?.end()
                default: break
                }
            }
            connection.start(queue: queue)
            read()
        }

        func send(_ body: Data) {
            var out = Data(capacity: body.count + 4)
            withUnsafeBytes(of: UInt32(body.count).bigEndian) { out.append(contentsOf: $0) }
            out.append(body)
            connection.send(content: out, completion: .contentProcessed { _ in })
        }

        func close() {
            ended = nil
            connection.cancel()
        }

        private func end() {
            guard !over else { return }
            over = true
            connection.cancel()
            DispatchQueue.main.async { self.ended?() }
        }

        private func read() {
            connection.receive(minimumIncompleteLength: 4, maximumLength: 4) { [weak self] head, _, _, error in
                guard let self else { return }
                guard let head, head.count == 4, error == nil else { return self.end() }
                let length = head.reduce(0) { $0 << 8 | Int($1) }
                guard (1...65_536).contains(length) else { return self.end() }
                self.connection.receive(minimumIncompleteLength: length, maximumLength: length) { [weak self] body, _, _, error in
                    guard let self else { return }
                    guard let body, body.count == length, error == nil else { return self.end() }
                    let copy = Data(body)
                    DispatchQueue.main.async { self.frame?(copy) }
                    self.read()
                }
            }
        }
    }
#endif
