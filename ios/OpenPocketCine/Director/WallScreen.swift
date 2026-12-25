#if !targetEnvironment(macCatalyst)
    import AVFoundation
    import SwiftUI
    import UIKit
    import WebKit

    @MainActor final class WallModel: ObservableObject {
        static let limit = 6

        /// One place on the wall.
        enum Place: Identifiable {
            case pocket(Int)
            case source(WallSource)

            var id: String {
                switch self {
                case .pocket(let slot): "pocket-\(slot)"
                case .source(let source): source.id
                }
            }
        }

        @Published private(set) var phones: [WallSource] = []
        @Published private(set) var guests: [WallGuest] = []
        @Published private(set) var requests: [WallRequest] = []
        @Published var big: String?
        @Published private(set) var pocket: WallPocket?
        @Published private(set) var leaving = false
        @Published private(set) var matching = false
        @Published var notice: String?
        let drones = WallDrone()
        private let server = WallPhones()
        /// People who come through the internet.
        let net = WallNet()
        /// This device does not direct: it passes on what it carries to the director of its group.
        var load: DirectorStage.Load?
        private var uplinks: [String: NetUplink] = [:]
        private var nudged: [String: Date] = [:]
        @Published var fromDirector: String?

        init() {
            server.changed = { [weak self] sources in
                MainActor.assumeIsolated {
                    self?.phones = sources
                    self?.tidy()
                }
            }
            net.port = { [server] in server.door }
            server.asked = { [weak self] requests in
                MainActor.assumeIsolated { self?.requests = requests }
            }
        }

        var sources: [WallSource] { drones.sources + filming }
        var places: [Place] { (pocket?.slots ?? []).map(Place.pocket) + sources.map(Place.source) }
        /// The wall starts black: whoever comes from elsewhere appears with their first picture. What the
        /// director adds by hand shows its own steps from the start.
        var shown: [Place] {
            places.filter {
                guard case .source(let source) = $0 else { return true }
                return !source.isPhone || seen.contains(source.id)
            }
        }
        var expected: [String] { filming.filter { !seen.contains($0.id) }.map(\.name) }
        private var seen: Set<String> = []
        var hosting: Bool { WallDrone.hosting }
        var filming: [WallSource] { phones + guests.filter { $0.accepted }.map { $0.source } }
        var full: Bool { places.count >= Self.limit }
        var pocketCount: Int { pocket?.slots.count ?? 0 }
        var anyRecording: Bool { filming.contains(where: \.recording) || pocket?.recording == true }

        private func tidy() {
            if let big, !sources.contains(where: { $0.id == big }) { self.big = nil }
            server.setLimit(Self.limit - (places.count - phones.count))
        }

        func start() {
            UIApplication.shared.isIdleTimerDisabled = true
            WallDrone.sharing = load != nil
            if load == nil {
                server.start()
                openGroup()
            } else {
                Whereabouts.shared.start()
                if load == .drone, drones.sources.isEmpty { drones.add() }
            }
            if !drones.sources.isEmpty { drones.start() }
            if load == .pocket { usePocket() }
            tidy()
        }

        @discardableResult func usePocket() -> WallPocket {
            if let pocket { return pocket }
            let made = WallPocket(carrier: load == .pocket)
            pocket = made
            made.start()
            return made
        }

        /// The Pockets go back to their own Wi-Fi before the wall closes.
        func close(then leave: @escaping () -> Void) {
            guard !leaving else { return }
            leaving = true
            guests.forEach { $0.close() }
            guests = []
            Task {
                await pocket?.close()
                pocket = nil
                leaving = false
                leave()
            }
        }

        func stop() {
            UIApplication.shared.isIdleTimerDisabled = false
            server.stop()
            net.stop()
            uplinks.values.forEach { $0.close() }
            uplinks = [:]
            drones.stop()
        }

        /// The group's link, made the first time it is wanted.
        func openGroup() {
            if NetGroup.mine == nil { NetGroup.make() }
            net.start()
        }

        var pins: [WallMapSheet.Pin] {
            filming.compactMap { source in
                guard let place = source.place else { return nil }
                let icon = source.carried == "drone" ? "airplane" : source.carried == "pocket" ? "camera.fill" : "iphone"
                return .init(id: source.id, name: source.name, icon: icon, at: .init(latitude: place.lat, longitude: place.lon))
            }
        }

        var bridgeState: String { uplinks.values.map(\.state).sorted().first ?? "" }
        private var uplinkRoom: String?
        var bridgeWatched: Bool { uplinks.values.contains(where: \.watched) }

        /// One line to the director for each camera that is here, while it is here.
        private func passOn() {
            if uplinkRoom != NetMember.shared.room {
                // Another group: every line starts again.
                uplinkRoom = NetMember.shared.room
                uplinks.values.forEach { $0.close() }
                uplinks = [:]
                pocket?.slots.forEach { pocket?.session.tiles[$0].onPicture = nil }
            }
            guard load != nil, uplinkRoom != nil else { return }
            var here: Set<String> = []
            let owner = UserDefaults.standard.string(forKey: "hrf.my-name").flatMap { $0.isEmpty ? nil : $0 }
            for source in drones.sources {
                here.insert(source.id)
                if uplinks[source.id] == nil {
                    let link = NetUplink(key: source.id, kind: .drone, name: owner.map { "\(source.name) de \($0)" } ?? source.name)
                    link.command = { [weak self] in self?.obey($0, slot: nil) }
                    source.onSample = { [decoder = link.decoder] in decoder.sample($0, key: $1) }
                    uplinks[source.id] = link
                }
            }
            if load == .pocket, let pocket {
                // The line with the director does not wait for the Osmo: both are looked for at once.
                for slot in [pocket.slots.first ?? 0] {
                    let key = "osmo", tile = pocket.session.tiles[slot]
                    here.insert(key)
                    let link: NetUplink
                    if let old = uplinks[key] {
                        link = old
                    } else {
                        link = NetUplink(key: key, kind: .pocket, name: owner.map { "Osmo de \($0)" } ?? "Osmo")
                        link.command = { [weak self] in self?.obey($0, slot: self?.pocket?.slots.first) }
                        link.report = { [weak pocket] in
                            guard let pocket, let slot = pocket.slots.first else { return [:] }
                            let tile = pocket.session.tiles[slot]
                            let status = tile.settings
                            return [
                                "recording": tile.recordingActive == true, "battery": status.batteryPercent,
                                "free_mb": status.sdTotalMb > 0 ? status.sdFreeMb : status.storageFreeMb,
                            ]
                        }
                        uplinks[key] = link
                    }
                    if pocket.slots.contains(slot), tile.onPicture == nil { tile.onPicture = { [decoder = link.decoder] in decoder.hevc($0) } }
                    // Nothing to open yet: the camera sends a whole picture when it is asked.
                    if link.pictures == 0, tile.hasPicture, Date().timeIntervalSince(nudged[key] ?? .distantPast) > 5 {
                        nudged[key] = Date()
                        tile.askWholePicture()
                    }
                }
            }
            for (key, link) in uplinks where !here.contains(key) {
                link.close()
                uplinks[key] = nil
            }
            uplinks.values.forEach { $0.tick() }
        }

        private func obey(_ command: PhoneCommand, slot: Int?) {
            switch command.name {
            case "message":
                guard !command.text.isEmpty else { return }
                fromDirector = command.text
                UINotificationFeedbackGenerator().notificationOccurred(.warning)
                UIAccessibility.post(notification: .announcement, argument: command.text)
            case "record": if let slot { pocket?.record(command.on, only: slot) }
            default: break
            }
        }

        func tick() {
            sources.forEach { $0.checkLive() }
            let live = Set(filming.filter(\.live).map(\.id)), here = Set(filming.map(\.id))
            let new = live.subtracting(seen)
            seen = seen.union(live).intersection(here)
            if load == nil, let first = filming.first(where: { new.contains($0.id) }) { notice = "\(first.name) ya está en directo" }
            pocket?.tick()
            passOn()
            tidy()
            objectWillChange.send()
        }

        func addDrone() {
            guard !full else { return }
            drones.add()
            tidy()
            objectWillChange.send()
        }

        func answer(_ request: WallRequest, allow: Bool) {
            if let guest = guests.first(where: { $0.source.id == request.id }) {
                guest.answer(allow)
                requests.removeAll { $0.id == request.id }
                if !allow { drop(guest) }
            } else {
                server.answer(request.id, allow: allow)
            }
            tidy()
        }

        /// A link for one person; it stays good while this screen is open.
        func invite() -> WallGuest? {
            if let free = guests.first(where: { !$0.accepted }) { return free }
            guard !full, let guest = WallGuest(number: guests.count + 1) else { return nil }
            guest.changed = { [weak self] in self?.objectWillChange.send() }
            guest.asks = { [weak self] guest in
                guard let self, !self.requests.contains(where: { $0.id == guest.source.id }) else { return }
                self.requests.append(WallRequest(id: guest.source.id, name: guest.source.name))
            }
            guests.append(guest)
            return guest
        }

        private func drop(_ guest: WallGuest) {
            guest.close()
            guests.removeAll { $0 === guest }
        }

        func remove(_ source: WallSource) {
            if source.drone > 0 {
                drones.remove(source.id)
            } else if let guest = guests.first(where: { $0.source === source }) {
                drop(guest)
            } else {
                server.dismiss(source.id)
            }
            big = nil
            tidy()
            objectWillChange.send()
        }

        func recordAll() {
            let on = !anyRecording
            filming.forEach { $0.command?(["cmd": "record", "on": on]) }
            pocket?.record(on)
        }

        func message(_ text: String, to targets: [WallSource]? = nil) {
            let targets = targets ?? filming
            targets.forEach { $0.command?(["cmd": "message", "text": text]) }
            let old = targets.filter(\.outdated).map(\.name)
            notice = old.isEmpty
                ? "Enviado: \(text)"
                : "\(old.joined(separator: " y ")) no lo verá: tiene una versión antigua de HRF Director. Actualízala."
        }

        /// The same whites, size and speed on every camera that offers them. Not while it records.
        func match(kelvin: Int?, size: String?, rate: Int?) {
            guard !matching else { return }
            matching = true
            for source in phones where !source.recording && source.carried == nil {
                if let size { source.command?(["cmd": "set", "key": "res", "text": source.offer("res", like: size) ?? size]) }
                if let rate { source.command?(["cmd": "set", "key": "fps", "text": String(rate)]) }
                if let kelvin { source.command?(["cmd": "set", "key": "wb", "text": kelvin == 0 ? "" : String(kelvin)]) }
            }
            Task {
                await pocket?.match(kelvin: kelvin, size: size, rate: rate)
                matching = false
                notice = "Cámaras igualadas. Mira en cada una que haya cogido los ajustes."
            }
        }
    }

    enum WallMessages {
        static let ready = [
            "Prepárate", "Acércate", "Aléjate", "Más a la izquierda", "Más a la derecha", "Sube la cámara", "Baja la cámara",
            "Quieto", "Sigue a la persona", "Muy bien, sigue así", "Corta",
        ]
    }

    /// The Pockets, the drones and the phones at once. Touch one to see it large with its settings.
    struct WallScreen: View {
        /// What this phone carries for the director of its group; nil when it directs.
        var load: DirectorStage.Load?
        var leave: () -> Void
        @StateObject private var model = WallModel()
        @Environment(\.scenePhase) private var scenePhase
        @State private var sheet: Sheet?
        @State private var guest: WallGuest?
        @State private var writing = false
        @State private var text = ""
        private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

        private enum Sheet: String, Identifiable {
            case pocket, prepare, phone, guest, match, group, map
            var id: String { rawValue }
        }

        var body: some View {
            VStack(spacing: 0) {
                bar
                if let load { CarrierPanel(model: model, load: load, picture: carriedPicture) { sheet = .prepare } }
                GeometryReader { box in content(box.size) }
                if let source = model.sources.first(where: { $0.id == model.big }) {
                    WallControls(source: source, send: { model.message($0, to: [source]) }, remove: { model.remove(source) }) { model.big = nil }
                }
            }
            .background(Color.black.ignoresSafeArea())
            .foregroundStyle(.white)
            .preferredColorScheme(.dark)
            .persistentSystemOverlays(.hidden)
            .onAppear {
                model.load = load
                model.start()
            }
            .onDisappear { model.stop() }
            .onReceive(tick) { _ in model.tick() }
            .onChange(of: scenePhase) { _, phase in
                model.pocket?.session.setApplicationActive(phase == .active)
                if phase == .active { model.start() } else if phase == .background { model.stop() }
            }
            .overlay {
                if model.leaving || model.matching {
                    ProgressView(model.leaving ? "Devolviendo la Pocket a su wifi…" : "Igualando las cámaras…").padding(24)
                        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 16))
                }
            }
            .overlay(alignment: .top) {
                if let request = model.requests.first {
                    asking(request)
                } else if let notice = model.notice {
                    Text(notice).font(.subheadline.weight(.semibold)).multilineTextAlignment(.center)
                        .padding(14).background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 14)).padding(.top, 60)
                        .onTapGesture { model.notice = nil }
                        .task(id: notice) {
                            try? await Task.sleep(for: .seconds(7))
                            if !Task.isCancelled { model.notice = nil }
                        }
                }
            }
            .sheet(item: $sheet) { which in
                switch which {
                case .pocket:
                    if let pocket = model.pocket { WallPocketSheet(pocket: pocket, full: model.full) { sheet = nil } }
                case .prepare: if let pocket = model.pocket { CarrierPrepare(pocket: pocket) { sheet = nil } }
                case .phone: WallInviteSheet { sheet = nil }
                case .guest: WallGuestSheet(guest: guest) { sheet = nil }
                case .group: WallGroupSheet(net: model.net) { sheet = nil }
                case .map: WallMapSheet(pins: model.pins) { sheet = nil }
                case .match: WallMatchSheet(apply: model.match) { sheet = nil }
                }
            }
            .background { if let pocket = model.pocket { WallPocketMonitor(pocket: pocket) } }
            .overlay {
                if let text = model.fromDirector {
                    Text(text).font(.system(size: 34, weight: .bold)).multilineTextAlignment(.center).minimumScaleFactor(0.5)
                        .foregroundStyle(.black).padding(24).frame(maxWidth: 520)
                        .background(PhoneStyle.amber, in: RoundedRectangle(cornerRadius: 22))
                        .padding(24)
                        .onTapGesture { model.fromDirector = nil }
                        .task(id: text) {
                            try? await Task.sleep(for: .seconds(6))
                            if !Task.isCancelled { model.fromDirector = nil }
                        }
                }
            }
            .alert("Mensaje a los móviles", isPresented: $writing) {
                TextField("Escribe el mensaje", text: $text)
                Button("Enviar") {
                    if !text.isEmpty { model.message(String(text.prefix(120))) }
                    text = ""
                }
                Button("Cancelar", role: .cancel) { text = "" }
            }
        }

        private func asking(_ request: WallRequest) -> some View {
            VStack(spacing: 12) {
                Text("«\(request.name)» quiere conectarse").font(.headline)
                HStack(spacing: 12) {
                    Button("Rechazar", role: .destructive) { model.answer(request, allow: false) }
                    Button("Aceptar") { model.answer(request, allow: true) }.tint(.green)
                }
                .buttonStyle(.borderedProminent)
                if model.full { Text("Ya hay seis aparatos: quita uno antes.").font(.footnote) }
            }
            .padding(18)
            .background(Color(white: 0.14), in: RoundedRectangle(cornerRadius: 18))
            .shadow(radius: 12)
            .padding(.top, 56)
        }

        /// For whoever carries a camera: the way back and whether the director sees it.
        private var carrierBar: some View {
            HStack(spacing: 10) {
                Button { model.close(then: leave) } label: { Label("Inicio", systemImage: "house.fill") }.disabled(model.leaving)
                Spacer(minLength: 0)
                if model.bridgeWatched { Label("El director te está viendo", systemImage: "eye.fill").foregroundStyle(PhoneStyle.amber) }
                Menu {
                    if load == .pocket { Button("Preparar la Osmo", systemImage: "camera") { sheet = .prepare } }
                    Button("El grupo del director", systemImage: "link") { DirectorStage.shared.showsGroup = true }
                } label: { Image(systemName: "ellipsis").frame(height: 22) }
                .accessibilityLabel("Más")
            }
            .buttonStyle(.bordered)
            .font(.subheadline.weight(.semibold))
            .lineLimit(1).minimumScaleFactor(0.6)
            .padding(.horizontal, 12).padding(.vertical, 8)
        }

        private var carriedPicture: Bool { load == .pocket ? model.pocket?.step == .ready : model.drones.sources.contains(where: \.live) }

        @ViewBuilder private var bar: some View { if load == nil { directorBar } else { carrierBar } }

        private var directorBar: some View {
            HStack(spacing: 10) {
                Button { model.close(then: leave) } label: { Label("Inicio", systemImage: "house.fill") }.disabled(model.leaving)
                Spacer(minLength: 0)
                Menu {
                    Button("Invitar a mi equipo", systemImage: "person.badge.plus") {
                        model.openGroup()
                        sheet = .group
                    }
                    Button("Una Pocket", systemImage: "camera.fill") {
                        model.usePocket()
                        sheet = .pocket
                    }
                    Button("Un dron", systemImage: "airplane") { model.addDrone() }.disabled(model.full)
                    Button("Un móvil con la app", systemImage: "iphone") { sheet = .phone }
                    Button("Un invitado sin la app", systemImage: "link") {
                        guest = model.invite()
                        sheet = .guest
                    }.disabled(model.full)
                } label: {
                    Label("Añadir", systemImage: "plus")
                }
                if !model.filming.isEmpty {
                    Menu {
                        ForEach(WallMessages.ready, id: \.self) { text in Button(text) { model.message(text) } }
                        Button("Escribir otro…", systemImage: "keyboard") { writing = true }
                    } label: {
                        Label("Mensaje", systemImage: "text.bubble.fill")
                    }
                }
                if !model.pins.isEmpty { Button { sheet = .map } label: { Label("Mapa", systemImage: "map.fill") } }
                if model.phones.count + model.pocketCount > 1 {
                    Button { sheet = .match } label: { Label("Igualar", systemImage: "equal.circle.fill") }
                }
                if !model.filming.isEmpty || model.pocketCount > 0 {
                    Button(model.anyRecording ? "Parar todo" : "Grabar todo") { model.recordAll() }
                        .tint(model.anyRecording ? PhoneStyle.rec : PhoneStyle.amber)
                }
            }
            .buttonStyle(.bordered)
            .menuStyle(.button)
            .labelStyle(WallBarLabel())
            .font(.subheadline.weight(.semibold))
            .lineLimit(1).minimumScaleFactor(0.7)
            .padding(.horizontal, 12).padding(.vertical, 8)
        }

        @ViewBuilder private func content(_ size: CGSize) -> some View {
            let places = (load == .pocket && !carriedPicture ? [] : model.shown).filter { model.big == nil || $0.id == model.big }
            if places.isEmpty, load != nil {
                Color.clear
            } else if places.isEmpty {
                VStack(spacing: 16) {
                    BrandMark(width: 220)
                    Text("Cada cámara saldrá aquí cuando se conecte.").foregroundStyle(.secondary)
                    Button {
                        model.openGroup()
                        sheet = .group
                    } label: { Label("Invitar a mi equipo", systemImage: "person.badge.plus").font(.headline).padding(.horizontal, 10).padding(.vertical, 6) }
                    .buttonStyle(.borderedProminent).tint(PhoneStyle.amber).foregroundStyle(.black)
                    if !model.expected.isEmpty {
                        Text("Sin imagen todavía: " + model.expected.joined(separator: ", ")).font(.footnote).foregroundStyle(.secondary)
                    }
                }
                .multilineTextAlignment(.center).padding(20)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                let count = places.count
                let columns = count == 1 ? 1 : size.width > size.height ? (count > 4 ? 3 : 2) : (count > 3 ? 2 : 1)
                let rows = (count + columns - 1) / columns
                VStack(spacing: 3) {
                    ForEach(0..<rows, id: \.self) { row in
                        HStack(spacing: 3) {
                            ForEach(places[(row * columns)..<min(count, (row + 1) * columns)]) { place in
                                switch place {
                                case .pocket(let slot):
                                    if let pocket = model.pocket { WallPocketTile(pocket: pocket, slot: slot, say: { model.notice = $0 }) }
                                case .source(let source):
                                    WallTile(source: source, large: model.big != nil) { model.big = source.id }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    /// Words on a wide screen, only the icon on a phone held upright.
    private struct WallBarLabel: LabelStyle {
        @Environment(\.horizontalSizeClass) private var width
        func makeBody(configuration: Configuration) -> some View {
            if width == .compact {
                Label(configuration).labelStyle(.iconOnly)
            } else {
                HStack(spacing: 6) {
                    configuration.icon
                    configuration.title
                }
            }
        }
    }

    /// A camera's name, whether it records and what is running out.
    struct WallLabels: ViewModifier {
        var name: String
        var clock: String?
        var warnings: [String]

        func body(content: Content) -> some View {
            content
                .overlay(alignment: .bottom) {
                    Text(name.uppercased()).font(.caption.weight(.semibold)).lineLimit(1)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(.black.opacity(0.65), in: RoundedRectangle(cornerRadius: 7)).padding(8)
                        .allowsHitTesting(false)
                }
                .overlay(alignment: .topTrailing) {
                    if let clock {
                        Text("● " + clock).font(.caption.weight(.semibold)).monospacedDigit()
                            .padding(.horizontal, 9).padding(.vertical, 4)
                            .background(PhoneStyle.rec, in: RoundedRectangle(cornerRadius: 7)).padding(8)
                    }
                }
                .overlay(alignment: .topLeading) {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(warnings, id: \.self) { warning in
                            Label(warning, systemImage: "exclamationmark.triangle.fill").font(.caption.weight(.semibold))
                                .foregroundStyle(.black)
                                .padding(.horizontal, 9).padding(.vertical, 4)
                                .background(PhoneStyle.amber, in: RoundedRectangle(cornerRadius: 7))
                        }
                    }
                    .padding(8)
                    .allowsHitTesting(false)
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
                    if let web = source.web {
                        WallPage(web: web).opacity(source.live ? 1 : 0).allowsHitTesting(false)
                    } else {
                        WallPicture(layer: source.layer).opacity(source.live ? 1 : 0)
                    }
                    if !source.live { waiting }
                    if let mark { RoundedRectangle(cornerRadius: 4).stroke(PhoneStyle.amber, lineWidth: 2).frame(width: 66, height: 66).position(mark) }
                }
                .modifier(
                    WallLabels(
                        name: source.name + (source.throughNet ? " · internet" : ""), clock: source.recording ? WallControls.clock(source.elapsed) : nil,
                        warnings: source.warnings))
                .contentShape(Rectangle())
                .onTapGesture { point in
                    if !large { open() } else if source.isPhone, !source.guest, source.carried == nil { focus(point, box.size) }
                }
            }
        }

        @ViewBuilder private var waiting: some View {
            if source.isPhone {
                ProgressView().tint(.white)
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Esperando al dron…").font(.headline)
                    if WallDrone.sharing {
                        Text("1. En Ajustes › Punto de acceso personal, activa «Permitir a otros conectarse». Conecta el mando a ese wifi.")
                    } else {
                        Text("1. Conecta su mando a este mismo wifi.")
                    }
                    Text("2. En DJI Fly: ··· → Transmisión → directo → RTMP.")
                    Text("3. Escribe esta dirección:")
                    Text(verbatim: WallDrone.address.map { "rtmp://\($0):\(WallDrone.port)/\(WallDrone.path(source.drone))" } ?? "Este aparato no está en ningún wifi")
                        .font(.body.monospaced().bold()).foregroundStyle(PhoneStyle.amber).textSelection(.enabled)
                    Text("4. 720P, Fluido, e inicia la retransmisión.")
                }
                .font(.subheadline).minimumScaleFactor(0.5).padding(16)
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

    /// How a phone that has the app gets here: a code for the Wi-Fi, then the app.
    private struct WallInviteSheet: View {
        var done: () -> Void
        @State private var name = ""
        @State private var password = ""

        var body: some View {
            NavigationStack {
                Form {
                    Section {
                        if !name.isEmpty, let code = WifiCode.image(WifiCode.text(name: name, password: password)) {
                            Image(uiImage: code).interpolation(.none).resizable().scaledToFit()
                                .padding(14).background(.white, in: RoundedRectangle(cornerRadius: 14))
                                .frame(maxWidth: 280).frame(maxWidth: .infinity)
                                .accessibilityLabel("Código QR del wifi \(name)")
                        }
                        TextField("Nombre del wifi", text: $name).textInputAutocapitalization(.never).autocorrectionDisabled()
                        SecureField("Clave del wifi", text: $password)
                    } header: {
                        Text("1. Que entre en tu wifi")
                    } footer: {
                        Text("Enfoca este código con la cámara normal del otro móvil y toca Conectarse. Quien lo enfoque entra en tu wifi: enséñalo solo a tu equipo.")
                    }
                    Section("2. En el otro móvil") {
                        Text("Abre HRF Director y elige «Grabar con este iPhone».")
                        Text("Pulsa Permitir. Aquí te saldrá un aviso para aceptarlo.")
                    }
                }
                .navigationTitle("Añadir un móvil")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo", action: done) } }
            }
            .preferredColorScheme(.dark)
            .onAppear {
                guard let wifi = WallPocket.wifi else { return }
                name = wifi.name
                password = wifi.password
            }
        }
    }

    private struct WallGuestSheet: View {
        var guest: WallGuest?
        var done: () -> Void

        var body: some View {
            NavigationStack {
                Form {
                    if let guest {
                        Section {
                            if let code = WifiCode.image(guest.link.absoluteString) {
                                Image(uiImage: code).interpolation(.none).resizable().scaledToFit()
                                    .padding(14).background(.white, in: RoundedRectangle(cornerRadius: 14))
                                    .frame(maxWidth: 260).frame(maxWidth: .infinity)
                                    .accessibilityLabel("Código QR del enlace de invitado")
                            }
                            ShareLink(item: guest.link, message: Text("Abre este enlace para grabar conmigo. Pulsa «Enseñar mi cámara» y permite la cámara y el micrófono.")) {
                                Label("Mandar el enlace por WhatsApp", systemImage: "square.and.arrow.up").bold()
                            }
                        } footer: {
                            Text("Que lo abra en Safari o Chrome. Necesita internet. Funciona mejor si está en tu mismo wifi.")
                        }
                        Section {
                            Text("Cuando entre, te saldrá un aviso para aceptarlo.")
                            Text("Sirve para una persona y mientras tengas abierta esta pantalla de dirigir.")
                            Text("El vídeo se graba en su móvil, a 1080p como mucho. Al parar, tiene que pulsar «Guardar vídeo».")
                        }
                    } else {
                        Text("Ya hay seis aparatos. Quita uno para invitar a otro.")
                    }
                }
                .navigationTitle("Invitado sin la app")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo", action: done) } }
            }
            .preferredColorScheme(.dark)
        }
    }

    private struct WallMatchSheet: View {
        var apply: (Int?, String?, Int?) -> Void
        var done: () -> Void
        @AppStorage("hrf.match-white") private var white = 5600
        @AppStorage("hrf.match-size") private var size = "4K"
        @AppStorage("hrf.match-rate") private var rate = 30

        var body: some View {
            NavigationStack {
                Form {
                    Section {
                        Picker("Blancos", selection: $white) {
                            Text("No tocar").tag(-1)
                            Text("Automático").tag(0)
                            Text("Interior cálido · 3200 K").tag(3200)
                            Text("Fluorescente · 4000 K").tag(4000)
                            Text("Día de sol · 5600 K").tag(5600)
                            Text("Nublado · 6500 K").tag(6500)
                        }
                        Picker("Resolución", selection: $size) {
                            Text("No tocar").tag("")
                            Text("4K").tag("4K")
                            Text("1080p").tag("HD")
                        }
                        Picker("Imágenes por segundo", selection: $rate) {
                            Text("No tocar").tag(0)
                            ForEach([24, 25, 30, 50, 60], id: \.self) { Text("\($0)").tag($0) }
                        }
                    } footer: {
                        Text("Cada cámara coge lo que pueda; las que estén grabando no se tocan. El dron se ajusta en su mando, y los invitados no se pueden igualar.")
                    }
                    Button("Igualar todas") {
                        apply(white < 0 ? nil : white, size.isEmpty ? nil : size, rate == 0 ? nil : rate)
                        done()
                    }
                    .bold()
                }
                .navigationTitle("Igualar cámaras")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar", action: done) } }
            }
            .presentationDetents([.medium, .large])
            .preferredColorScheme(.dark)
        }
    }

    private struct WallPage: UIViewRepresentable {
        var web: WKWebView

        /// The same page moves between the wall and the large view.
        final class Host: UIView {
            override func layoutSubviews() {
                super.layoutSubviews()
                subviews.forEach { $0.frame = bounds }
            }
        }

        func makeUIView(context: Context) -> Host {
            let view = Host()
            web.alpha = 1
            view.addSubview(web)
            return view
        }

        static func dismantleUIView(_ view: Host, coordinator: ()) {
            for case let web as WKWebView in view.subviews { WallGuest.park(web) }
        }

        func updateUIView(_ view: Host, context: Context) {
            web.alpha = 1
            if web.superview !== view {
                view.addSubview(web)
                view.setNeedsLayout()
            }
        }
    }

    /// The phone says which settings it has; this draws them.
    private struct WallControls: View {
        @ObservedObject var source: WallSource
        var send: (String) -> Void
        var remove: () -> Void
        var close: () -> Void
        @State private var naming = false
        @State private var name = ""
        @State private var writing = false
        @State private var text = ""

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
                        if !source.guest, source.carried == nil {
                            Button("−") { light(-0.5) }.accessibilityLabel("Más oscuro")
                            Text(String(format: "%+.1f", number("bias"))).font(.footnote.monospacedDigit())
                            Button("+") { light(0.5) }.accessibilityLabel("Más claro")
                        }
                        if source.carried == "drone" { Text("Lo maneja su piloto").foregroundStyle(.secondary) } else { Button(source.photoMode ? "Foto" : source.recording ? "Parar " + Self.clock(source.elapsed) : "Grabar") {
                            source.command?(source.photoMode ? ["cmd": "photo"] : ["cmd": "record", "on": !source.recording])
                        }
                        .tint(PhoneStyle.rec) }
                        Button("Todas", action: close)
                    }
                    .buttonStyle(.bordered).lineLimit(1).minimumScaleFactor(0.6)
                    HStack(spacing: 8) {
                        if !source.guest, source.carried == nil {
                            let held = source.status["held"] as? Bool ?? false
                            Button(held ? "Se la dejo al operador" : "Tomo yo la cámara") {
                                source.command?(["cmd": "hold", "on": !held])
                            }
                            .tint(held ? PhoneStyle.amber : .white)
                        }
                        Menu("Mensaje") {
                            ForEach(WallMessages.ready, id: \.self) { text in
                                Button(text) { send(text) }
                            }
                            Button("Escribir otro…") { writing = true }
                        }
                        more
                    }
                    .buttonStyle(.bordered).menuStyle(.button).lineLimit(1).minimumScaleFactor(0.6)
                } else {
                    HStack(spacing: 16) {
                        Text(source.name).bold()
                        Text("Lo maneja su piloto").foregroundStyle(.secondary)
                        more
                        Button("Todas", action: close).buttonStyle(.bordered)
                    }
                    .buttonStyle(.bordered).menuStyle(.button)
                }
            }
            .padding(.vertical, 10)
            .alert("Nombre de esta cámara", isPresented: $naming) {
                TextField("Nombre", text: $name)
                Button("Guardar") { source.rename(name) }
                Button("Cancelar", role: .cancel) {}
            }
            .alert("Mensaje para \(source.name)", isPresented: $writing) {
                TextField("Escribe el mensaje", text: $text)
                Button("Enviar") {
                    if !text.isEmpty { send(String(text.prefix(120))) }
                    text = ""
                }
                Button("Cancelar", role: .cancel) { text = "" }
            }
        }

        private var more: some View {
            Menu("Más") {
                Button("Cambiar el nombre", systemImage: "pencil") {
                    name = source.name
                    naming = true
                }
                Button("Quitar", systemImage: "xmark", role: .destructive, action: remove).disabled(source.recording)
            }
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
