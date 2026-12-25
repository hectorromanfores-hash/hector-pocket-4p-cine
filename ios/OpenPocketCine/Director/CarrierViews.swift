#if !targetEnvironment(macCatalyst)
    import SwiftUI
    import UIKit

    /// Three lights and only the step that is missing: whoever carries the Osmo or the drone touches as little as possible.
    struct CarrierPanel: View {
        enum Light { case off, going, on }
        @ObservedObject var model: WallModel
        var load: DirectorStage.Load
        /// The picture of what is carried is already here.
        var picture: Bool
        var prepare: () -> Void

        private var what: String { load == .pocket ? "Osmo" : "Dron" }
        private var device: String { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }

        var body: some View {
            VStack(spacing: 12) {
                HStack(spacing: 8) {
                    light("Punto de acceso", model.hosting || picture ? .on : .going)
                    light(what, picture ? .on : model.hosting ? .going : .off)
                    light("Director", model.bridgeWatched ? .on : NetMember.shared.room == nil ? .off : .going)
                }
                if picture { if !model.bridgeWatched { director } } else if load == .pocket { osmo }
            }
            .padding(.horizontal, 14).padding(.bottom, 10)
        }

        private func light(_ name: String, _ state: Light) -> some View {
            VStack(spacing: 5) {
                Image(systemName: state == .on ? "checkmark.circle.fill" : state == .going ? "circle.dotted" : "circle")
                    .font(.title2)
                    .foregroundStyle(state == .on ? .green : state == .going ? PhoneStyle.amber : .gray)
                Text(name).font(.footnote.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 9)
            .background(Color(white: 0.12), in: RoundedRectangle(cornerRadius: 14))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(name): \(state == .on ? "listo" : state == .going ? "en marcha" : "falta")")
        }

        // MARK: the director

        @ViewBuilder private var director: some View {
            if NetMember.shared.room == nil {
                step("Falta el director", "Pídele su enlace y ábrelo en este \(device).", "link") {
                    big("Entrar en su grupo") { DirectorStage.shared.showsGroup = true }
                }
            } else {
                Text(model.bridgeState.isEmpty ? "Buscando al director…" : "Director: \(model.bridgeState.prefix(1).lowercased() + model.bridgeState.dropFirst())")
                    .font(.subheadline).foregroundStyle(.secondary)
            }
        }

        // MARK: the Osmo

        @ViewBuilder private var osmo: some View {
            switch model.pocket?.step ?? .prepare {
            case .prepare:
                step("Prepáralo una vez", "Hazlo en casa, con la Osmo al lado. Luego ya no te lo vuelve a pedir.", "house") {
                    big("Preparar", prepare)
                }
            case .hotspot:
                step(
                    "La Osmo no encuentra este \(device)",
                    "Abre Punto de acceso, activa «Permitir a otros conectarse» y «Maximizar compatibilidad», espera 5 segundos y vuelve aquí.",
                    "personalhotspot"
                ) {
                    big("Abrir Punto de acceso", PhoneSettings.hotspot)
                    small("Cambiar el nombre o la clave", prepare)
                }
            case .busy:
                step(
                    "La Osmo sigue unida a otro aparato", "Cierra allí la app, apaga la Osmo y enciéndela. Lo sigo intentando solo.",
                    "exclamationmark.triangle"
                ) { EmptyView() }
            case .look:
                step("Buscando tu Osmo…", "Enciéndela y déjala cerca.", "camera") {
                    ProgressView().tint(.white)
                    if !model.hosting { big("Abrir Punto de acceso", PhoneSettings.hotspot) }
                }
            case .choose:
                step("¿Cuál es la tuya?", "Hay varias cerca. Solo te lo pregunto una vez.", "camera") {
                    ForEach(model.pocket?.rows ?? []) { row in big(row.title) { model.pocket?.take(row.id) } }
                }
            case .wait:
                step("Conectando tu Osmo…", "Si la Osmo enseña HRF en su pantalla, acepta.", "camera") { ProgressView().tint(.white) }
            case .ready: EmptyView()
            }
        }

        private func step<Rest: View>(_ title: String, _ detail: String, _ icon: String, @ViewBuilder _ rest: () -> Rest) -> some View {
            VStack(spacing: 14) {
                Image(systemName: icon).font(.system(size: 40)).foregroundStyle(PhoneStyle.amber)
                Text(title).font(.title2.bold())
                Text(detail).font(.body).foregroundStyle(.secondary)
                rest()
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: 460).padding(20)
            .frame(maxWidth: .infinity)
            .background(Color(white: 0.09), in: RoundedRectangle(cornerRadius: 20))
        }

        private func big(_ title: String, _ action: @escaping () -> Void) -> some View {
            Button(action: action) { Text(title).font(.headline).frame(maxWidth: .infinity).padding(.vertical, 8) }
                .buttonStyle(.borderedProminent).tint(PhoneStyle.amber).foregroundStyle(.black)
        }
        private func small(_ title: String, _ action: @escaping () -> Void) -> some View {
            Button(title, action: action).font(.subheadline)
        }
    }

    @MainActor enum PhoneSettings {
        /// Straight to Personal Hotspot; where iOS does not allow it, to Settings.
        static func hotspot() {
            guard let page = URL(string: "App-prefs:INTERNET_TETHERING") else { return }
            UIApplication.shared.open(page) { opened in
                if !opened, let own = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(own) }
            }
        }
    }

    /// The name and the key of this phone's hotspot, once.
    struct CarrierPrepare: View {
        @ObservedObject var pocket: WallPocket
        var done: () -> Void
        @State private var name = ""
        @State private var password = ""
        @State private var working = false
        private var device: String { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }

        var body: some View {
            NavigationStack {
                Form {
                    Section {
                        Button { PhoneSettings.hotspot() } label: { Label("Abrir Punto de acceso", systemImage: "personalhotspot").font(.headline) }
                    } header: {
                        Text("1. Actívalo")
                    } footer: {
                        Text("Está en Ajustes › Punto de acceso personal. Activa «Permitir a otros conectarse» y «Maximizar compatibilidad», y copia la contraseña que sale ahí.")
                    }
                    Section {
                        TextField("Nombre de este \(device)", text: $name).textInputAutocapitalization(.never).autocorrectionDisabled()
                        Button(pocket.searching ? "Buscando… acepta en la Osmo si pregunta" : "Que lo busque la Osmo") { pocket.findNetworks() }
                            .disabled(pocket.searching || working)
                        ForEach(pocket.networks, id: \.self) { network in
                            Button { name = network } label: {
                                HStack {
                                    Text(network)
                                    Spacer()
                                    if network == name { Image(systemName: "checkmark").foregroundStyle(PhoneStyle.amber) }
                                }
                            }
                        }
                        if let problem = pocket.searchProblem { Text(problem).font(.footnote).foregroundStyle(.secondary) }
                    } header: {
                        Text("2. Cómo se llama")
                    } footer: {
                        Text("Tiene que ser igual, letra por letra. Lo ves en Ajustes › General › Información › Nombre.")
                    }
                    Section("3. Su contraseña") {
                        HStack {
                            TextField("Contraseña del punto de acceso", text: $password).textInputAutocapitalization(.never).autocorrectionDisabled()
                            Button("Pegar") { password = (UIPasteboard.general.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
                                .buttonStyle(.borderless)
                        }
                    }
                    Section {
                        Button(working ? "Un momento…" : "Guardar") { save() }.bold()
                            .disabled(name.isEmpty || password.count < 8 || working)
                        if let problem = pocket.session.networkSetupError { Text(problem).foregroundStyle(.red) }
                    }
                    if !pocket.savedNetwork.isEmpty {
                        Section { Button("Voy a llevar otra Osmo") { pocket.startOver(); done() } }
                    }
                }
                .navigationTitle("Preparar la Osmo")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar", action: done) } }
            }
            .preferredColorScheme(.dark)
            .onAppear {
                name = pocket.savedNetwork
                password = name.isEmpty ? "" : pocket.savedPassword(name, sharing: true)
            }
            .onDisappear { pocket.stopSearching() }
        }

        private func save() {
            working = true
            Task {
                // The camera lets go of the old name before it gets the new one.
                for slot in pocket.slots { pocket.remove(slot) }
                for _ in 0..<20 where !pocket.slots.isEmpty { try? await Task.sleep(for: .milliseconds(300)) }
                await pocket.join(name.trimmingCharacters(in: .whitespaces), password: password, sharing: true)
                working = false
                if pocket.session.networkSetupError == nil { done() }
            }
        }
    }
#endif
