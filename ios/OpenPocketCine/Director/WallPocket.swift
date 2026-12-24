#if !targetEnvironment(macCatalyst)
    import MonitorUI
    import OpenCineAppKit
    import OpenPocketViewCore
    import SwiftUI

    /// The Pocket's own app, made once: its monitor and the wall share it, so only one of them
    /// ever talks to the camera.
    @MainActor enum PocketApp {
        static let model = AppModel(connects: true)
    }

    /// The Pocket on the wall. It joins the Wi-Fi of the drone and the phones (Multiview's own
    /// station mode), so one device directs them all; touched, it opens its complete monitor.
    @MainActor final class WallPocket: ObservableObject {
        static let slot = 0
        private static let network = "hrf.wall-wifi"

        let session = MultiviewSession()
        @Published var live = false
        private var running = false
        /// The camera of last time comes back by itself, once.
        private var returning = true

        var savedNetwork: String { UserDefaults.standard.string(forKey: Self.network) ?? "" }
        static var remembered: Bool { UserDefaults.standard.string(forKey: network)?.isEmpty == false }

        var tile: MultiviewSession.Tile { session.tiles[Self.slot] }
        var member: MultiviewMember<MultiviewSession.Tile.Camera> { tile.member }
        var present: Bool { member.camera != nil }
        var recording: Bool { tile.recordingActive == true }

        func start() {
            guard !running else { return }
            running = true
            session.appModel = PocketApp.model
            PocketApp.model.openMultiview()
            session.start()
            if !savedNetwork.isEmpty {
                session.selectNetwork(savedNetwork)
                if !session.password.isEmpty { Task { _ = await session.configureNetwork() } }
            }
        }

        func join(_ name: String, password: String) async {
            session.selectNetwork(name)
            session.password = password
            if await session.configureNetwork() { UserDefaults.standard.set(name, forKey: Self.network) }
        }

        func savedPassword(_ name: String) -> String {
            MultiviewNetworkStore.load(ssid: name, hotspot: false)?.password ?? ""
        }

        func add(_ row: String) {
            returning = false
            session.coordinator.enqueueAdd(pickerRow: row, slot: Self.slot)
        }

        func remove() { _ = session.coordinator.remove(slot: Self.slot) }

        func retry() { Task { await session.coordinator.reconnect(slot: Self.slot) } }

        func tick() {
            guard running, returning, !present, session.coordinator.lastCamerasFound > 0 else { return }
            returning = false
            session.coordinator.reconnectLastCameras()
        }

        func open() { if session.coordinator.openLiveView(slot: Self.slot) { live = true } }

        func record(_ on: Bool) {
            guard present, recording != on else { return }
            let context = session.coordinator.recordContext(slot: Self.slot)
            guard context.canConfirm, context.stopping != on else { return }
            Task { await session.coordinator.record(context.plan, together: false) }
        }

        /// Gives the Pocket back its own Wi-Fi.
        func close() async {
            guard running else { return }
            live = false
            _ = await session.closeStage()
            running = false
            PocketApp.model.closeMultiview()
        }
    }

    struct WallPocketTile: View {
        @ObservedObject var pocket: WallPocket
        @State private var welcome = false

        var body: some View {
            let tile = pocket.tile
            ZStack {
                Color(white: 0.05)
                pocket.session.picture(slot: WallPocket.slot, fill: false).opacity(tile.hasPicture ? 1 : 0)
                if !tile.hasPicture || pocket.member.failureMessage != nil { waiting }
                if welcome {
                    VStack(spacing: 12) {
                        BrandMark(width: 240)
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
            .clipped()
            .overlay(alignment: .bottom) {
                Text("POCKET").font(.caption.weight(.semibold))
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .background(.black.opacity(0.65), in: RoundedRectangle(cornerRadius: 7)).padding(8)
            }
            .overlay(alignment: .topTrailing) {
                if pocket.recording {
                    Text("● REC").font(.caption.weight(.semibold))
                        .padding(.horizontal, 9).padding(.vertical, 4)
                        .background(PhoneStyle.rec, in: RoundedRectangle(cornerRadius: 7)).padding(8)
                }
            }
            .contentShape(Rectangle())
            .onTapGesture { pocket.open() }
        }

        @ViewBuilder private var waiting: some View {
            VStack(spacing: 10) {
                if let failure = pocket.member.failureMessage {
                    Text("La Pocket no se ha conectado").font(.headline)
                    Text(failure).font(.footnote).foregroundStyle(.secondary)
                    HStack {
                        Button("Reintentar") { pocket.retry() }
                        Button("Quitar") { pocket.remove() }
                    }
                    .buttonStyle(.bordered)
                } else {
                    BrandMark(width: 240)
                    Text("Conectando con la Pocket…").font(.headline)
                    Text("Si la Pocket pregunta en su pantalla, acepta.").font(.footnote).foregroundStyle(.secondary)
                    Text(pocket.member.status).font(.caption).foregroundStyle(.tertiary)
                }
            }
            .multilineTextAlignment(.center)
            .padding(16)
        }
    }

    /// Two steps: the Wi-Fi everything shares, then which Pocket.
    struct WallPocketSheet: View {
        @ObservedObject var pocket: WallPocket
        var done: () -> Void
        @State private var name = ""
        @State private var password = ""

        var body: some View {
            let session = pocket.session
            NavigationStack {
                Form {
                    Section {
                        BrandMark().frame(maxWidth: .infinity)
                    }
                    .listRowBackground(Color.clear)
                    if !session.networkConfigured {
                        Section {
                            TextField("Nombre del wifi", text: $name)
                                .textInputAutocapitalization(.never).autocorrectionDisabled()
                            SecureField("Clave del wifi", text: $password)
                            Button(session.configuringNetwork ? "Comprobando…" : "Usar este wifi") {
                                Task { await pocket.join(name.trimmingCharacters(in: .whitespaces), password: password) }
                            }
                            .disabled(name.isEmpty || session.configuringNetwork)
                        } header: {
                            Text("1. El wifi de todos")
                        } footer: {
                            Text(session.networkSetupError
                                ?? "Escribe el wifi en el que está ahora este aparato. La Pocket entrará en él, junto al dron y los móviles. Solo se pide la primera vez.")
                        }
                    } else {
                        Section {
                            let rows = session.coordinator.pickerRows()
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
                        } header: {
                            Text("2. Toca tu Pocket")
                        } footer: {
                            Text("Si la Pocket pregunta en su pantalla, acepta.")
                        }
                    }
                }
                .navigationTitle("Añadir la Pocket")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar", action: done) } }
            }
            .preferredColorScheme(.dark)
            .onAppear {
                name = pocket.savedNetwork
                password = name.isEmpty ? "" : pocket.savedPassword(name)
            }
        }
    }
#endif
