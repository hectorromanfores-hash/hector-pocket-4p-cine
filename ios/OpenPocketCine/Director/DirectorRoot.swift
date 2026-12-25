#if !targetEnvironment(macCatalyst)
    import SwiftUI
    import UIKit

    /// What this device does on set: direct (the Pocket monitor) or film with its own camera.
    enum DeviceRole: String {
        case director, phoneCamera
        static let key = "hrf.device-role"
        /// What was chosen on the first screen; it stays until «Inicio».
        static let chosen = "hrf.role"
    }

    /// Where this device is. Kept outside the views, so nothing that rebuilds them sends the person back to the menu.
    @MainActor final class DirectorStage: ObservableObject {
        /// What a phone brings to the director of its group.
        enum Load { case pocket, drone }
        enum Screen: Equatable {
            case menu, wall, pocket, camera
            case bridge(Load)

            private static let names: [(String, Screen)] = [
                ("director", .wall), ("osmo", .bridge(.pocket)), ("drone", .bridge(.drone)), ("camera", .camera),
            ]
            /// Only the four people of a shoot are remembered.
            var name: String { Self.names.first { $0.1 == self }?.0 ?? "" }
            init(name: String) { self = Self.names.first { $0.0 == name }?.1 ?? .menu }
        }
        static let shared = DirectorStage()

        @Published private(set) var screen: Screen
        /// A group's link was opened: ask what this phone carries.
        @Published var showsGroup = false

        private init() {
            let memory = UserDefaults.standard
            let filmed = memory.string(forKey: DeviceRole.key) == DeviceRole.phoneCamera.rawValue && UIDevice.current.userInterfaceIdiom == .phone
            screen = Screen(name: memory.string(forKey: DeviceRole.chosen) ?? (filmed ? "camera" : ""))
        }

        func open(_ link: URL) {
            guard link.scheme == "hrfdirector", let code = NetGroup.read(link.absoluteString) else { return }
            NetMember.shared.join(code)
            if screen == .menu { showsGroup = true }
        }

        func go(_ next: Screen) {
            UserDefaults.standard.set(next.name, forKey: DeviceRole.chosen)
            screen = next
        }
    }

    /// First screen: what this device is going to do.
    struct DirectorRoot: View {
        @ObservedObject private var stage = DirectorStage.shared

        var body: some View {
            #if targetEnvironment(simulator)
                if NetSelfTest.wanted { NetSelfTest() } else { pages }
            #else
                pages
            #endif
        }

        private var pages: some View {
            Group { switch stage.screen {
            case .camera: PhoneCameraScreen { stage.go(.menu) }
            case .pocket: PocketOnly { stage.go(.menu) }
            case .wall: WallScreen(load: nil) { stage.go(.menu) }
            case .bridge(let load): WallScreen(load: load) { stage.go(.menu) }
            case .menu:
                RoleChooser { stage.go($0) }
            } }
            .onOpenURL { stage.open($0) }
            .sheet(isPresented: $stage.showsGroup) { GroupSheet(chooses: stage.screen == .menu) { stage.go($0) } }
        }
    }

    /// The Pocket's own monitor, with the way back. The monitor lays itself out on the whole
    /// window, so over it the button goes where it has nothing: under the status at the left edge.
    private struct PocketOnly: View {
        var leave: () -> Void
        private let roomy = UIDevice.current.userInterfaceIdiom == .pad

        var body: some View {
            let watching = PocketApp.model.shell.monitor != nil
            VStack(spacing: 0) {
                AppRoot(makeModel: { PocketApp.model })
                if !watching {
                    home { Label("Inicio", systemImage: "house.fill").frame(maxWidth: .infinity).padding(.vertical, 12) }
                }
            }
            .background(Color.black.ignoresSafeArea())
            .overlay(alignment: .topLeading) {
                if watching, roomy, PocketApp.model.shell.cover == nil, PocketApp.model.control.isRecording != true {
                    home {
                        Label("Inicio", systemImage: "house.fill").padding(.horizontal, 14).frame(height: 44)
                            .background(.black.opacity(0.65), in: Capsule())
                    }
                    .padding(.leading, 12)
                    .padding(.top, 170)
                }
            }
        }

        private func home<Face: View>(@ViewBuilder _ face: () -> Face) -> some View {
            Button {
                PocketApp.model.disconnect()
                leave()
            } label: {
                face().font(.headline).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .foregroundStyle(.white)
        }
    }

    private struct RoleChooser: View {
        var go: (DirectorStage.Screen) -> Void

        private static let version =
            Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        private var device: String { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }

        var body: some View {
            // Centered by its own height, not by the scroll: what is seen is where it is touched.
            GeometryReader { box in
                ScrollView { menu.frame(minHeight: box.size.height) }.scrollBounceBehavior(.basedOnSize)
            }
            .background(Color.black.ignoresSafeArea())
            .foregroundStyle(.white)
            .preferredColorScheme(.dark)
        }

        private var menu: some View {
            VStack(spacing: 18) {
                Text("HRF Director").font(.largeTitle.bold())
                Text("¿Quién eres?").font(.title2.weight(.semibold))
                choice("Soy el director", "Veo todas las cámaras a la vez", "square.grid.2x2.fill", .wall)
                choice("Llevo la Osmo", "Con este \(device) al lado", "camera.fill", .bridge(.pocket))
                choice("Llevo el dron", "Con este \(device) al lado", "airplane", .bridge(.drone))
                choice("Soy cámara", "Grabo con este \(device)", "video.fill", .camera)
                Button("Manejar la Osmo yo solo, sin equipo") { go(.pocket) }
                    .font(.subheadline.weight(.semibold)).foregroundStyle(.secondary).padding(.vertical, 6)
                BrandMark().padding(.top, 10).allowsHitTesting(false)
                Text("Versión \(Self.version)").font(.footnote).foregroundStyle(.secondary)
                AppNews(version: Self.version)
            }
            .frame(maxWidth: 520)
            .padding(24)
            .frame(maxWidth: .infinity)
        }

        private func choice(
            _ title: String, _ detail: String, _ icon: String, _ screen: DirectorStage.Screen
        ) -> some View {
            Button { go(screen) } label: {
                HStack(spacing: 18) {
                    Image(systemName: icon).font(.system(size: 30)).frame(width: 48)
                        .foregroundStyle(PhoneStyle.amber)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(title).font(.title3.weight(.semibold))
                        Text(detail).font(.subheadline).foregroundStyle(.secondary)
                    }
                    .multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                }
                .padding(20)
                .background(Color(white: 0.12), in: RoundedRectangle(cornerRadius: 18))
                .contentShape(RoundedRectangle(cornerRadius: 18))
            }
            .buttonStyle(.plain)
        }
    }

    enum PhoneStyle {
        static let amber = Color(red: 1, green: 176 / 255, blue: 32 / 255)
        static let rec = Color(red: 1, green: 0.23, blue: 0.19)
    }
#endif
