#if !targetEnvironment(macCatalyst)
    import CoreMedia
    import Foundation
    import UIKit
    import VideoToolbox

    /// Opens the picture of a drone (H.264) or a Pocket (H.265) to make a lighter copy of it.
    final class NetDecoder {
        private let queue = DispatchQueue(label: "hrf.net-decoder")
        private var session: VTDecompressionSession?
        private var format: CMVideoFormatDescription?
        private var sets: [UInt8: Data] = [:]
        private var waitingKey = true
        /// The pixels, on this object's own queue.
        var output: ((CVPixelBuffer) -> Void)?

        func close() {
            queue.async {
                if let session = self.session { VTDecompressionSessionInvalidate(session) }
                self.session = nil
                self.output = nil
            }
        }

        /// A picture ready to show, as the wall makes them for a drone.
        func sample(_ sample: CMSampleBuffer, key: Bool) {
            queue.async {
                guard let format = CMSampleBufferGetFormatDescription(sample) else { return }
                self.use(format)
                self.decode(sample, key: key)
            }
        }

        /// One H.265 access unit with start codes, as the Pocket sends them.
        func hevc(_ bytes: [UInt8]) {
            queue.async {
                var starts: [(code: Int, body: Int)] = []
                var index = 0
                while index + 2 < bytes.count {
                    if bytes[index] == 0, bytes[index + 1] == 0, bytes[index + 2] == 1 {
                        starts.append((index > 0 && bytes[index - 1] == 0 ? index - 1 : index, index + 3))
                        index += 3
                    } else {
                        index += 1
                    }
                }
                var picture = Data()
                var key = false, fresh = false
                for (at, start) in starts.enumerated() {
                    let end = at + 1 < starts.count ? starts[at + 1].code : bytes.count
                    guard end > start.body else { continue }
                    let type = bytes[start.body] >> 1 & 0x3F
                    switch type {
                    case 32, 33, 34:
                        let unit = Data(bytes[start.body..<end])
                        if self.sets[type] != unit {
                            self.sets[type] = unit
                            fresh = true
                        }
                    case 0...31:
                        if (16...23).contains(type) { key = true }
                        withUnsafeBytes(of: UInt32(end - start.body).bigEndian) { picture.append(contentsOf: $0) }
                        picture.append(contentsOf: bytes[start.body..<end])
                    default: break
                    }
                }
                if fresh || self.format == nil, let made = self.describe() { self.use(made) }
                guard let format = self.format, !picture.isEmpty, let sample = Self.wrap(picture, format) else { return }
                self.decode(sample, key: key)
            }
        }

        private func describe() -> CMVideoFormatDescription? {
            guard let vps = sets[32], let sps = sets[33], let pps = sets[34] else { return nil }
            var made: CMVideoFormatDescription?
            let all = [UInt8](vps) + [UInt8](sps) + [UInt8](pps)
            let status = all.withUnsafeBufferPointer { flat -> OSStatus in
                let base = flat.baseAddress!
                let pointers = [base, base + vps.count, base + vps.count + sps.count]
                return CMVideoFormatDescriptionCreateFromHEVCParameterSets(
                    allocator: nil, parameterSetCount: 3, parameterSetPointers: pointers,
                    parameterSetSizes: [vps.count, sps.count, pps.count], nalUnitHeaderLength: 4, extensions: nil,
                    formatDescriptionOut: &made)
            }
            return status == noErr ? made : nil
        }

        private static func wrap(_ picture: Data, _ format: CMVideoFormatDescription) -> CMSampleBuffer? {
            var block: CMBlockBuffer?
            guard
                CMBlockBufferCreateWithMemoryBlock(
                    allocator: nil, memoryBlock: nil, blockLength: picture.count, blockAllocator: nil,
                    customBlockSource: nil, offsetToData: 0, dataLength: picture.count, flags: 0,
                    blockBufferOut: &block) == noErr, let block
            else { return nil }
            let copied = picture.withUnsafeBytes { raw in
                CMBlockBufferReplaceDataBytes(
                    with: raw.baseAddress!, blockBuffer: block, offsetIntoDestination: 0, dataLength: picture.count)
            }
            var sample: CMSampleBuffer?
            var length = picture.count
            guard copied == noErr,
                CMSampleBufferCreateReady(
                    allocator: nil, dataBuffer: block, formatDescription: format, sampleCount: 1,
                    sampleTimingEntryCount: 0, sampleTimingArray: nil, sampleSizeEntryCount: 1,
                    sampleSizeArray: &length, sampleBufferOut: &sample) == noErr
            else { return nil }
            return sample
        }

        private func use(_ next: CMVideoFormatDescription) {
            if let format, CMFormatDescriptionEqual(format, otherFormatDescription: next), session != nil { return }
            if let session { VTDecompressionSessionInvalidate(session) }
            session = nil
            format = next
            waitingKey = true
            let attributes: [CFString: Any] = [
                kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
                kCVPixelBufferIOSurfacePropertiesKey: [CFString: Any](),
            ]
            var made: VTDecompressionSession?
            VTDecompressionSessionCreate(
                allocator: nil, formatDescription: next, decoderSpecification: nil,
                imageBufferAttributes: attributes as CFDictionary, outputCallback: nil, decompressionSessionOut: &made)
            session = made
        }

        private func decode(_ sample: CMSampleBuffer, key: Bool) {
            guard let session, key || !waitingKey else { return }
            waitingKey = false
            let status = VTDecompressionSessionDecodeFrame(session, sampleBuffer: sample, flags: [], infoFlagsOut: nil) {
                [weak self] status, _, image, _, _ in
                if status == noErr, let image { self?.output?(image) }
            }
            guard status != noErr else { return }
            // The app was in the background or a piece was lost: begin again on a key picture.
            VTDecompressionSessionInvalidate(session)
            self.session = nil
            let next = format
            format = nil
            if let next { use(next) }
        }
    }

    /// Shows the director, through the internet, one camera that is linked to this phone.
    @MainActor final class NetUplink {
        enum Kind: String { case drone, pocket }

        let key: String
        let kind: Kind
        let decoder = NetDecoder()
        /// Its own part of the report: recording, battery…
        var report: () -> [String: Any] = { [:] }
        var command: (PhoneCommand) -> Void = { _ in }
        private(set) var state = "Buscando al director…"
        private(set) var watched = false
        /// Pictures opened so far; none means that the camera has to send a whole one.
        private(set) var pictures = 0
        private let encoder = PhoneMonitorEncoder()
        private var name: String
        private var open = false
        private(set) var refused = false

        init(key: String, kind: Kind, name: String) {
            self.key = key
            self.kind = kind
            self.name = name
            encoder.setRate(1_200_000)
            decoder.output = { [weak self, encoder] image in
                encoder.encode(image, at: CMClockGetTime(CMClockGetHostTimeClock()))
                DispatchQueue.main.async { self?.pictures += 1 }
            }
            encoder.output = { [weak self] data, isKey, micros in
                var payload = Data(capacity: data.count + 9)
                payload.append(isKey ? 1 : 0)
                withUnsafeBytes(of: micros.bigEndian) { payload.append(contentsOf: $0) }
                payload.append(data)
                DispatchQueue.main.async { self?.show(payload) }
            }
            NetMember.shared.link(key) { [weak self] event in self?.handle(event) }
        }

        private func show(_ payload: Data) {
            guard open, watched else { return }
            NetMember.shared.send(key, .video, payload)
        }

        private func json(_ kind: PhoneWire.Kind, _ value: [String: Any]) {
            guard let data = try? JSONSerialization.data(withJSONObject: value) else { return }
            NetMember.shared.send(key, kind, data)
        }

        func tick() {
            guard open, !refused else { return }
            var status: [String: Any] = ["recording": false, "elapsed": 0, "held": false, "kind": kind.rawValue, "net": true]
            status.merge(Whereabouts.shared.status) { _, new in new }
            status.merge(report()) { _, new in new }
            json(.status, status)
        }

        func close() {
            NetMember.shared.close(key)
            decoder.close()
            encoder.output = nil
        }

        private func handle(_ event: NetPipe.Event) {
            switch event {
            case .open:
                open = true
                refused = false
                state = "Falta que te acepte"
                json(.hello, [
                    "v": PhoneWire.version, "id": PhoneLink.deviceID + "-" + key, "name": name,
                    "app": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "",
                ])
                tick()
            case .shut:
                open = false
                watched = false
                if !refused { state = "Buscando al director…" }
            case .alone: if !open, !refused { state = "No está conectado" }
            case .rate(let rate): encoder.setRate(rate)
            case .key: encoder.requestKeyframe()
            case .data(let body):
                guard let first = body.first, let kind = PhoneWire.Kind(rawValue: first) else { return }
                let json = (try? JSONSerialization.jsonObject(with: body.dropFirst())) as? [String: Any] ?? [:]
                if kind == .watching {
                    if json["refused"] as? Bool == true {
                        refused = true
                        watched = false
                        state = "No te ha aceptado"
                        NetMember.shared.close(key)
                    } else {
                        watched = json["wait"] as? Bool != true
                        state = watched ? "Te está viendo" : "Falta que te acepte"
                        if watched { encoder.requestKeyframe() }
                    }
                } else if kind == .command, let name = json["cmd"] as? String {
                    if name == "keyframe" {
                        encoder.requestKeyframe()
                    } else {
                        command(PhoneCommand(
                            name: name, on: json["on"] as? Bool ?? false, value: json["value"] as? Double,
                            key: json["key"] as? String ?? "", text: json["text"] as? String ?? ""))
                    }
                }
            default: break
            }
        }
    }
#endif
