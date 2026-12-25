#if !targetEnvironment(macCatalyst)
    import AVFoundation
    import CoreMedia
    import Foundation
    import WebKit

    /// One live picture on the director's wall: a phone filming or the drone. H.264 in, screen out.
    final class WallSource: ObservableObject, Identifiable {
        let id: String
        let isPhone: Bool
        /// A guest without the app: its picture lives in this page (WallGuest).
        var web: WKWebView?
        /// The number of a drone, for its own address.
        var drone = 0
        let layer = AVSampleBufferDisplayLayer()
        @Published var name: String
        @Published var live = false
        @Published var status: [String: Any] = [:]
        @Published var size = CGSize(width: 16, height: 9)

        /// Sends an order to a phone; the drone is only watched.
        var command: (([String: Any]) -> Void)?
        var needKeyframe: (() -> Void)?
        /// Whoever passes this picture on (NetUplink). Network queue.
        var onSample: ((CMSampleBuffer, Bool) -> Void)?

        private var format: CMVideoFormatDescription?
        private var parameterSets: [Data] = []
        private var waitingKey = true
        private var last = Date.distantPast

        init(id: String, name: String, isPhone: Bool) {
            self.id = id
            self.name = name
            self.isPhone = isPhone
            layer.videoGravity = .resizeAspect
        }

        var recording: Bool { status["recording"] as? Bool ?? false }
        var guest: Bool { web != nil }
        /// A drone or a Pocket that someone else's phone passes on.
        var carried: String? { status["kind"] as? String }
        var throughNet: Bool { status["net"] as? Bool ?? false }
        var place: (lat: Double, lon: Double)? {
            guard let lat = (status["lat"] as? NSNumber)?.doubleValue, let lon = (status["lon"] as? NSNumber)?.doubleValue,
                abs(lat) <= 90, abs(lon) <= 180
            else { return nil }
            return (lat, lon)
        }
        private func number(_ key: String) -> Int? { (status[key] as? NSNumber)?.intValue }

        /// A phone with a version before 1.4: it films, but it does not show messages nor hand its camera over.
        var outdated: Bool { isPhone && !guest && !status.isEmpty && status["held"] == nil }

        /// What needs attention before it stops a take.
        var warnings: [String] {
            var out: [String] = []
            if outdated { out.append("Actualiza la app de este móvil") }
            if let battery = number("battery"), (1...20).contains(battery) { out.append("Batería \(battery) %") }
            if let free = number("free_mb"), (1..<5_000).contains(free) {
                out.append("Quedan " + String(format: "%.1f", Double(free) / 1_000) + " GB")
            }
            return out
        }

        /// The value this phone uses for a wanted one: "4K" or "HD" under its own names.
        func offer(_ key: String, like wanted: String) -> String? {
            let row = (status["options"] as? [[String: Any]])?.first { $0["key"] as? String == key }
            let items = row?["items"] as? [[String]] ?? []
            return items.first { item in
                guard let value = item.first else { return false }
                return wanted == "4K" ? value.hasPrefix("4K") : value.contains("1080") || value.contains("HD")
            }?.first
        }

        func rename(_ text: String) {
            WallNames.set(text, for: id)
            if let custom = WallNames.custom(id) { name = custom }
        }

        var elapsed: Int { status["elapsed"] as? Int ?? 0 }
        var photoMode: Bool { status["mode"] as? String == "photo" }

        /// Main thread, about once a second.
        func checkLive() {
            if guest { return }   // its own page says so
            let now = Date().timeIntervalSince(last) < 4
            if live != now { live = now }
        }

        /// Annex B picture, as phones send it. Network queue.
        func annexB(_ data: Data, key: Bool) {
            var units: [Data] = []
            let bytes = [UInt8](data)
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
            for (at, start) in starts.enumerated() {
                let end = at + 1 < starts.count ? starts[at + 1].code : bytes.count
                if end > start.body { units.append(Data(bytes[start.body..<end])) }
            }
            var sets: [Data] = []
            var picture = Data()
            for unit in units {
                switch unit[unit.startIndex] & 0x1F {
                case 7, 8: sets.append(unit)
                case 1, 5, 6:
                    withUnsafeBytes(of: UInt32(unit.count).bigEndian) { picture.append(contentsOf: $0) }
                    picture.append(unit)
                default: break
                }
            }
            if sets.count >= 2 { use(sets) }
            show(picture, key: key)
        }

        /// The decoder configuration an RTMP sender gives once (AVCDecoderConfigurationRecord).
        func configuration(_ record: Data) {
            let bytes = [UInt8](record)
            guard bytes.count > 8 else { return }
            var sets: [Data] = []
            var offset = 6
            func take(_ count: Int) {
                for _ in 0..<count {
                    guard offset + 2 <= bytes.count else { return }
                    let length = Int(bytes[offset]) << 8 | Int(bytes[offset + 1])
                    offset += 2
                    guard length > 0, offset + length <= bytes.count else { return }
                    sets.append(Data(bytes[offset..<offset + length]))
                    offset += length
                }
            }
            take(Int(bytes[5] & 0x1F))
            guard offset < bytes.count else { return }
            let pictures = Int(bytes[offset])
            offset += 1
            take(pictures)
            if sets.count >= 2 { use(sets) }
        }

        private func use(_ sets: [Data]) {
            guard sets != parameterSets || format == nil else { return }
            var made: CMVideoFormatDescription?
            let arrays = sets.map { [UInt8]($0) }
            let sizes = arrays.map(\.count)
            let flat = UnsafeMutablePointer<UInt8>.allocate(capacity: sizes.reduce(0, +))
            defer { flat.deallocate() }
            var pointers: [UnsafePointer<UInt8>] = []
            var offset = 0
            for array in arrays {
                (flat + offset).update(from: array, count: array.count)
                pointers.append(UnsafePointer(flat + offset))
                offset += array.count
            }
            let status = CMVideoFormatDescriptionCreateFromH264ParameterSets(
                allocator: nil, parameterSetCount: arrays.count, parameterSetPointers: pointers,
                parameterSetSizes: sizes, nalUnitHeaderLength: 4, formatDescriptionOut: &made)
            guard status == noErr, let made else { return }
            format = made
            parameterSets = sets
            waitingKey = true
            let box = CMVideoFormatDescriptionGetDimensions(made)
            DispatchQueue.main.async {
                self.size = CGSize(width: CGFloat(box.width), height: CGFloat(box.height))
            }
        }

        /// `picture` holds length-prefixed units, shown as soon as it arrives.
        func show(_ picture: Data, key: Bool) {
            guard let format, !picture.isEmpty else {
                if format == nil { needKeyframe?() }
                return
            }
            if waitingKey, !key { return }
            waitingKey = false
            var block: CMBlockBuffer?
            guard
                CMBlockBufferCreateWithMemoryBlock(
                    allocator: nil, memoryBlock: nil, blockLength: picture.count, blockAllocator: nil,
                    customBlockSource: nil, offsetToData: 0, dataLength: picture.count, flags: 0,
                    blockBufferOut: &block) == noErr, let block
            else { return }
            let copied = picture.withUnsafeBytes { raw in
                CMBlockBufferReplaceDataBytes(
                    with: raw.baseAddress!, blockBuffer: block, offsetIntoDestination: 0, dataLength: picture.count)
            }
            guard copied == noErr else { return }
            var sample: CMSampleBuffer?
            var length = picture.count
            guard
                CMSampleBufferCreateReady(
                    allocator: nil, dataBuffer: block, formatDescription: format, sampleCount: 1,
                    sampleTimingEntryCount: 0, sampleTimingArray: nil, sampleSizeEntryCount: 1,
                    sampleSizeArray: &length, sampleBufferOut: &sample) == noErr, let sample
            else { return }
            if let list = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: true) as? [NSMutableDictionary],
                let first = list.first
            {
                first[kCMSampleAttachmentKey_DisplayImmediately] = true
                if !key { first[kCMSampleAttachmentKey_NotSync] = true }
            }
            onSample?(sample, key)
            DispatchQueue.main.async {
                self.last = Date()
                if !self.live { self.live = true }
                if self.layer.status == .failed || self.layer.requiresFlushToResumeDecoding {
                    self.layer.flush()
                    if !key {
                        self.needKeyframe?()
                        return
                    }
                }
                self.layer.enqueue(sample)
            }
        }
    }
#endif
