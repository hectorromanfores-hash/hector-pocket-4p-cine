#if !targetEnvironment(macCatalyst)
    import MapKit
    import SwiftUI
    import UIKit

    /// The director's side: one link for the whole team, always the same.
    struct WallGroupSheet: View {
        @ObservedObject var net: WallNet
        var done: () -> Void
        @State private var renewing = false

        var body: some View {
            NavigationStack {
                Form {
                    Section {
                        if !net.room.isEmpty {
                            let link = NetGroup.link(net.room)
                            if let code = WifiCode.image(link.absoluteString) {
                                Image(uiImage: code).interpolation(.none).resizable().scaledToFit()
                                    .padding(14).background(.white, in: RoundedRectangle(cornerRadius: 14))
                                    .frame(maxWidth: 260).frame(maxWidth: .infinity)
                                    .accessibilityLabel("Código QR de tu grupo")
                            }
                            ShareLink(item: link, message: Text("Abre este enlace en tu iPhone para grabar conmigo.")) {
                                Label("Mandar el enlace por WhatsApp", systemImage: "square.and.arrow.up").bold()
                            }
                        }
                        Label(
                            net.ready ? "Listo: ya pueden entrar" : net.problem ? "Sin internet. Lo sigo intentando…" : "Conectando…",
                            systemImage: net.ready ? "checkmark.circle.fill" : "hourglass"
                        )
                        .foregroundStyle(net.ready ? .green : .secondary)
                    } footer: {
                        Text("Cada uno usa su propio internet, esté donde esté. Necesitan HRF Director en su iPhone.")
                    }
                    Section("Qué hacen ellos") {
                        Text("1. Abren el enlace en su iPhone.")
                        Text("2. Eligen quiénes son: Osmo, dron o cámara.")
                        Text("3. Aquí te sale un aviso y pulsas Aceptar.")
                    }
                    Section {
                        Button("Cambiar el enlace", role: .destructive) { renewing = true }
                    } footer: {
                        Text("Es siempre el mismo enlace. Cámbialo si se lo diste a quien no querías.")
                    }
                }
                .navigationTitle("Invitar a mi equipo")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo", action: done) } }
                .confirmationDialog("El enlace de antes dejará de servir.", isPresented: $renewing, titleVisibility: .visible) {
                    Button("Cambiar el enlace", role: .destructive) { net.renew() }
                }
            }
            .preferredColorScheme(.dark)
        }
    }

    /// Where each one is; only those who said yes.
    struct WallMapSheet: View {
        struct Pin: Identifiable {
            var id: String
            var name: String
            var icon: String
            var at: CLLocationCoordinate2D
        }
        var pins: [Pin]
        var done: () -> Void

        var body: some View {
            NavigationStack {
                Map {
                    ForEach(pins) { pin in Marker(pin.name, systemImage: pin.icon, coordinate: pin.at).tint(.orange) }
                    UserAnnotation()
                }
                .navigationTitle("Dónde está cada uno")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Listo", action: done) } }
            }
        }
    }

    /// Everyone else's side: get into the group once and say what they carry.
    struct GroupSheet: View {
        /// From the first screen it also asks what this person carries.
        var chooses: Bool
        var go: (DirectorStage.Screen) -> Void
        @ObservedObject private var member = NetMember.shared
        @ObservedObject private var place = Whereabouts.shared
        @AppStorage("hrf.my-name") private var myName = ""
        @Environment(\.dismiss) private var dismiss
        @State private var reading = false
        @State private var wrong = false
        private var device: String { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }

        var body: some View {
            NavigationStack {
                Form { if member.room == nil { enter } else { carry } }
                    .navigationTitle("El grupo del director")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } } }
            }
            .preferredColorScheme(.dark)
            .onChange(of: member.room) { _, room in if room != nil, !chooses { dismiss() } }
            .sheet(isPresented: $reading) {
                NavigationStack {
                    WifiCodeReader(other: { text in
                        guard let code = NetGroup.read(text) else { return false }
                        member.join(code)
                        reading = false
                        return true
                    })
                    .ignoresSafeArea()
                    .navigationTitle("Enfoca el código del director")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { reading = false } } }
                }
            }
        }

        @ViewBuilder private var enter: some View {
            Section {
                Text("Pide al director su enlace y ábrelo en este \(device). Entrarás solo.")
            }
            Section {
                Button { reading = true } label: { Label("Enfocar el código del director", systemImage: "qrcode.viewfinder").font(.headline).padding(.vertical, 6) }
                Button {
                    if let code = NetGroup.read(UIPasteboard.general.string ?? "") { member.join(code) } else { wrong = true }
                } label: { Label("Pegar el enlace", systemImage: "doc.on.clipboard") }
                if wrong { Text("Lo copiado no es un enlace de grupo. Copia el que te mandó el director.").foregroundStyle(.red) }
            }
        }

        @ViewBuilder private var carry: some View {
            if chooses { Section {
                option("Llevo la Osmo", "Con este \(device) al lado", "camera.fill", .bridge(.pocket))
                option("Llevo el dron", "Con este \(device) al lado", "airplane", .bridge(.drone))
                option("Soy cámara", "Grabo con este \(device)", "video.fill", .camera)
            } header: {
                Text("¿Quién eres?")
            } footer: {
                Text("El director lo verá por internet. Gasta datos: calcula hasta 1 GB por hora por cámara.")
            } }
            Section {
                TextField("Tu nombre", text: $myName)
                Toggle("Que el director vea dónde estoy", isOn: $place.shares)
            }
            Section { Button("Salir del grupo", role: .destructive) { member.leave() } }
        }

        private func option(_ title: String, _ detail: String, _ icon: String, _ screen: DirectorStage.Screen) -> some View {
            Button {
                dismiss()
                go(screen)
            } label: {
                HStack(spacing: 14) {
                    Image(systemName: icon).font(.title2).frame(width: 36).foregroundStyle(PhoneStyle.amber)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).font(.headline)
                        Text(detail).font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                .padding(.vertical, 6)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }
#endif
