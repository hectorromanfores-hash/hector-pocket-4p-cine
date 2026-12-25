#if !targetEnvironment(macCatalyst)
    import AVFoundation
    import AVKit
    import SwiftUI
    import UIKit

    /// Laid out like the camera everyone knows: big red button, zoom above it, tap to focus.
    struct PhoneCameraScreen: View {
        var leave: () -> Void

        @StateObject private var camera = PhoneCameraEngine()
        @StateObject private var link = PhoneLink()
        @ObservedObject private var group = NetMember.shared
        @Environment(\.scenePhase) private var scenePhase
        @State private var showSettings = false
        @AppStorage("hrf.phone-grid") private var grid = false
        @State private var remoteNotice: String?
        @State private var message: String?
        /// The director has this camera: its operator only frames, starts and stops.
        @State private var held = false
        @State private var focusMark: FocusMark?
        @State private var pinchStart: Double?
        @State private var biasStart: Float?
        private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

        private struct FocusMark: Equatable {
            var point: CGPoint
            var id = UUID()
        }

        var body: some View {
            GeometryReader { box in
                let wide = box.size.width > box.size.height
                ZStack {
                    Color.black.ignoresSafeArea()
                    picture.ignoresSafeArea()
                    if wide {
                        HStack(spacing: 0) {
                            VStack(spacing: 8) {
                                topBar
                                Spacer(minLength: 0)
                                zoomBar
                                modeBar.padding(.bottom, 10)
                            }
                            shutterBar(vertical: true)
                        }
                    } else {
                        VStack(spacing: 10) {
                            topBar
                            Spacer(minLength: 0)
                            zoomBar
                            modeBar
                            shutterBar(vertical: false)
                        }
                    }
                    notices
                    if let message { directorMessage(message) }
                    if camera.access == .denied { deniedPage }
                }
            }
            .foregroundStyle(.white)
            .preferredColorScheme(.dark)
            .persistentSystemOverlays(.hidden)
            .onAppear(perform: begin)
            .onDisappear {
                camera.stop()
                link.stop()
            }
            .onChange(of: scenePhase) { _, phase in
                switch phase {
                case .active: begin()
                case .background:
                    camera.stop()
                    link.stop()
                default: break
                }
            }
            .onChange(of: camera.recording) { _, _ in report() }
            .onChange(of: camera.zoom) { _, _ in report() }
            .onChange(of: camera.settings) { _, _ in report() }
            .onReceive(tick) { _ in report() }
            .onReceive(NetMember.shared.$room.dropFirst()) { _ in link.searchAgain() }
            .onChange(of: link.connected) { _, director in if director == nil { held = false } }
            .sheet(isPresented: $showSettings) {
                PhoneCameraSettingsSheet(camera: camera, link: link, leave: leave)
            }
            .alert(
                "¿Enseñar tu cámara a «\(link.asking?.id ?? "")»?",
                isPresented: Binding(get: { link.asking != nil }, set: { _ in }), presenting: link.asking
            ) { director in
                Button("Permitir") { link.answer(director, allow: true) }
                Button("Ahora no", role: .cancel) { link.answer(director, allow: false) }
            } message: { _ in
                Text("Verá en directo lo que enfocas y podrá empezar y parar la grabación, cambiar el zoom y enfocar.")
            }
        }

        private func begin() {
            camera.encoder.output = { [weak link] data, key, micros in
                link?.sendVideo(data, key: key, micros: micros)
            }
            link.onRate = { [weak camera] rate in camera?.encoder.setRate(rate) }
            Whereabouts.shared.start()
            link.onNeedKeyframe = { [weak camera] in camera?.encoder.requestKeyframe() }
            link.onCommand = handle
            camera.start()
            link.start()
        }

        private func handle(_ command: PhoneCommand) {
            switch command.name {
            case "message":
                show(command.text)
            case "hold":
                held = command.on
                focusMark = nil
                remote(command.on ? "El director lleva la cámara" : "La cámara es tuya")
                report()
            case "photo":
                camera.takePhoto()
                remote("El director ha hecho una foto")
            case "set":
                if PhoneRemoteOptions.apply(command, to: camera) { remote("El director ha cambiado un ajuste") }
            case "record":
                guard command.on != camera.recording else { return }
                camera.setRecording(command.on)
                remote(command.on ? "El director ha empezado a grabar" : "El director ha parado la grabación")
            case "zoom":
                if let value = command.value { camera.setZoom(value, smooth: true) }
            case "bias":
                if let value = command.value { camera.setBias(Float(value)) }
            case "focus":
                // Both coordinates in one number: thousandths of x, then thousandths of y.
                if let value = command.value {
                    let packed = Int(value)
                    camera.focus(
                        atMonitor: CGPoint(
                            x: Double(packed / 10_000) / 1_000, y: Double(packed % 10_000) / 1_000))
                    remote("El director ha cambiado el enfoque")
                }
            default: break
            }
        }

        private func show(_ text: String) {
            guard !text.isEmpty else { return }
            message = text
            UINotificationFeedbackGenerator().notificationOccurred(.warning)
            UIAccessibility.post(notification: .announcement, argument: text)
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { if message == text { message = nil } }
        }

        private func directorMessage(_ text: String) -> some View {
            Text(text).font(.system(size: 34, weight: .bold)).multilineTextAlignment(.center).minimumScaleFactor(0.5)
                .foregroundStyle(.black).padding(24).frame(maxWidth: 520)
                .background(PhoneStyle.amber, in: RoundedRectangle(cornerRadius: 22))
                .padding(24)
                .onTapGesture { message = nil }
        }

        private func remote(_ text: String) {
            remoteNotice = text
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if remoteNotice == text { remoteNotice = nil } }
        }

        private func report() {
            UIDevice.current.isBatteryMonitoringEnabled = true
            let elapsed = camera.startedAt.map { Date().timeIntervalSince($0) } ?? 0
            var status: [String: Any] = [
                "recording": camera.recording, "elapsed": Int(elapsed), "zoom": (camera.zoom * 10).rounded() / 10,
                "lenses": camera.lenses, "bias": Double(camera.bias),
                "battery": Int(max(0, UIDevice.current.batteryLevel) * 100),
                "free_mb": Int(PhoneCameraEngine.freeBytes / 1_000_000),
                "format": camera.settings.mode == .photo
                    ? "Foto" : "\(camera.settings.resolution.rawValue) · \(camera.settings.fps)",
                "color": camera.settings.color.rawValue, "mode": camera.settings.mode == .photo ? "photo" : "video",
                "options": PhoneRemoteOptions.list(camera), "held": held,
            ]
            if link.connected == PhoneLink.farName { status["net"] = true }
            status.merge(Whereabouts.shared.status) { _, new in new }
            link.sendStatus(status)
        }

        // MARK: picture

        private var picture: some View {
            GeometryReader { box in
                PhonePreview(layer: camera.previewLayer) { camera.shoot() }
                    .allowsHitTesting(!held)
                    .contentShape(Rectangle())
                    .gesture(
                        DragGesture(minimumDistance: 14)
                            .onChanged { drag in
                                guard focusMark != nil, !held else { return }
                                let start = biasStart ?? camera.bias
                                biasStart = start
                                camera.setBias(start - Float(drag.translation.height / 120))
                            }
                            .onEnded { _ in biasStart = nil }
                    )
                    .simultaneousGesture(
                        SpatialTapGesture().onEnded { tap in
                            mark(tap.location, in: box.size, lock: false)
                        }
                    )
                    .simultaneousGesture(
                        LongPressGesture(minimumDuration: 0.6)
                            .sequenced(before: DragGesture(minimumDistance: 0))
                            .onChanged { value in
                                if case .second(true, let drag?) = value, !camera.locked {
                                    mark(drag.startLocation, in: box.size, lock: true)
                                }
                            }
                    )
                    .simultaneousGesture(
                        MagnifyGesture()
                            .onChanged { pinch in
                                guard !held else { return }
                                let start = pinchStart ?? camera.zoom
                                pinchStart = start
                                camera.setZoom(start * pinch.magnification, smooth: false)
                            }
                            .onEnded { _ in pinchStart = nil }
                    )
                    .overlay { if grid { PhoneGrid(layer: camera.previewLayer).allowsHitTesting(false) } }
                    .overlay {
                        if let focusMark {
                            HStack(spacing: 8) {
                                RoundedRectangle(cornerRadius: 3).stroke(.yellow, lineWidth: 1.5)
                                    .frame(width: 74, height: 74)
                                VStack(spacing: 3) {
                                    Image(systemName: camera.locked ? "lock.fill" : "sun.max.fill")
                                    Text(String(format: "%+.1f", camera.bias)).font(.caption2.monospacedDigit())
                                }
                                .foregroundStyle(.yellow)
                            }
                            .position(x: focusMark.point.x + 20, y: focusMark.point.y)
                            .allowsHitTesting(false)
                        }
                    }
            }
        }

        private func mark(_ point: CGPoint, in size: CGSize, lock: Bool) {
            guard !held else { return }
            let sensor = camera.previewLayer.captureDevicePointConverted(fromLayerPoint: point)
            guard (0...1).contains(sensor.x), (0...1).contains(sensor.y) else { return }
            camera.focus(at: sensor, lock: lock)
            let next = FocusMark(point: point)
            focusMark = next
            guard !lock else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 4) {
                if focusMark == next, !camera.locked { focusMark = nil }
            }
        }

        // MARK: bars

        private var topBar: some View {
            HStack(spacing: 10) {
                let still = camera.settings.mode == .photo
                let lit = still ? camera.flash : camera.torch
                Button(action: leave) {
                    Image(systemName: "house.fill").frame(width: 44, height: 44)
                }
                .opacity(camera.recording ? 0.3 : 1).disabled(camera.recording)
                .accessibilityLabel("Inicio")
                Button { still ? camera.toggleFlash() : camera.toggleTorch() } label: {
                    Image(systemName: still ? (lit ? "bolt.fill" : "bolt.slash.fill") : (lit ? "flashlight.on.fill" : "flashlight.off.fill"))
                        .foregroundStyle(lit ? .yellow : .white).frame(width: 44, height: 44)
                }
                .opacity(camera.torchAvailable ? 1 : 0).disabled(!camera.torchAvailable)
                .accessibilityLabel("Luz")
                Spacer(minLength: 0)
                if !still { clock }
                Spacer(minLength: 0)
                Button { showSettings = true } label: {
                    Text(still ? "Ajustes" : "\(camera.settings.resolution.rawValue) · \(camera.settings.fps)")
                        .font(.footnote.weight(.semibold)).monospacedDigit()
                        .padding(.horizontal, 10).frame(minHeight: 44)
                }
                .opacity(held ? 0.35 : 1).disabled(held)
                .accessibilityLabel("Ajustes de vídeo")
            }
            .padding(.horizontal, 12)
            .overlay(alignment: .bottom) { linkPill.offset(y: 30) }
        }

        private var clock: some View {
            TimelineView(.periodic(from: .now, by: 0.5)) { context in
                let elapsed = Int(camera.startedAt.map { context.date.timeIntervalSince($0) } ?? 0)
                Text(String(format: "%02d:%02d:%02d", elapsed / 3600, elapsed / 60 % 60, elapsed % 60))
                    .font(.system(size: 19, weight: .medium)).monospacedDigit()
                    .padding(.horizontal, 9).padding(.vertical, 3)
                    .background(camera.recording ? PhoneStyle.rec : .clear, in: RoundedRectangle(cornerRadius: 6))
            }
        }

        /// Whoever films always knows whether someone is watching.
        @ViewBuilder private var linkPill: some View {
            if held {
                Button {
                    held = false
                    report()
                } label: { pill("El director lleva la cámara · Recuperar", "hand.raised.fill", PhoneStyle.amber) }
            } else if link.connected != nil, link.waiting {
                pill("Falta que el director te acepte", "hourglass", .white)
            } else if link.connected != nil {
                pill("El director te está viendo", "eye.fill", PhoneStyle.amber)
            } else if link.networkDenied {
                Button {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                } label: { pill("Activa «Red local» en Ajustes", "wifi.exclamationmark", .white) }
            } else if group.room != nil {
                pill("Buscando al director…", "antenna.radiowaves.left.and.right", .white)
            } else {
                Button { DirectorStage.shared.showsGroup = true } label: { pill("Entrar en el grupo del director", "link", .white) }
            }
        }

        private func pill(_ text: String, _ icon: String, _ color: Color) -> some View {
            Label(text, systemImage: icon).font(.caption.weight(.semibold)).foregroundStyle(color)
                .padding(.horizontal, 11).padding(.vertical, 5)
                .background(.black.opacity(0.6), in: Capsule())
                .fixedSize()
        }

        private var zoomBar: some View {
            HStack(spacing: 8) {
                ForEach(camera.lenses, id: \.self) { lens in
                    let next = camera.lenses.first { $0 > lens } ?? .infinity
                    let active = camera.zoom >= lens - 0.04 && camera.zoom < next - 0.04
                    Button { camera.setZoom(lens, smooth: true) } label: {
                        Text(label(active ? camera.zoom : lens) + (active ? "×" : ""))
                            .font(.system(size: active ? 14 : 12, weight: .semibold)).monospacedDigit()
                            .foregroundStyle(active ? .yellow : .white)
                            .frame(width: active ? 46 : 38, height: active ? 46 : 38)
                            .background(.black.opacity(0.5), in: Circle())
                    }
                }
            }
            .padding(5).background(.black.opacity(0.25), in: Capsule())
            .opacity(held ? 0.35 : 1).disabled(held)
        }

        private var modeBar: some View {
            HStack(spacing: 4) {
                ForEach(PhoneMode.allCases) { mode in
                    Button { camera.change { $0.mode = mode } } label: {
                        Text(mode.rawValue.uppercased()).font(.footnote.weight(.semibold))
                            .foregroundStyle(camera.settings.mode == mode ? .yellow : .white)
                            .padding(.horizontal, 12).frame(minHeight: 36)
                    }
                }
            }
            .opacity(camera.recording ? 0 : 1).disabled(camera.recording || held)
        }

        private func label(_ value: Double) -> String {
            let rounded = (value * 10).rounded() / 10
            return rounded == rounded.rounded() ? String(Int(rounded)) : String(format: "%.1f", rounded)
        }

        @ViewBuilder private func shutterBar(vertical: Bool) -> some View {
            let layout = vertical ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
            layout {
                Group {
                    if vertical { flipButton } else { lastClip }
                }
                .frame(maxWidth: .infinity, maxHeight: vertical ? .infinity : nil)
                shutter
                Group {
                    if vertical { lastClip } else { flipButton }
                }
                .frame(maxWidth: .infinity, maxHeight: vertical ? .infinity : nil)
            }
            .frame(width: vertical ? 112 : nil)
            .padding(vertical ? .vertical : .horizontal, 12)
            .padding(vertical ? .trailing : .bottom, 12)
        }

        private var shutter: some View {
            Button { camera.shoot() } label: {
                ZStack {
                    Circle().stroke(.white, lineWidth: 4).frame(width: 76, height: 76)
                    RoundedRectangle(cornerRadius: camera.recording ? 7 : 32)
                        .fill(camera.settings.mode == .photo ? .white : PhoneStyle.rec)
                        .frame(width: camera.recording ? 32 : 64, height: camera.recording ? 32 : 64)
                }
                .animation(.easeInOut(duration: 0.18), value: camera.recording)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(camera.settings.mode == .photo ? "Hacer foto" : camera.recording ? "Parar" : "Grabar")
        }

        private var lastClip: some View {
            Button {
                if let url = URL(string: "photos-redirect://") { UIApplication.shared.open(url) }
            } label: {
                ZStack {
                    RoundedRectangle(cornerRadius: 8).fill(Color(white: 0.16))
                    if let image = camera.lastClip { Image(uiImage: image).resizable().scaledToFill() }
                    if camera.saving { ProgressView().tint(.white) }
                }
                .frame(width: 50, height: 50).clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .disabled(camera.recording)
            .accessibilityLabel("Abrir Fotos")
        }

        private var flipButton: some View {
            Button { camera.flip() } label: {
                Image(systemName: "arrow.triangle.2.circlepath").font(.system(size: 22, weight: .medium))
                    .frame(width: 50, height: 50).background(Color(white: 0.16), in: Circle())
            }
            .opacity(camera.recording || held ? 0.3 : 1).disabled(camera.recording || held)
            .accessibilityLabel("Cambiar de cámara")
        }

        // MARK: messages

        @ViewBuilder private var notices: some View {
            VStack(spacing: 8) {
                if let remoteNotice { banner(remoteNotice, PhoneStyle.amber) }
                if let notice = camera.notice {
                    Button { camera.notice = nil } label: { banner(notice, .white) }.buttonStyle(.plain)
                }
                if link.versionMismatch { banner("Este aparato y el del director llevan versiones distintas.", .white) }
                if camera.access == .granted, !camera.microphone { banner("Sin permiso de micrófono: el vídeo saldrá sin sonido.", .white) }
            }
            .frame(maxHeight: .infinity, alignment: .top)
            .padding(.top, 92).padding(.horizontal, 24)
        }

        private func banner(_ text: String, _ color: Color) -> some View {
            Text(text).font(.subheadline.weight(.semibold)).foregroundStyle(color).multilineTextAlignment(.center)
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(.black.opacity(0.75), in: RoundedRectangle(cornerRadius: 12))
        }

        private var deniedPage: some View {
            VStack(spacing: 16) {
                Text("Falta el permiso de la cámara").font(.title2.bold())
                Text("Ábrelo en Ajustes › HRF Director › Cámara.").foregroundStyle(.secondary)
                Button("Abrir Ajustes") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
                .buttonStyle(.borderedProminent)
                Button("Volver al inicio", action: leave)
            }
            .multilineTextAlignment(.center).padding(24)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.black.ignoresSafeArea())
        }
    }

    private struct PhoneCameraSettingsSheet: View {
        @ObservedObject var camera: PhoneCameraEngine
        @ObservedObject var link: PhoneLink
        var leave: () -> Void
        @Environment(\.dismiss) private var dismiss
        @AppStorage("hrf.phone-grid") private var grid = false
        @AppStorage("hrf.my-name") private var myName = ""

        private func pick<Value: Hashable>(_ path: WritableKeyPath<PhoneCameraSettings, Value>) -> Binding<Value> {
            Binding(
                get: { camera.settings[keyPath: path] },
                set: { value in camera.change { $0[keyPath: path] = value } })
        }

        var body: some View {
            NavigationStack {
                Form {
                    Section {
                        Picker("Resolución", selection: pick(\.resolution)) {
                            ForEach(camera.resolutions) { Text($0.rawValue).tag($0) }
                        }
                        Picker("Imágenes por segundo", selection: pick(\.fps)) {
                            ForEach(camera.rates, id: \.self) { Text(verbatim: "\($0)").tag($0) }
                        }
                        Picker("Color", selection: pick(\.color)) {
                            ForEach(camera.colors) { Text($0.rawValue).tag($0) }
                        }
                        Picker("Estabilización", selection: pick(\.stabilization)) {
                            ForEach(PhoneStabilization.allCases) { Text($0.rawValue).tag($0) }
                        }
                        if camera.proResAvailable { Toggle("ProRes", isOn: pick(\.proRes)) }
                    } header: {
                        Text("Vídeo")
                    } footer: {
                        if camera.settings.proRes { Text("ProRes ocupa muchísimo: varios GB por minuto en 4K.") }
                    }
                    .disabled(camera.recording || camera.settings.mode == .photo)
                    Section("Exposición y color") {
                        if !camera.isoStops.isEmpty {
                            Picker("ISO", selection: Binding(get: { camera.iso }, set: { camera.setExposure(iso: $0, shutter: camera.shutter) })) {
                                Text("Automático").tag(Int?.none)
                                ForEach(camera.isoStops, id: \.self) { Text(verbatim: "\($0)").tag(Int?.some($0)) }
                            }
                            Picker("Obturación", selection: Binding(get: { camera.shutter }, set: { camera.setExposure(iso: camera.iso, shutter: $0) })) {
                                Text("Automática").tag(Int?.none)
                                ForEach(camera.shutterStops, id: \.self) { Text(verbatim: "1/\($0)").tag(Int?.some($0)) }
                            }
                        }
                        Picker("Blancos", selection: Binding(get: { camera.kelvin }, set: { camera.setWhite($0) })) {
                            Text("Automático").tag(Int?.none)
                            ForEach(PhoneCameraEngine.kelvins, id: \.self) { Text(verbatim: "\($0) K").tag(Int?.some($0)) }
                        }
                        Toggle("Cuadrícula", isOn: $grid)
                    }
                    Section {
                        TextField("Nombre de este móvil (opcional)", text: $myName)
                        if let name = link.connected {
                            LabeledContent("Te está viendo", value: name)
                            Button("Dejar de enseñar mi cámara", role: .destructive) { link.forgetDirector() }
                        } else {
                            Text(NetMember.shared.room == nil ? "Buscando al director en este wifi…" : "Buscando al director por wifi y por internet…").foregroundStyle(.secondary)
                            Button("Volver a buscar") { link.searchAgain() }
                        }
                    } header: {
                        Text("Director")
                    } footer: {
                        Text("Por wifi o por internet, si has entrado en su grupo. Si se corta, la grabación sigue en este móvil.")
                    }
                    Section {
                        Button("Cambiar: quiero dirigir") {
                            dismiss()
                            leave()
                        }
                        .disabled(camera.recording)
                    }
                }
                .navigationTitle("Ajustes")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo") { dismiss() } } }
            }
            .presentationDetents([.medium, .large])
            .preferredColorScheme(.dark)
        }
    }

    /// Thirds over the picture itself, not over the black bars.
    private struct PhoneGrid: View {
        var layer: AVCaptureVideoPreviewLayer
        var body: some View {
            Canvas { context, _ in
                let box = layer.layerRectConverted(fromMetadataOutputRect: CGRect(x: 0, y: 0, width: 1, height: 1))
                var lines = Path()
                for step in 1...2 {
                    let part = CGFloat(step) / 3
                    lines.move(to: CGPoint(x: box.minX + box.width * part, y: box.minY))
                    lines.addLine(to: CGPoint(x: box.minX + box.width * part, y: box.maxY))
                    lines.move(to: CGPoint(x: box.minX, y: box.minY + box.height * part))
                    lines.addLine(to: CGPoint(x: box.maxX, y: box.minY + box.height * part))
                }
                context.stroke(lines, with: .color(.white.opacity(0.4)), lineWidth: 0.7)
            }
        }
    }

    /// The live picture, plus the volume and camera buttons as a shutter.
    private struct PhonePreview: UIViewRepresentable {
        var layer: AVCaptureVideoPreviewLayer
        var press: () -> Void

        final class Host: UIView {
            var preview: AVCaptureVideoPreviewLayer?
            override func layoutSubviews() {
                super.layoutSubviews()
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                preview?.frame = bounds
                CATransaction.commit()
            }
        }

        final class Coordinator { var press: () -> Void = {} }

        func makeCoordinator() -> Coordinator { Coordinator() }

        func makeUIView(context: Context) -> Host {
            let view = Host()
            view.preview = layer
            view.layer.addSublayer(layer)
            context.coordinator.press = press
            if #available(iOS 17.2, *) {
                let coordinator = context.coordinator
                let interaction = AVCaptureEventInteraction { event in
                    if event.phase == .ended { coordinator.press() }
                }
                interaction.isEnabled = true
                view.addInteraction(interaction)
            }
            return view
        }

        func updateUIView(_ view: Host, context: Context) { context.coordinator.press = press }
    }
#endif
