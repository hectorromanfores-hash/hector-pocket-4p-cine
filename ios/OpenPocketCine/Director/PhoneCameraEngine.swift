#if !targetEnvironment(macCatalyst)
    import AVFoundation
    import Photos
    import UIKit

    enum PhoneResolution: String, CaseIterable, Identifiable {
        case hd = "HD", uhd = "4K"
        var id: String { rawValue }
        var height: Int32 { self == .hd ? 1080 : 2160 }
        var width: Int32 { self == .hd ? 1920 : 3840 }
    }

    enum PhoneColor: String, CaseIterable, Identifiable {
        case sdr = "Normal", hdr = "HDR", log = "Apple Log"
        var id: String { rawValue }
    }

    enum PhoneStabilization: String, CaseIterable, Identifiable {
        case off = "No", standard = "Normal", action = "Mucha"
        var id: String { rawValue }
    }

    enum PhoneMode: String, CaseIterable, Identifiable {
        case video = "Vídeo", photo = "Foto"
        var id: String { rawValue }
    }

    struct PhoneCameraSettings: Equatable {
        var mode = PhoneMode.video
        var resolution = PhoneResolution.uhd
        var fps = 30
        var color = PhoneColor.sdr
        var proRes = false
        var stabilization = PhoneStabilization.standard

        private static let key = "hrf.phone-camera-settings"

        static func load() -> PhoneCameraSettings {
            var value = PhoneCameraSettings()
            guard let saved = UserDefaults.standard.dictionary(forKey: key) else { return value }
            value.mode = (saved["mode"] as? String).flatMap { PhoneMode(rawValue: $0) } ?? value.mode
            value.resolution = (saved["res"] as? String).flatMap { PhoneResolution(rawValue: $0) } ?? value.resolution
            value.fps = saved["fps"] as? Int ?? value.fps
            value.color = (saved["color"] as? String).flatMap { PhoneColor(rawValue: $0) } ?? value.color
            value.proRes = saved["prores"] as? Bool ?? false
            value.stabilization = (saved["stab"] as? String).flatMap { PhoneStabilization(rawValue: $0) } ?? value.stabilization
            return value
        }

        func save() {
            UserDefaults.standard.set(
                [
                    "res": resolution.rawValue, "fps": fps, "color": color.rawValue, "prores": proRes,
                    "stab": stabilization.rawValue, "mode": mode.rawValue,
                ], forKey: Self.key)
        }
    }

    /// The phone's own camera: records to the phone at full quality and hands a light copy to the director.
    final class PhoneCameraEngine: NSObject, ObservableObject {
        enum Access { case unknown, granted, denied }

        // Published values change on the main thread only.
        @Published private(set) var access = Access.unknown
        @Published private(set) var microphone = true
        @Published private(set) var settings = PhoneCameraSettings.load()
        @Published private(set) var rates: [Int] = [30]
        @Published private(set) var resolutions: [PhoneResolution] = [.hd]
        @Published private(set) var colors: [PhoneColor] = [.sdr]
        @Published private(set) var proResAvailable = false
        @Published private(set) var lenses: [Double] = [1]
        @Published private(set) var zoom = 1.0
        @Published private(set) var maxZoom = 1.0
        @Published private(set) var bias: Float = 0
        @Published private(set) var locked = false
        @Published private(set) var torch = false
        @Published private(set) var torchAvailable = false
        /// Manual exposure and white balance; nil is automatic.
        @Published private(set) var iso: Int?
        @Published private(set) var shutter: Int?
        @Published private(set) var kelvin: Int?
        @Published private(set) var isoStops: [Int] = []
        @Published private(set) var shutterStops: [Int] = []
        @Published private(set) var front = false
        @Published private(set) var flash = false
        @Published private(set) var recording = false
        @Published private(set) var startedAt: Date?
        @Published private(set) var saving = false
        @Published private(set) var lastClip: UIImage?
        @Published var notice: String?

        let session = AVCaptureSession()
        let previewLayer = AVCaptureVideoPreviewLayer()
        let encoder = PhoneMonitorEncoder()

        private let queue = DispatchQueue(label: "hrf.phone-camera")
        private let videoQueue = DispatchQueue(label: "hrf.phone-camera.video")
        private let movie = AVCaptureMovieFileOutput()
        private let monitor = AVCaptureVideoDataOutput()
        private let photo = AVCapturePhotoOutput()
        private var manual: (iso: Int?, shutter: Int?) = (nil, nil)   // the queue's copy
        private var device: AVCaptureDevice?
        private var videoInput: AVCaptureDeviceInput?
        private var audioInput: AVCaptureDeviceInput?
        private var position = AVCaptureDevice.Position.back
        private var multiplier = 1.0
        private var coordinator: AVCaptureDevice.RotationCoordinator?
        private var rotation: [NSKeyValueObservation] = []
        private var configured = false
        private var wantsRunning = false
        private var observers: [NSObjectProtocol] = []
        private var current = PhoneCameraSettings.load()   // the queue's copy

        override init() {
            super.init()
            previewLayer.session = session
            previewLayer.videoGravity = .resizeAspect
            observe()
        }

        deinit { observers.forEach(NotificationCenter.default.removeObserver) }

        // MARK: life

        func start() {
            Task { @MainActor in
                let video = await AVCaptureDevice.requestAccess(for: .video)
                let audio = await AVCaptureDevice.requestAccess(for: .audio)
                access = video ? .granted : .denied
                microphone = audio
                guard video else { return }
                UIApplication.shared.isIdleTimerDisabled = true
                queue.async {
                    self.wantsRunning = true
                    if !self.configured { self.configure(audio: audio) }
                    if !self.session.isRunning { self.session.startRunning() }
                    self.saveLeftovers()
                }
            }
        }

        func stop() {
            UIApplication.shared.isIdleTimerDisabled = false
            queue.async {
                self.wantsRunning = false
                if self.movie.isRecording { self.movie.stopRecording() }
                if self.session.isRunning { self.session.stopRunning() }
            }
            videoQueue.async { self.encoder.close() }
        }

        private func say(_ text: String) { DispatchQueue.main.async { self.notice = text } }

        private func observe() {
            let center = NotificationCenter.default
            observers = [
                center.addObserver(
                    forName: .AVCaptureSessionWasInterrupted, object: session, queue: .main
                ) { [weak self] _ in self?.notice = "Otra app está usando la cámara o hay una llamada." },
                center.addObserver(
                    forName: .AVCaptureSessionInterruptionEnded, object: session, queue: .main
                ) { [weak self] _ in self?.notice = nil },
                center.addObserver(
                    forName: .AVCaptureSessionRuntimeError, object: session, queue: nil
                ) { [weak self] _ in
                    guard let self else { return }
                    self.queue.async {
                        if self.wantsRunning, !self.session.isRunning { self.session.startRunning() }
                    }
                },
                center.addObserver(
                    forName: ProcessInfo.thermalStateDidChangeNotification, object: nil, queue: .main
                ) { [weak self] _ in
                    let state = ProcessInfo.processInfo.thermalState
                    if state == .serious || state == .critical {
                        self?.notice = "El móvil está muy caliente. Baja a HD o descansa un momento."
                    }
                },
            ]
        }

        // MARK: setup (queue)

        private func configure(audio: Bool) {
            session.beginConfiguration()
            session.sessionPreset = .inputPriority
            session.automaticallyConfiguresCaptureDeviceForWideColor = false
            attachCamera()
            if audio, let mic = AVCaptureDevice.default(for: .audio),
                let input = try? AVCaptureDeviceInput(device: mic), session.canAddInput(input)
            {
                session.addInput(input)
                audioInput = input
            }
            if session.canAddOutput(movie) { session.addOutput(movie) }
            if session.canAddOutput(photo) { session.addOutput(photo) }
            photo.maxPhotoQualityPrioritization = .quality
            monitor.alwaysDiscardsLateVideoFrames = true
            monitor.setSampleBufferDelegate(self, queue: videoQueue)
            if session.canAddOutput(monitor) { session.addOutput(monitor) }
            monitor.automaticallyConfiguresOutputBufferDimensions = false
            monitor.deliversPreviewSizedOutputBuffers = true
            session.commitConfiguration()
            configured = true
            applyFormat()
        }

        private func attachCamera() {
            let types: [AVCaptureDevice.DeviceType] =
                position == .back
                ? [.builtInTripleCamera, .builtInDualWideCamera, .builtInDualCamera, .builtInWideAngleCamera]
                : [.builtInTrueDepthCamera, .builtInWideAngleCamera]
            let found = AVCaptureDevice.DiscoverySession(
                deviceTypes: types, mediaType: .video, position: position
            ).devices
            // The discovery order is not the order asked for.
            let camera = types.lazy.compactMap { type in found.first { $0.deviceType == type } }.first
            guard let camera, let input = try? AVCaptureDeviceInput(device: camera) else {
                say("No encuentro la cámara de este aparato.")
                return
            }
            if let videoInput { session.removeInput(videoInput) }
            guard session.canAddInput(input) else { return }
            session.addInput(input)
            videoInput = input
            device = camera
            let hasUltraWide = camera.constituentDevices.contains { $0.deviceType == .builtInUltraWideCamera }
            let first = camera.virtualDeviceSwitchOverVideoZoomFactors.first?.doubleValue
            multiplier = hasUltraWide ? 1 / (first ?? 2) : 1
            DispatchQueue.main.async { self.followRotation(of: camera) }
        }

        /// The format for the wanted settings, stepping down only what this phone cannot do.
        private func applyFormat() {
            guard let device else { return }
            if current.mode == .photo {
                applyPhoto(device)
                return
            }
            if session.sessionPreset != .inputPriority {
                session.beginConfiguration()
                session.sessionPreset = .inputPriority
                session.commitConfiguration()
            }
            let sizes = PhoneResolution.allCases.filter { size in device.formats.contains { matches($0, size) } }
            if !sizes.contains(current.resolution) { current.resolution = sizes.last ?? .hd }
            let sized = device.formats.filter { matches($0, current.resolution) }
            let palette = PhoneColor.allCases.filter { color in sized.contains { supports($0, color) } }
            if !palette.contains(current.color) { current.color = .sdr }
            let colored = sized.filter { supports($0, current.color) }
            let speeds = [24, 25, 30, 50, 60, 100, 120, 240].filter { fps in colored.contains { runs($0, fps) } }
            if !speeds.contains(current.fps) { current.fps = speeds.contains(30) ? 30 : speeds.first ?? 30 }
            let fitting = colored.filter { runs($0, current.fps) }
            let format =
                fitting.first { !$0.isVideoBinned && $0.isVideoStabilizationModeSupported(wantedStabilization) }
                ?? fitting.first { !$0.isVideoBinned } ?? fitting.first
            guard let format, (try? device.lockForConfiguration()) != nil else { return }

            session.beginConfiguration()
            device.activeFormat = format
            let step = CMTime(value: 1, timescale: CMTimeScale(current.fps))
            device.activeVideoMinFrameDuration = step
            device.activeVideoMaxFrameDuration = step
            let space = colorSpace(current.color)
            if format.supportedColorSpaces.contains(space) { device.activeColorSpace = space }
            if device.isSmoothAutoFocusSupported { device.isSmoothAutoFocusEnabled = true }
            device.isSubjectAreaChangeMonitoringEnabled = false
            device.videoZoomFactor = clamp(1 / multiplier)
            device.unlockForConfiguration()
            pickMonitorPixels()
            session.commitConfiguration()

            applyCodec()
            for connection in [movie.connection(with: .video)].compactMap({ $0 })
            where connection.isVideoStabilizationSupported {
                connection.preferredVideoStabilizationMode = wantedStabilization
            }
            let snapshot = current
            let proRes = movie.availableVideoCodecTypes.contains(.proRes422)
            publish(device, format, snapshot, proRes: proRes)
            DispatchQueue.main.async {
                self.resolutions = sizes
                self.colors = palette
                self.rates = speeds
            }
        }

        /// Photo: the phone's own best still format; its preset picks the sensor's full 4:3 frame.
        private func applyPhoto(_ device: AVCaptureDevice) {
            session.beginConfiguration()
            session.sessionPreset = .photo
            pickMonitorPixels()
            session.commitConfiguration()
            let format = device.activeFormat
            if let largest = format.supportedMaxPhotoDimensions.max(by: {
                Int($0.width) * Int($0.height) < Int($1.width) * Int($1.height)
            }) {
                photo.maxPhotoDimensions = largest
            }
            if (try? device.lockForConfiguration()) != nil {
                device.videoZoomFactor = clamp(1 / multiplier)
                device.unlockForConfiguration()
            }
            publish(device, format, current, proRes: false)
        }

        private func publish(
            _ device: AVCaptureDevice, _ format: AVCaptureDevice.Format, _ snapshot: PhoneCameraSettings, proRes: Bool
        ) {
            manual = (nil, nil)
            if (try? device.lockForConfiguration()) != nil {
                if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
                if device.isWhiteBalanceModeSupported(.continuousAutoWhiteBalance) {
                    device.whiteBalanceMode = .continuousAutoWhiteBalance
                }
                if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
                device.unlockForConfiguration()
            }
            let custom = device.isExposureModeSupported(.custom)
            let isos =
                custom
                ? [25, 50, 64, 100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 3200, 6400, 12800]
                    .filter { Float($0) >= format.minISO && Float($0) <= format.maxISO } : []
            let slowest = CMTimeGetSeconds(format.maxExposureDuration), fastest = CMTimeGetSeconds(format.minExposureDuration)
            let floor = snapshot.mode == .video ? Double(snapshot.fps) : 1
            let shutters =
                custom
                ? [2, 4, 8, 15, 24, 25, 30, 48, 50, 60, 100, 120, 125, 200, 240, 250, 500, 1000, 2000, 4000, 8000]
                    .filter { Double($0) >= floor && 1 / Double($0) <= slowest && 1 / Double($0) >= fastest } : []
            let isFront = position == .front
            var stops: [Double] = [1]
            for factor in device.virtualDeviceSwitchOverVideoZoomFactors { stops.append(factor.doubleValue) }
            for factor in format.secondaryNativeResolutionZoomFactors { stops.append(Double(factor)) }
            var marks: Set<Double> = []
            for stop in stops { marks.insert((stop * multiplier * 10).rounded() / 10) }
            snapshot.save()
            let top = min(Double(format.videoMaxZoomFactor), 30) * multiplier
            let light = device.hasTorch
            DispatchQueue.main.async {
                self.settings = snapshot
                self.proResAvailable = proRes
                self.iso = nil
                self.shutter = nil
                self.kelvin = nil
                self.isoStops = isos
                self.shutterStops = shutters
                self.front = isFront
                self.lenses = marks.sorted()
                self.maxZoom = top
                self.zoom = 1
                self.bias = 0
                self.locked = false
                self.torch = false
                self.torchAvailable = light
            }
            videoQueue.async { self.encoder.requestKeyframe() }
        }

        private func pickMonitorPixels() {
            let available = monitor.availableVideoPixelFormatTypes
            let wanted = [
                kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange,
                kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange,
            ]
            if let type = wanted.first(where: available.contains) {
                monitor.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: type]
            }
        }

        private func applyCodec() {
            guard let connection = movie.connection(with: .video) else { return }
            let codecs = movie.availableVideoCodecTypes
            if current.proRes, codecs.contains(.proRes422) {
                movie.setOutputSettings([AVVideoCodecKey: AVVideoCodecType.proRes422], for: connection)
            } else {
                current.proRes = false
                if codecs.contains(.hevc) {
                    movie.setOutputSettings([AVVideoCodecKey: AVVideoCodecType.hevc], for: connection)
                }
            }
        }

        private var wantedStabilization: AVCaptureVideoStabilizationMode {
            switch current.stabilization {
            case .off: return .off
            case .standard: return .standard
            case .action: return .cinematicExtended
            }
        }

        private func matches(_ format: AVCaptureDevice.Format, _ size: PhoneResolution) -> Bool {
            let dimensions = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
            return dimensions.width == size.width && dimensions.height == size.height
        }

        private func runs(_ format: AVCaptureDevice.Format, _ fps: Int) -> Bool {
            format.videoSupportedFrameRateRanges.contains {
                $0.minFrameRate <= Double(fps) && $0.maxFrameRate >= Double(fps)
            }
        }

        private func colorSpace(_ color: PhoneColor) -> AVCaptureColorSpace {
            switch color {
            case .sdr: return .sRGB
            case .hdr: return .HLG_BT2020
            case .log: return .appleLog
            }
        }

        private func supports(_ format: AVCaptureDevice.Format, _ color: PhoneColor) -> Bool {
            format.supportedColorSpaces.contains(colorSpace(color))
        }

        // MARK: rotation (main)

        private func followRotation(of camera: AVCaptureDevice) {
            let coordinator = AVCaptureDevice.RotationCoordinator(device: camera, previewLayer: previewLayer)
            self.coordinator = coordinator
            rotation = [
                coordinator.observe(\.videoRotationAngleForHorizonLevelPreview, options: [.initial, .new]) {
                    [weak self] coordinator, _ in
                    let angle = coordinator.videoRotationAngleForHorizonLevelPreview
                    DispatchQueue.main.async {
                        guard let connection = self?.previewLayer.connection,
                            connection.isVideoRotationAngleSupported(angle)
                        else { return }
                        connection.videoRotationAngle = angle
                    }
                },
                coordinator.observe(\.videoRotationAngleForHorizonLevelCapture, options: [.initial, .new]) {
                    [weak self] coordinator, _ in
                    let angle = coordinator.videoRotationAngleForHorizonLevelCapture
                    self?.queue.async { self?.turnOutputs(angle) }
                },
            ]
        }

        /// A clip keeps the orientation it started with.
        private func turnOutputs(_ angle: CGFloat) {
            guard !movie.isRecording else { return }
            for output in [movie, monitor, photo] as [AVCaptureOutput] {
                guard let connection = output.connection(with: .video) else { continue }
                if connection.isVideoRotationAngleSupported(angle) { connection.videoRotationAngle = angle }
            }
        }

        // MARK: controls

        func change(_ edit: @escaping (inout PhoneCameraSettings) -> Void) {
            guard !recording else {
                notice = "Para la grabación para cambiar esto."
                return
            }
            queue.async {
                edit(&self.current)
                self.applyFormat()
            }
        }

        func flip() {
            guard !recording else { return }
            queue.async {
                self.position = self.position == .back ? .front : .back
                self.session.beginConfiguration()
                self.attachCamera()
                self.session.commitConfiguration()
                self.applyFormat()
            }
        }

        private func clamp(_ factor: Double) -> CGFloat {
            guard let device else { return 1 }
            let top = min(device.maxAvailableVideoZoomFactor, 30)
            return max(device.minAvailableVideoZoomFactor, min(top, CGFloat(factor)))
        }

        /// `value` as the person reads it: 0.5, 1, 2, 5…
        func setZoom(_ value: Double, smooth: Bool) {
            queue.async {
                guard let device = self.device, (try? device.lockForConfiguration()) != nil else { return }
                let factor = self.clamp(value / self.multiplier)
                if smooth {
                    device.ramp(toVideoZoomFactor: factor, withRate: 8)
                } else {
                    device.cancelVideoZoomRamp()
                    device.videoZoomFactor = factor
                }
                device.unlockForConfiguration()
                let shown = Double(factor) * self.multiplier
                DispatchQueue.main.async { self.zoom = shown }
            }
        }

        /// `point` in the sensor's space, as `captureDevicePointConverted` gives it.
        func focus(at point: CGPoint, lock: Bool = false) {
            queue.async {
                guard let device = self.device, (try? device.lockForConfiguration()) != nil else { return }
                if device.isFocusPointOfInterestSupported { device.focusPointOfInterest = point }
                let focus: AVCaptureDevice.FocusMode = lock ? .autoFocus : .continuousAutoFocus
                if device.isFocusModeSupported(focus) { device.focusMode = focus }
                if device.isExposurePointOfInterestSupported { device.exposurePointOfInterest = point }
                let exposure: AVCaptureDevice.ExposureMode = lock ? .autoExpose : .continuousAutoExposure
                if device.isExposureModeSupported(exposure) { device.exposureMode = exposure }
                device.setExposureTargetBias(0, completionHandler: nil)
                device.unlockForConfiguration()
                DispatchQueue.main.async {
                    self.bias = 0
                    self.locked = lock
                }
            }
        }

        /// The director touches the picture as they see it: turn it back to the sensor's space.
        func focus(atMonitor point: CGPoint) {
            queue.async {
                let angle = Int(self.monitor.connection(with: .video)?.videoRotationAngle ?? 0)
                let mirrored = self.monitor.connection(with: .video)?.isVideoMirrored ?? false
                let x = mirrored ? 1 - point.x : point.x, y = point.y
                let turned: CGPoint
                switch angle {
                case 90: turned = CGPoint(x: y, y: 1 - x)
                case 180: turned = CGPoint(x: 1 - x, y: 1 - y)
                case 270: turned = CGPoint(x: 1 - y, y: x)
                default: turned = CGPoint(x: x, y: y)
                }
                self.focus(at: turned)
            }
        }

        func setBias(_ value: Float) {
            queue.async {
                guard let device = self.device, (try? device.lockForConfiguration()) != nil else { return }
                let bounded = max(max(device.minExposureTargetBias, -3), min(min(device.maxExposureTargetBias, 3), value))
                device.setExposureTargetBias(bounded, completionHandler: nil)
                device.unlockForConfiguration()
                DispatchQueue.main.async { self.bias = bounded }
            }
        }

        /// nil leaves that value to the camera. With one of the two set, the other holds where it is.
        func setExposure(iso: Int?, shutter: Int?) {
            queue.async {
                guard let device = self.device, (try? device.lockForConfiguration()) != nil else { return }
                self.manual = (iso, shutter)
                if iso == nil, shutter == nil {
                    if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
                } else if device.isExposureModeSupported(.custom) {
                    let format = device.activeFormat
                    let light = iso.map { max(format.minISO, min(format.maxISO, Float($0))) } ?? AVCaptureDevice.currentISO
                    let time = shutter.map { CMTime(value: 1, timescale: CMTimeScale($0)) } ?? AVCaptureDevice.currentExposureDuration
                    device.setExposureModeCustom(duration: time, iso: light, completionHandler: nil)
                }
                device.unlockForConfiguration()
                DispatchQueue.main.async {
                    self.iso = iso
                    self.shutter = shutter
                    self.locked = false
                }
            }
        }

        static let kelvins = [2500, 2800, 3200, 3600, 4000, 4500, 5000, 5600, 6000, 6500, 7500, 9000]

        func setWhite(_ kelvin: Int?) {
            queue.async {
                guard let device = self.device, (try? device.lockForConfiguration()) != nil else { return }
                if let kelvin, device.isLockingWhiteBalanceWithCustomDeviceGainsSupported {
                    let wanted = AVCaptureDevice.WhiteBalanceTemperatureAndTintValues(temperature: Float(kelvin), tint: 0)
                    var gains = device.deviceWhiteBalanceGains(for: wanted)
                    let top = device.maxWhiteBalanceGain
                    gains.redGain = max(1, min(top, gains.redGain))
                    gains.greenGain = max(1, min(top, gains.greenGain))
                    gains.blueGain = max(1, min(top, gains.blueGain))
                    device.setWhiteBalanceModeLocked(with: gains, completionHandler: nil)
                } else if device.isWhiteBalanceModeSupported(.continuousAutoWhiteBalance) {
                    device.whiteBalanceMode = .continuousAutoWhiteBalance
                }
                device.unlockForConfiguration()
                DispatchQueue.main.async { self.kelvin = kelvin }
            }
        }

        func toggleFlash() { flash.toggle() }

        func takePhoto() {
            let flashOn = flash
            queue.async {
                guard self.session.isRunning, self.current.mode == .photo else { return }
                let settings =
                    self.photo.availablePhotoCodecTypes.contains(.hevc)
                    ? AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.hevc]) : AVCapturePhotoSettings()
                settings.maxPhotoDimensions = self.photo.maxPhotoDimensions
                settings.photoQualityPrioritization = .quality
                if flashOn, self.photo.supportedFlashModes.contains(.on), self.manual.iso == nil, self.manual.shutter == nil { settings.flashMode = .on }
                self.photo.capturePhoto(with: settings, delegate: self)
            }
        }

        /// The red button: a photo, or start and stop a clip.
        func shoot() {
            if settings.mode == .photo { takePhoto() } else { setRecording(!recording) }
        }

        func toggleTorch() {
            queue.async {
                guard let device = self.device, device.hasTorch, (try? device.lockForConfiguration()) != nil
                else { return }
                device.torchMode = device.torchMode == .on ? .off : .on
                let on = device.torchMode == .on
                device.unlockForConfiguration()
                DispatchQueue.main.async { self.torch = on }
            }
        }

        // MARK: recording

        private static var folder: URL {
            let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            return documents.appendingPathComponent("Grabaciones", isDirectory: true)
        }

        static var freeBytes: Int64 {
            let values = try? URL(fileURLWithPath: NSHomeDirectory()).resourceValues(forKeys: [
                .volumeAvailableCapacityForImportantUsageKey
            ])
            return values?.volumeAvailableCapacityForImportantUsage ?? 0
        }

        func setRecording(_ on: Bool) {
            queue.async {
                if on {
                    guard self.session.isRunning, !self.movie.isRecording, self.current.mode == .video else { return }
                    guard Self.freeBytes > 1_000_000_000 else {
                        self.say("Queda menos de 1 GB libre. Haz sitio antes de grabar.")
                        return
                    }
                    try? FileManager.default.createDirectory(
                        at: Self.folder, withIntermediateDirectories: true)
                    let stamp = DateFormatter()
                    stamp.locale = Locale(identifier: "en_US_POSIX")
                    stamp.dateFormat = "yyyy-MM-dd HH.mm.ss"
                    let file = Self.folder.appendingPathComponent("HRF \(stamp.string(from: Date())).mov")
                    self.movie.startRecording(to: file, recordingDelegate: self)
                } else if self.movie.isRecording {
                    self.movie.stopRecording()
                }
            }
        }

        /// Clips a closed app could not hand to Photos.
        private func saveLeftovers() {
            guard !movie.isRecording else { return }
            let files = (try? FileManager.default.contentsOfDirectory(
                at: Self.folder, includingPropertiesForKeys: nil)) ?? []
            for file in files where file.pathExtension == "mov" { keep(file) }
        }

        /// The file is deleted here only once Photos has its own copy.
        private func keep(_ file: URL) {
            DispatchQueue.main.async { self.saving = true }
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
                guard status == .authorized || status == .limited else {
                    self.finished(
                        "No tengo permiso para Fotos. El vídeo está en la app Archivos, en HRF Director › Grabaciones.")
                    return
                }
                PHPhotoLibrary.shared().performChanges {
                    let options = PHAssetResourceCreationOptions()
                    options.originalFilename = file.lastPathComponent
                    PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: file, options: options)
                } completionHandler: { done, _ in
                    if done { try? FileManager.default.removeItem(at: file) }
                    self.finished(
                        done
                            ? nil
                            : "No se pudo pasar a Fotos. El vídeo está en la app Archivos, en HRF Director › Grabaciones.")
                }
            }
        }

        private func finished(_ text: String?) {
            DispatchQueue.main.async {
                self.saving = false
                if let text { self.notice = text }
            }
        }
    }

    extension PhoneCameraEngine: AVCapturePhotoCaptureDelegate {
        func photoOutput(
            _ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?
        ) {
            guard error == nil, let data = photo.fileDataRepresentation() else {
                say("La foto falló. Vuelve a probar.")
                return
            }
            let small = UIImage(data: data)?.preparingThumbnail(of: CGSize(width: 200, height: 200))
            DispatchQueue.main.async {
                self.lastClip = small
                self.saving = true
            }
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
                guard status == .authorized || status == .limited else {
                    self.finished("No tengo permiso para guardar en Fotos. Actívalo en Ajustes.")
                    return
                }
                PHPhotoLibrary.shared().performChanges {
                    PHAssetCreationRequest.forAsset().addResource(with: .photo, data: data, options: nil)
                } completionHandler: { done, _ in
                    self.finished(done ? nil : "No se pudo guardar la foto.")
                }
            }
        }
    }

    extension PhoneCameraEngine: AVCaptureVideoDataOutputSampleBufferDelegate {
        func captureOutput(
            _ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection
        ) {
            encoder.encode(sampleBuffer)
        }
    }

    extension PhoneCameraEngine: AVCaptureFileOutputRecordingDelegate {
        func fileOutput(
            _ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL,
            from connections: [AVCaptureConnection]
        ) {
            DispatchQueue.main.async {
                self.recording = true
                self.startedAt = Date()
            }
        }

        func fileOutput(
            _ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: URL,
            from connections: [AVCaptureConnection], error: Error?
        ) {
            DispatchQueue.main.async {
                self.recording = false
                self.startedAt = nil
            }
            // An error can still leave a good clip: a call, a full disk or the app going to the background.
            let good =
                error == nil
                || ((error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool ?? false)
            if error != nil { say(good ? "La grabación se cortó, pero el vídeo está guardado." : "La grabación falló.") }
            guard good else { return }
            let generator = AVAssetImageGenerator(asset: AVURLAsset(url: outputFileURL))
            generator.appliesPreferredTrackTransform = true
            generator.maximumSize = CGSize(width: 200, height: 200)
            if let image = try? generator.copyCGImage(at: .zero, actualTime: nil) {
                DispatchQueue.main.async { self.lastClip = UIImage(cgImage: image) }
            }
            keep(outputFileURL)
            if let angle = coordinator?.videoRotationAngleForHorizonLevelCapture {
                queue.async { self.turnOutputs(angle) }
            }
        }
    }
#endif
