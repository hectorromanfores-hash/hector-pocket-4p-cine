#if !targetEnvironment(macCatalyst)
    import CoreMedia
    import CoreVideo
    import Foundation
    import VideoToolbox

    /// A light H.264 copy of the camera picture for the director. The recording never passes here.
    /// Used from the video output's queue only, except `requestKeyframe`.
    final class PhoneMonitorEncoder {
        var output: ((_ annexB: Data, _ key: Bool, _ micros: UInt64) -> Void)?

        private var session: VTCompressionSession?
        private var transfer: VTPixelTransferSession?
        private var size = (width: 0, height: 0)
        private let lock = NSLock()
        private var wantsKey = true
        private var lastTime = CMTime.invalid
        private var rate = PhoneMonitorEncoder.nearby
        private var applied = 0

        /// On the same Wi-Fi there is room to spare; through the internet the link says how much.
        static let nearby = 3_500_000

        func setRate(_ bits: Int) {
            lock.lock()
            rate = max(200_000, bits)
            lock.unlock()
        }

        func requestKeyframe() {
            lock.lock()
            wantsKey = true
            lock.unlock()
        }

        func encode(_ sample: CMSampleBuffer) {
            guard let source = CMSampleBufferGetImageBuffer(sample) else { return }
            encode(source, at: CMSampleBufferGetPresentationTimeStamp(sample))
        }

        func encode(_ source: CVPixelBuffer, at time: CMTime) {
            // At most 30 pictures a second, whatever the recording rate.
            if lastTime.isValid, CMTimeGetSeconds(CMTimeSubtract(time, lastTime)) < 0.030 { return }
            lastTime = time

            lock.lock()
            let rate = self.rate
            lock.unlock()
            // A narrow network gets a smaller picture rather than a broken one.
            let side = rate >= 900_000 ? 1280.0 : rate >= 450_000 ? 960.0 : 640.0
            let width = CVPixelBufferGetWidth(source), height = CVPixelBufferGetHeight(source)
            let scale = min(1, side / Double(max(width, height)))
            let target = (width: Int(Double(width) * scale) / 2 * 2, height: Int(Double(height) * scale) / 2 * 2)
            if session == nil || target != size { open(target) }
            if let session, applied != rate {
                applied = rate
                VTSessionSetProperty(session, key: kVTCompressionPropertyKey_AverageBitRate, value: NSNumber(value: rate))
            }
            guard let session, let transfer, let pool = VTCompressionSessionGetPixelBufferPool(session) else { return }

            var scaled: CVPixelBuffer?
            CVPixelBufferPoolCreatePixelBuffer(nil, pool, &scaled)
            guard let scaled, VTPixelTransferSessionTransferImage(transfer, from: source, to: scaled) == noErr
            else { return }

            lock.lock()
            let key = wantsKey
            wantsKey = false
            lock.unlock()
            let options = key ? [kVTEncodeFrameOptionKey_ForceKeyFrame: kCFBooleanTrue!] as CFDictionary : nil
            VTCompressionSessionEncodeFrame(
                session, imageBuffer: scaled, presentationTimeStamp: time, duration: .invalid,
                frameProperties: options, infoFlagsOut: nil
            ) { [weak self] status, _, encoded in
                guard status == noErr, let encoded else { return }
                self?.deliver(encoded)
            }
        }

        func close() {
            if let session { VTCompressionSessionInvalidate(session) }
            session = nil
            size = (0, 0)
            lastTime = .invalid
            requestKeyframe()
        }

        private func open(_ target: (width: Int, height: Int)) {
            close()
            if transfer == nil {
                VTPixelTransferSessionCreate(allocator: nil, pixelTransferSessionOut: &transfer)
                if let transfer {
                    VTSessionSetProperty(
                        transfer, key: kVTPixelTransferPropertyKey_ScalingMode, value: kVTScalingMode_Normal)
                }
            }
            let attributes: [CFString: Any] = [
                kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
                kCVPixelBufferIOSurfacePropertiesKey: [CFString: Any](),
            ]
            var created: VTCompressionSession?
            let status = VTCompressionSessionCreate(
                allocator: nil, width: Int32(target.width), height: Int32(target.height),
                codecType: kCMVideoCodecType_H264, encoderSpecification: nil,
                imageBufferAttributes: attributes as CFDictionary, compressedDataAllocator: nil,
                outputCallback: nil, refcon: nil, compressionSessionOut: &created)
            guard status == noErr, let created else { return }
            let properties: [(CFString, CFTypeRef)] = [
                (kVTCompressionPropertyKey_RealTime, kCFBooleanTrue),
                (kVTCompressionPropertyKey_AllowFrameReordering, kCFBooleanFalse),
                (kVTCompressionPropertyKey_ProfileLevel, kVTProfileLevel_H264_Main_AutoLevel),
                (kVTCompressionPropertyKey_AverageBitRate, NSNumber(value: Self.nearby)),
                (kVTCompressionPropertyKey_ExpectedFrameRate, NSNumber(value: 30)),
                (kVTCompressionPropertyKey_MaxKeyFrameIntervalDuration, NSNumber(value: 2)),
                (kVTCompressionPropertyKey_MaxFrameDelayCount, NSNumber(value: 0)),
            ]
            for (key, value) in properties { VTSessionSetProperty(created, key: key, value: value) }
            VTCompressionSessionPrepareToEncodeFrames(created)
            session = created
            applied = 0
            size = target
        }

        private func deliver(_ sample: CMSampleBuffer) {
            guard let block = CMSampleBufferGetDataBuffer(sample),
                let format = CMSampleBufferGetFormatDescription(sample)
            else { return }
            let attachments =
                CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[CFString: Any]]
            let key = !(attachments?.first?[kCMSampleAttachmentKey_NotSync] as? Bool ?? false)
            let start: [UInt8] = [0, 0, 0, 1]
            var out = Data()
            if key {
                var count = 0
                CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
                    format, parameterSetIndex: 0, parameterSetPointerOut: nil, parameterSetSizeOut: nil,
                    parameterSetCountOut: &count, nalUnitHeaderLengthOut: nil)
                for index in 0..<count {
                    var pointer: UnsafePointer<UInt8>?
                    var length = 0
                    guard
                        CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
                            format, parameterSetIndex: index, parameterSetPointerOut: &pointer,
                            parameterSetSizeOut: &length, parameterSetCountOut: nil, nalUnitHeaderLengthOut: nil)
                            == noErr, let pointer
                    else { continue }
                    out.append(contentsOf: start)
                    out.append(pointer, count: length)
                }
            }
            let total = CMBlockBufferGetDataLength(block)
            var bytes = [UInt8](repeating: 0, count: total)
            guard CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: total, destination: &bytes) == noErr
            else { return }
            var offset = 0
            while offset + 4 <= total {
                let length =
                    Int(bytes[offset]) << 24 | Int(bytes[offset + 1]) << 16 | Int(bytes[offset + 2]) << 8
                    | Int(bytes[offset + 3])
                offset += 4
                guard length > 0, offset + length <= total else { break }
                out.append(contentsOf: start)
                out.append(contentsOf: bytes[offset..<offset + length])
                offset += length
            }
            let seconds = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample))
            output?(out, key, UInt64(max(0, seconds) * 1_000_000))
        }
    }
#endif
