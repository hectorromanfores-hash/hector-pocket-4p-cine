#if !targetEnvironment(macCatalyst)
    import AVFoundation
    import SwiftUI
    import UIKit

    @MainActor final class WallModel: ObservableObject {
        @Published private(set) var phones: [WallSource] = []
        @Published var droneOn = false {
            didSet {
                guard droneOn != oldValue else { return }
                if droneOn { drone.start() } else { drone.stop() }
            }
        }
        @Published var big: String?
        let drone = WallDrone()
        private let server = WallPhones()

        init() {
            server.changed = { [weak self] sources in
                MainActor.assumeIsolated {
                    guard let self else { return }
                    self.phones = sources
                    if let big = self.big, big != "dron", !sources.contains(where: { $0.id == big }) { self.big = nil }
                }
            }
        }

        var sources: [WallSource] { (droneOn ? [drone.source] : []) + phones }

        func start() {
            UIApplication.shared.isIdleTimerDisabled = true
            server.start()
            if droneOn { drone.start() }
        }

        func stop() {
            UIApplication.shared.isIdleTimerDisabled = false
            server.stop()
            drone.stop()
        }

        func tick() {
            sources.forEach { $0.checkLive() }
            objectWillChange.send()
        }

        var anyRecording: Bool { phones.contains(where: \.recording) }

        func recordAll() {
            let on = !anyRecording
            phones.forEach { $0.command?(["cmd": "record", "on": on]) }
        }
    }

    /// The phones and the drone at once. Touch one to see it large and change its settings.
    struct WallScreen: View {
        var leave: () -> Void
        @StateObject private var model = WallModel()
        @Environment(\.scenePhase) private var scenePhase
        @State private var help = false
        private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

        var body: some View {
            VStack(spacing: 0) {
                bar
                GeometryReader { box in content(box.size) }
                if let source = model.sources.first(where: { $0.id == model.big }) {
                    WallControls(source: source) { model.big = nil }
                }
            }
            .background(Color.black.ignoresSafeArea())
            .foregroundStyle(.white)
            .preferredColorScheme(.dark)
            .persistentSystemOverlays(.hidden)
            .onAppear { model.start() }
            .onDisappear { model.stop() }
            .onReceive(tick) { _ in model.tick() }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { model.start() } else if phase == .background { model.stop() }
            }
            .alert("Añadir un móvil", isPresented: $help) {
                Button("Entendido", role: .cancel) {}
            } message: {
                Text("En el otro aparato, en este mismo wifi, abre HRF Director, elige Grabar y pulsa Permitir. Aparecerá aquí solo. Caben tres.")
            }
        }

        private var bar: some View {
            HStack(spacing: 10) {
                Button("Inicio", action: leave)
                Spacer(minLength: 0)
                Button(model.droneOn ? "Quitar dron" : "Ver dron") { model.droneOn.toggle() }
                Button("Añadir móvil") { help = true }
                if !model.phones.isEmpty {
                    Button(model.anyRecording ? "Parar todo" : "Grabar todo") { model.recordAll() }
                        .tint(model.anyRecording ? PhoneStyle.rec : PhoneStyle.amber)
                }
            }
            .buttonStyle(.bordered)
            .font(.subheadline.weight(.semibold))
            .lineLimit(1).minimumScaleFactor(0.7)
            .padding(.horizontal, 12).padding(.vertical, 8)
        }

        @ViewBuilder private func content(_ size: CGSize) -> some View {
            let shown = model.sources.filter { model.big == nil || $0.id == model.big }
            if shown.isEmpty {
                VStack(spacing: 10) {
                    Text("Esperando a las cámaras").font(.title2.bold())
                    Text("Pulsa «Ver dron» o «Añadir móvil».").foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                let columns = shown.count == 1 ? 1 : (size.width > size.height || shown.count > 3 ? 2 : 1)
                let rows = (shown.count + columns - 1) / columns
                VStack(spacing: 3) {
                    ForEach(0..<rows, id: \.self) { row in
                        HStack(spacing: 3) {
                            ForEach(shown[(row * columns)..<min(shown.count, (row + 1) * columns)]) { source in
                                WallTile(source: source, large: model.big != nil) {
                                    if model.sources.count > 1 || source.isPhone { model.big = source.id }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private struct WallTile: View {
        @ObservedObject var source: WallSource
        var large: Bool
        var open: () -> Void
        @State private var mark: CGPoint?

        var body: some View {
            GeometryReader { box in
                ZStack {
                    Color(white: 0.05)
                    WallPicture(layer: source.layer).opacity(source.live ? 1 : 0)
                    if !source.live { waiting }
                    if let mark { RoundedRectangle(cornerRadius: 4).stroke(PhoneStyle.amber, lineWidth: 2).frame(width: 66, height: 66).position(mark) }
                }
                .overlay(alignment: .bottom) {
                    Text(source.name.uppercased()).font(.caption.weight(.semibold))
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(.black.opacity(0.65), in: RoundedRectangle(cornerRadius: 7)).padding(8)
                }
                .overlay(alignment: .topTrailing) {
                    if source.recording {
                        Text("● " + WallControls.clock(source.elapsed)).font(.caption.weight(.semibold)).monospacedDigit()
                            .padding(.horizontal, 9).padding(.vertical, 4)
                            .background(PhoneStyle.rec, in: RoundedRectangle(cornerRadius: 7)).padding(8)
                    }
                }
                .contentShape(Rectangle())
                .onTapGesture { point in
                    if !large { open() } else if source.isPhone { focus(point, box.size) }
                }
            }
        }

        @ViewBuilder private var waiting: some View {
            if source.isPhone {
                ProgressView().tint(.white)
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Esperando al dron…").font(.headline)
                    Text("1. Conecta su mando a este mismo wifi.")
                    Text("2. En DJI Fly: ··· → Transmisión → directo → RTMP.")
                    Text("3. Escribe esta dirección:")
                    Text(WallDrone.address.map { "rtmp://\($0):\(WallDrone.port)/live/dron" } ?? "Este aparato no está en ningún wifi")
                        .font(.body.monospaced().bold()).foregroundStyle(PhoneStyle.amber).textSelection(.enabled)
                    Text("4. 720P, Fluido, e inicia la retransmisión.")
                }
                .font(.subheadline).minimumScaleFactor(0.6).padding(16)
            }
        }

        /// The place touched, as a fraction of the picture without its black bars.
        private func focus(_ point: CGPoint, _ box: CGSize) {
            let scale = min(box.width / source.size.width, box.height / source.size.height)
            let width = source.size.width * scale, height = source.size.height * scale
            let x = (point.x - (box.width - width) / 2) / width, y = (point.y - (box.height - height) / 2) / height
            guard (0...1).contains(x), (0...1).contains(y) else { return }
            source.command?(["cmd": "focus", "value": (x * 1000).rounded() * 10_000 + (y * 1000).rounded()])
            mark = point
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { if mark == point { mark = nil } }
        }
    }

    /// The phone says which settings it has; this draws them.
    private struct WallControls: View {
        @ObservedObject var source: WallSource
        var close: () -> Void

        static func clock(_ seconds: Int) -> String { String(format: "%02d:%02d", seconds / 60, seconds % 60) }

        private struct Option: Identifiable {
            var id: String
            var label: String
            var items: [(value: String, label: String)]
            var value: String
            var off: Bool
        }

        private var options: [Option] {
            (source.status["options"] as? [[String: Any]] ?? []).compactMap { row in
                guard let key = row["key"] as? String, let label = row["label"] as? String,
                    let items = row["items"] as? [[String]]
                else { return nil }
                return Option(
                    id: key, label: label, items: items.filter { $0.count == 2 }.map { ($0[0], $0[1]) },
                    value: row["value"] as? String ?? "", off: row["off"] as? Bool ?? false)
            }
        }

        private var lenses: [Double] { (source.status["lenses"] as? [NSNumber] ?? []).map(\.doubleValue) }
        private var number: (String) -> Double { { (source.status[$0] as? NSNumber)?.doubleValue ?? 0 } }

        var body: some View {
            VStack(spacing: 8) {
                if source.isPhone {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(options) { option in
                                Menu {
                                    ForEach(option.items, id: \.value) { item in
                                        Button {
                                            source.command?(["cmd": "set", "key": option.id, "text": item.value])
                                        } label: {
                                            if item.value == option.value { Label(item.label, systemImage: "checkmark") } else { Text(item.label) }
                                        }
                                    }
                                } label: {
                                    VStack(spacing: 1) {
                                        Text(option.label).font(.caption2).foregroundStyle(.secondary)
                                        Text(option.items.first { $0.value == option.value }?.label ?? "—").font(.footnote.weight(.semibold))
                                    }
                                    .padding(.horizontal, 12).padding(.vertical, 7)
                                    .background(Color(white: 0.16), in: RoundedRectangle(cornerRadius: 10))
                                }
                                .disabled(option.off)
                            }
                        }
                        .padding(.horizontal, 12)
                    }
                    HStack(spacing: 8) {
                        ForEach(lenses, id: \.self) { lens in
                            Button(String(format: "%g×", lens)) { source.command?(["cmd": "zoom", "value": lens]) }
                        }
                        Button("−") { light(-0.5) }.accessibilityLabel("Más oscuro")
                        Text(String(format: "%+.1f", number("bias"))).font(.footnote.monospacedDigit())
                        Button("+") { light(0.5) }.accessibilityLabel("Más claro")
                        Button(source.photoMode ? "Foto" : source.recording ? "Parar " + Self.clock(source.elapsed) : "Grabar") {
                            source.command?(source.photoMode ? ["cmd": "photo"] : ["cmd": "record", "on": !source.recording])
                        }
                        .tint(PhoneStyle.rec)
                        Button("Todas", action: close)
                    }
                    .buttonStyle(.bordered).lineLimit(1).minimumScaleFactor(0.6)
                } else {
                    HStack(spacing: 16) {
                        Text("Dron").bold()
                        Text("Lo maneja su piloto").foregroundStyle(.secondary)
                        Button("Todas", action: close).buttonStyle(.bordered)
                    }
                }
            }
            .padding(.vertical, 10)
        }

        private func light(_ change: Double) {
            source.command?(["cmd": "bias", "value": max(-3, min(3, number("bias") + change))])
        }
    }

    private struct WallPicture: UIViewRepresentable {
        var layer: AVSampleBufferDisplayLayer

        final class Host: UIView {
            var picture: CALayer?
            override func layoutSubviews() {
                super.layoutSubviews()
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                picture?.frame = bounds
                CATransaction.commit()
            }
        }

        func makeUIView(context: Context) -> Host {
            let view = Host()
            view.picture = layer
            view.layer.addSublayer(layer)
            return view
        }

        func updateUIView(_ view: Host, context: Context) {}
    }
#endif
