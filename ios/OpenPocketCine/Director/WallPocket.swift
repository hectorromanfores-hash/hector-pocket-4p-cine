#if !targetEnvironment(macCatalyst)
    import MonitorUI
    import OpenCineAppKit
    import OpenCineCameraVocabulary
    import OpenPocketViewCore
    import SwiftUI

    /// The Pocket's own app, made once: its monitor and the wall share it, so only one of them
    /// ever talks to the camera.
    @MainActor enum PocketApp {
        static let model = AppModel(connects: true)
    }

    /// The Pockets on the wall. They join the Wi-Fi of the drones and the phones (Multiview's own
    /// station mode), so one device directs them all; touched, each opens its complete monitor.
    @MainActor final class WallPocket: ObservableObject {
        struct Slot: Identifiable, Equatable { var id: Int }

        private static let network = "hrf.wall-wifi"
        private static let shares = "hrf.wall-shares-data"
        private static let carried = "hrf.carrier-wifi", mine = "hrf.carrier-osmo"

        /// This phone carries the Osmo for a director somewhere else: the camera always joins the
        /// phone's own hotspot, and everything goes on by itself.
        let carrier: Bool

        let session = MultiviewSession()
        /// The Pocket whose complete monitor is open.
        @Published var live: Slot?
        @Published private(set) var networks: [String] = []
        @Published private(set) var searching = false
        @Published private(set) var searchProblem: String?
        /// What went wrong with the last order, for the wall to say.
        @Published var problem: String?
        private var search: Task<Void, Never>?
        private var running = false
        private var retryAt: Date?
        private var failures = 0

        init(carrier: Bool = false) {
            self.carrier = carrier
            let memory = UserDefaults.standard
            // Version 1.5 kept the hotspot in the same place as the Wi-Fi of the wall.
            if carrier, memory.string(forKey: Self.carried) == nil, memory.bool(forKey: Self.shares) {
                memory.set(memory.string(forKey: Self.network), forKey: Self.carried)
            }
        }

        private var networkKey: String { carrier ? Self.carried : Self.network }
        var savedNetwork: String { UserDefaults.standard.string(forKey: networkKey) ?? "" }
        /// This device shares its mobile data and everything else joins it.
        var sharesData: Bool { carrier || UserDefaults.standard.bool(forKey: Self.shares) }

        static var wifi: (name: String, password: String)? {
            guard let name = UserDefaults.standard.string(forKey: network), !name.isEmpty else { return nil }
            let hotspot = UserDefaults.standard.bool(forKey: shares)
            return (name, MultiviewNetworkStore.load(ssid: name, hotspot: hotspot)?.password ?? "")
        }

        /// The occupied places, in order.
        var slots: [Int] { session.tiles.indices.filter { session.tiles[$0].member.camera != nil } }
        var recording: Bool { slots.contains { session.tiles[$0].recordingActive == true } }

        func id(_ slot: Int) -> String { "pocket-" + (session.tiles[slot].camera?.id.uuidString ?? String(slot)) }

        func name(_ slot: Int) -> String {
            if let custom = WallNames.custom(id(slot)) { return custom }
            let model = session.tiles[slot].camera?.model.name ?? "Pocket"
            let short = model.replacingOccurrences(of: "DJI ", with: "").replacingOccurrences(of: "Osmo ", with: "")
            let same = slots.filter { session.tiles[$0].camera?.model.name == session.tiles[slot].camera?.model.name }
            guard same.count > 1, let place = same.firstIndex(of: slot) else { return short }
            return "\(short) · \(place + 1)"
        }

        func rename(_ slot: Int, _ text: String) {
            WallNames.set(text, for: id(slot))
            objectWillChange.send()
        }

        func warnings(_ slot: Int) -> [String] {
            let status = session.tiles[slot].settings
            var out: [String] = []
            if (1...20).contains(status.batteryPercent), !status.charging { out.append("Batería \(status.batteryPercent) %") }
            let free = status.sdTotalMb > 0 ? status.sdFreeMb : status.storageFreeMb
            let total = status.sdTotalMb > 0 ? status.sdTotalMb : status.storageTotalMb
            if total > 0, free < 5_000 { out.append("Quedan " + String(format: "%.1f", Double(max(0, free)) / 1_000) + " GB") }
            return out
        }

        func start() {
            guard !running else { return }
            running = true
            session.appModel = PocketApp.model
            PocketApp.model.openMultiview()
            session.start()
            if !savedNetwork.isEmpty {
                session.selectNetworkSource(hotspot: sharesData)
                session.selectNetwork(savedNetwork)
                if !session.password.isEmpty { Task { _ = await session.configureNetwork() } }
            }
        }

        // MARK: the Wi-Fi

        /// The Pocket itself looks for the networks near it: iOS does not tell an app their names.
        func findNetworks() {
            guard !searching, slots.isEmpty else { return }
            searching = true
            searchProblem = nil
            networks = []
            search = Task {
                do {
                    try await session.scanNetworks { [weak self] name in
                        guard let self, !name.isEmpty, !self.networks.contains(name) else { return }
                        self.networks.append(name)
                    }
                    if networks.isEmpty { searchProblem = "No ha encontrado ninguno. Escríbelo tú." }
                } catch is CancellationError {
                } catch {
                    if networks.isEmpty { searchProblem = "No se ha podido buscar. Enciende la Pocket, déjala cerca y acepta en su pantalla." }
                }
                searching = false
            }
        }

        func stopSearching() { search?.cancel() }

        func join(_ name: String, password: String, sharing: Bool) async {
            // A search still has to give the Pocket its own Wi-Fi back.
            stopSearching()
            await search?.value
            search = nil
            session.selectNetworkSource(hotspot: sharing)
            session.selectNetwork(name)
            session.password = password
            if await session.configureNetwork() {
                UserDefaults.standard.set(name, forKey: networkKey)
                if !carrier { UserDefaults.standard.set(sharing, forKey: Self.shares) }
            }
        }

        /// Asks for the Wi-Fi again; only with no Pocket on the wall.
        func changeNetwork() {
            guard slots.isEmpty else { return }
            session.selectNetworkSource(hotspot: sharesData)
        }

        func savedPassword(_ name: String, sharing: Bool) -> String {
            MultiviewNetworkStore.load(ssid: name, hotspot: sharing)?.password ?? ""
        }

        // MARK: the cameras

        func add(_ row: String) {
            guard let slot = session.tiles.indices.first(where: { session.tiles[$0].member.camera == nil && !session.tiles[$0].connecting })
            else { return }
            session.coordinator.enqueueAdd(pickerRow: row, slot: slot)
        }

        func remove(_ slot: Int) { _ = session.coordinator.remove(slot: slot) }

        func retry(_ slot: Int) { Task { await session.coordinator.reconnect(slot: slot) } }

        // MARK: carrying it

        /// What whoever carries the Osmo has to do now.
        enum Step: Equatable { case prepare, look, choose, wait, hotspot, busy, ready }

        var step: Step {
            guard session.networkConfigured else { return .prepare }
            if let slot = slots.first {
                let tile = session.tiles[slot]
                if tile.hasPicture { return .ready }
                if failures > 0, Self.isTaken(tile.member.failureMessage) { return .busy }
                return failures > 0 && !WallDrone.hosting ? .hotspot : .wait
            }
            return UserDefaults.standard.string(forKey: Self.mine) == nil && rows.count > 1 ? .choose : .look
        }
        var rows: [MultiviewPickerRow] { session.coordinator.pickerRows() }

        /// The camera still belongs to another device.
        static func isTaken(_ failure: String?) -> Bool { failure?.contains("pair again") == true || failure?.contains("Close other camera") == true }

        static func plain(_ failure: String) -> String {
            if isTaken(failure) { return "Sigue unida a otro aparato. Cierra allí la app, apaga la Pocket y enciéndela." }
            if failure.contains("nearby") || failure.contains("cerca") { return "No la encuentro. Enciéndela y déjala cerca." }
            if failure.contains("Wi-Fi") || failure.contains("wifi") { return "No ha entrado en el wifi. Mira que el nombre y la clave estén bien." }
            return failure
        }

        func take(_ row: String) {
            UserDefaults.standard.set(row, forKey: Self.mine)
            add(row)
        }

        /// Another Osmo, or another name for the hotspot.
        func startOver() {
            slots.forEach(remove)
            UserDefaults.standard.removeObject(forKey: Self.mine)
            failures = 0
            retryAt = nil
        }

        /// About once a second: takes the Osmo that is near, and tries again as long as it takes.
        func tick() {
            guard carrier, running, session.networkConfigured, !searching else { return }
            guard let slot = slots.first else {
                let known = UserDefaults.standard.string(forKey: Self.mine), rows = self.rows
                if let row = rows.first(where: { $0.id == known }) { add(row.id) } else if known == nil, rows.count == 1 { take(rows[0].id) }
                return
            }
            let tile = session.tiles[slot]
            if tile.hasPicture { failures = 0 }
            guard tile.member.failureMessage != nil, !tile.connecting else {
                retryAt = nil
                return
            }
            if let at = retryAt {
                guard Date() >= at else { return }
                retryAt = nil
                retry(slot)
            } else {
                failures += 1
                retryAt = Date().addingTimeInterval(8)
            }
        }

        func open(_ slot: Int) { if session.coordinator.openLiveView(slot: slot) { live = Slot(id: slot) } }

        /// Every Pocket, or one. A camera that does not obey says so: a button that does nothing
        /// and keeps quiet is the worst thing on a shoot.
        func record(_ on: Bool, only: Int? = nil) {
            for slot in only.map({ [$0] }) ?? slots where (session.tiles[slot].recordingActive == true) != on {
                Task { await record(on, slot: slot) }
            }
        }

        private func record(_ on: Bool, slot: Int) async {
            var context = session.coordinator.recordContext(slot: slot)
            // Busy for a moment (just connected, another order on its way): wait instead of dropping it.
            for _ in 0..<8 where !context.canConfirm {
                try? await Task.sleep(for: .milliseconds(400))
                context = session.coordinator.recordContext(slot: slot)
            }
            guard slots.contains(slot), (session.tiles[slot].recordingActive == true) != on else { return }
            let who = name(slot)
            guard context.canConfirm, context.stopping != on else {
                problem = "\(who) no graba: " + (context.refusal ?? "está ocupada. Prueba otra vez.")
                return
            }
            await session.coordinator.record(context.plan, together: false)
            for _ in 0..<10 where (session.tiles[slot].recordingActive == true) != on {
                try? await Task.sleep(for: .milliseconds(300))
            }
            if (session.tiles[slot].recordingActive == true) != on {
                problem = on
                    ? "\(who) no ha empezado a grabar. Mira en su pantalla si tiene tarjeta, espacio y está en modo vídeo."
                    : "\(who) no ha parado. Páralo en la propia cámara."
            }
        }

        /// The same whites, size and speed for every Pocket that offers them. One after another:
        /// the stage lends its settings to one editor at a time.
        func match(kelvin: Int?, size: String?, rate: Int?) async {
            for slot in slots where session.tiles[slot].recordingActive != true {
                let tile = session.tiles[slot]
                guard tile.liveModel == nil, let editor = session.openCameraSettings(tile)?.session else { continue }
                if let kelvin {
                    if kelvin == 0 { editor.setWhiteBalanceAuto() } else { editor.setWhiteBalanceCustom(kelvin: kelvin, tint: 0) }
                }
                let status = tile.settings
                if size != nil || rate != nil {
                    let now = status.videoFormat
                    let fits = status.availableVideoFormats.filter { format in
                        let sizeFits = size.map { Self.isSize(format.resolution.label, $0) } ?? (format.resolution == now?.resolution)
                        let rateFits = rate.map { format.frameRate.fps == $0 } ?? (format.frameRate == now?.frameRate)
                        return sizeFits && rateFits
                    }
                    if let pick = fits.first(where: { $0.resolution == now?.resolution }) ?? fits.first, pick != now {
                        editor.setVideoFormat(resolution: pick.resolution, frameRate: pick.frameRate)
                    }
                }
                try? await Task.sleep(for: .seconds(2))
                session.closeCameraSettings()
            }
        }

        private static func isSize(_ label: String, _ wanted: String) -> Bool {
            wanted == "4K" ? label.hasPrefix("4K") : label.contains("1080") || label.hasPrefix("FHD") || label.hasPrefix("HD")
        }

        /// Gives the Pockets back their own Wi-Fi.
        func close() async {
            guard running else { return }
            stopSearching()
            await search?.value
            live = nil
            _ = await session.closeStage()
            running = false
            PocketApp.model.closeMultiview()
        }
    }

    struct WallPocketTile: View {
        @ObservedObject var pocket: WallPocket
        var slot: Int
        /// Puts an order that failed where the whole wall reads it.
        var say: (String) -> Void
        @State private var welcome = false
        @State private var naming = false
        @State private var newName = ""

        var body: some View {
            let tile = pocket.session.tiles[slot]
            ZStack {
                Color(white: 0.05)
                pocket.session.picture(slot: slot, fill: false).opacity(tile.hasPicture ? 1 : 0)
                if !tile.hasPicture || tile.member.failureMessage != nil { waiting(tile) }
                if welcome {
                    VStack(spacing: 12) {
                        BrandMark(width: 220)
                        Label("Conectada", systemImage: "checkmark.circle.fill")
                            .font(.title3.weight(.semibold)).foregroundStyle(.green)
                    }
                    .padding(20)
                    .background(.black.opacity(0.8), in: RoundedRectangle(cornerRadius: 20))
                    .allowsHitTesting(false)
                    .transition(.opacity)
                }
            }
            .onChange(of: tile.hasPicture) { _, now in
                withAnimation { welcome = now }
                guard now else { return }
                Task {
                    try? await Task.sleep(for: .seconds(2.5))
                    withAnimation { welcome = false }
                }
            }
            .onChange(of: pocket.problem) { _, problem in
                guard let problem else { return }
                say(problem)
                pocket.problem = nil
            }
            .clipped()
            .modifier(
                WallLabels(
                    name: pocket.name(slot), clock: tile.recordingActive == true ? "REC" : nil,
                    warnings: pocket.warnings(slot)))
            .contentShape(Rectangle())
            .onTapGesture { pocket.open(slot) }
            .overlay(alignment: .bottom) {
                if tile.hasPicture {
                    let on = tile.recordingActive == true
                    Button { pocket.record(!on, only: slot) } label: {
                        Label(on ? "Parar" : "Grabar", systemImage: on ? "stop.fill" : "record.circle")
                            .font(.headline).foregroundStyle(.white)
                            .padding(.horizontal, 16).frame(height: 40)
                            .background(on ? Color.red : Color.black.opacity(0.65), in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(on ? "Parar \(pocket.name(slot))" : "Grabar con \(pocket.name(slot))")
                    .padding(6)
                }
            }
            .overlay(alignment: .bottomTrailing) {
                Menu {
                    Button("Cambiar el nombre", systemImage: "pencil") {
                        newName = pocket.name(slot)
                        naming = true
                    }
                    Button("Quitar", systemImage: "xmark", role: .destructive) { pocket.remove(slot) }
                        .disabled(tile.recordingActive == true)
                } label: {
                    Image(systemName: "ellipsis").font(.body.weight(.bold)).foregroundStyle(.white)
                        .frame(width: 44, height: 36).background(.black.opacity(0.6), in: Capsule())
                }
                .accessibilityLabel("Opciones de \(pocket.name(slot))")
                .padding(6)
            }
            .alert("Nombre de esta cámara", isPresented: $naming) {
                TextField("Nombre", text: $newName)
                Button("Guardar") { pocket.rename(slot, newName) }
                Button("Cancelar", role: .cancel) {}
            }
        }

        private func waiting(_ tile: MultiviewSession.Tile) -> some View {
            VStack(spacing: 10) {
                if let failure = tile.member.failureMessage {
                    Text("La Pocket no se ha conectado").font(.headline)
                    Text(WallPocket.plain(failure)).font(.footnote).foregroundStyle(.secondary)
                    HStack {
                        Button("Reintentar") { pocket.retry(slot) }
                        Button("Quitar") { pocket.remove(slot) }
                    }
                    .buttonStyle(.bordered)
                } else {
                    BrandMark(width: 220)
                    Text("Conectando con la Pocket…").font(.headline)
                    Text("Si la Pocket enseña HRF, acepta.").font(.footnote).foregroundStyle(.secondary)
                    Text(tile.member.status).font(.caption).foregroundStyle(.tertiary)
                }
            }
            .multilineTextAlignment(.center)
            .minimumScaleFactor(0.6)
            .padding(12)
        }
    }

    /// Two steps: the Wi-Fi everything shares, then which Pocket.
    struct WallPocketSheet: View {
        @ObservedObject var pocket: WallPocket
        var full: Bool
        var done: () -> Void
        @State private var sharing = false
        @State private var name = ""
        @State private var password = ""
        @State private var reading = false
        @State private var joining = false
        @State private var byHand = false
        @State private var showsKey = false

        private var device: String { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }

        var body: some View {
            let session = pocket.session
            NavigationStack {
                Form {
                    Section { BrandMark().frame(maxWidth: .infinity) }.listRowBackground(Color.clear)
                    if session.networkConfigured { cameras } else { wifi }
                }
                .navigationTitle("Añadir una Pocket")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar", action: done) } }
            }
            .preferredColorScheme(.dark)
            .onAppear {
                sharing = pocket.sharesData
                name = pocket.savedNetwork
                password = name.isEmpty ? "" : pocket.savedPassword(name, sharing: sharing)
            }
            .onDisappear { pocket.stopSearching() }
            .sheet(isPresented: $reading) {
                NavigationStack {
                    WifiCodeReader { found, key in
                        name = found
                        password = key
                        reading = false
                        use()
                    }
                    .ignoresSafeArea()
                    .navigationTitle("Enfoca el QR del wifi")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { reading = false } } }
                }
            }
        }

        private var busy: Bool { joining || pocket.session.configuringNetwork }

        private func use() {
            guard !name.isEmpty, !busy else { return }
            joining = true
            Task {
                await pocket.join(name.trimmingCharacters(in: .whitespaces), password: password, sharing: sharing)
                joining = false
                // What went wrong is only of use beside the name and the key.
                if pocket.session.networkSetupError != nil { byHand = true }
            }
        }

        @ViewBuilder private var wifi: some View {
            let session = pocket.session
            Section {
                Button { reading = true } label: {
                    HStack(spacing: 14) {
                        Image(systemName: "qrcode.viewfinder").font(.system(size: 34))
                        VStack(alignment: .leading, spacing: 3) {
                            Text(busy ? "Un momento…" : "Enfocar el código del wifi").font(.headline)
                            Text("No hay que escribir nada").font(.subheadline).foregroundStyle(.secondary)
                        }
                        if busy { Spacer(); ProgressView() }
                    }
                    .padding(.vertical, 8)
                }
                .disabled(busy)
            } header: {
                Text("1. El wifi de todos, solo la primera vez")
            } footer: {
                Text("El código sale en el PC: Añadir › Código del wifi. O en un iPhone: app Contraseñas › Wifi › tu wifi › Mostrar código QR.")
            }
            Section {
                DisclosureGroup("Escribirlo a mano", isExpanded: $byHand) {
                    HStack {
                        TextField("Nombre del wifi", text: $name)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                        Button(pocket.searching ? "Buscando…" : "Buscar") { pocket.findNetworks() }
                            .buttonStyle(.borderless).disabled(pocket.searching || busy)
                    }
                    ForEach(pocket.networks, id: \.self) { network in
                        Button {
                            name = network
                            password = pocket.savedPassword(network, sharing: sharing)
                        } label: {
                            HStack {
                                Text(network)
                                Spacer()
                                if network == name { Image(systemName: "checkmark").foregroundStyle(PhoneStyle.amber) }
                            }
                        }
                    }
                    if let problem = pocket.searchProblem { Text(problem).font(.footnote).foregroundStyle(.secondary) }
                    HStack {
                        Group {
                            if showsKey { TextField("Clave del wifi", text: $password) } else { SecureField("Clave del wifi", text: $password) }
                        }
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        Button { showsKey.toggle() } label: { Image(systemName: showsKey ? "eye.slash" : "eye") }
                            .buttonStyle(.borderless).accessibilityLabel(showsKey ? "Ocultar la clave" : "Ver la clave")
                    }
                    Button(busy ? "Un momento…" : "Usar este wifi") { use() }.bold().disabled(name.isEmpty || busy)
                }
                if let problem = session.networkSetupError { Text(problem).foregroundStyle(.red) }
            }
            Section {
                Toggle("Estamos en la calle: comparto mis datos", isOn: $sharing)
            } footer: {
                if sharing {
                    Text("En Ajustes › Punto de acceso personal, activa «Permitir a otros conectarse» y vuelve aquí enseguida. Escribe a mano el nombre de este \(device) y la clave que sale en esa pantalla.")
                }
            }
            .onChange(of: sharing) { _, on in if on { byHand = true } }
        }

        @ViewBuilder private var cameras: some View {
            let rows = pocket.session.coordinator.pickerRows()
            Section {
                if full {
                    Text("Ya hay seis aparatos. Quita uno para añadir otro.")
                } else {
                    if rows.isEmpty {
                        HStack(spacing: 12) {
                            ProgressView()
                            Text("Buscando… Enciende la Pocket y déjala cerca.")
                        }
                    }
                    ForEach(rows) { row in
                        Button(row.title) {
                            pocket.add(row.id)
                            done()
                        }
                        .disabled(!row.enabled)
                    }
                }
            } header: {
                Text("2. Toca tu Pocket")
            } footer: {
                Text("Si la Pocket pregunta en su pantalla, acepta. Si ya la habías vinculado, no pregunta nada.")
            }
            if pocket.slots.isEmpty {
                Section {
                    LabeledContent("Wifi", value: pocket.session.coordinator.ssid)
                    Button("Cambiar de wifi") { pocket.changeNetwork() }
                }
            }
        }
    }

    /// The Pocket's complete monitor over the wall, with who moves it: the director or its operator.
    struct WallPocketMonitor: View {
        @ObservedObject var pocket: WallPocket

        var body: some View {
            Color.clear
                .fullScreenCover(item: $pocket.live, onDismiss: { pocket.session.coordinator.closeLiveView() }) { slot in
                    WallPocketLive(pocket: pocket, slot: slot.id)
                }
        }
    }

    private struct WallPocketLive: View {
        @ObservedObject var pocket: WallPocket
        var slot: Int
        @State private var held = false

        var body: some View {
            pocket.session.liveView(slot: slot) { pocket.live = nil }
                .environment(\.font, MonitorTheme.font(16))
                .overlay(alignment: .bottomLeading) {
                    Button {
                        held.toggle()
                        if held { pocket.session.tiles[slot].liveModel?.endGimbalStick() }
                        pocket.session.tiles[slot].liveModel?.operatorHolds = held
                    } label: {
                        Label(held ? "Tomo yo la cámara" : "La mueves tú", systemImage: held ? "hand.raised.fill" : "gamecontroller.fill")
                            .font(.footnote.weight(.semibold))
                            .padding(.horizontal, 12).padding(.vertical, 9)
                            .background(held ? PhoneStyle.amber : Color.black.opacity(0.6), in: Capsule())
                            .foregroundStyle(held ? .black : .white)
                    }
                    .accessibilityHint(held ? "Vuelves a moverla con el mando" : "Se la dejas al operador; los ajustes siguen siendo tuyos")
                    .padding(.leading, 14).padding(.bottom, 74)
                }
                .preferredColorScheme(.dark)
        }
    }
#endif
