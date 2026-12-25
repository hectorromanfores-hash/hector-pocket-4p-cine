#if !targetEnvironment(macCatalyst)
    import SwiftUI
    import UIKit

    /// What this device does on set: direct (the Pocket monitor) or film with its own camera.
    enum DeviceRole: String {
        case director, phoneCamera
        static let key = "hrf.device-role"
    }

    /// Where this device is. Kept outside the views, so nothing that rebuilds them sends the person back to the menu.
    @MainActor final class DirectorStage: ObservableObject {
        /// What a phone brings to the director of its group.
        enum Load { case pocket, drone }
        enum Screen: Equatable {
            case menu, wall, pocket, camera
            case bridge(Load)
        }
        static let shared = DirectorStage()

        @Published private(set) var screen: Screen
        /// A group's link was opened: ask what this phone carries.
        @Published var showsGroup = false

        private init() {
            // An iPhone that films opens straight on its camera. An iPad directs: it always starts on the menu.
            let films = UserDefaults.standard.string(forKey: DeviceRole.key) == DeviceRole.phoneCamera.rawValue
            screen = films && UIDevice.current.userInterfaceIdiom == .phone ? .camera : .menu
        }

        func open(_ link: URL) {
            guard link.scheme == "hrfdirector", let code = NetGroup.read(link.absoluteString) else { return }
            NetMember.shared.join(code)
            if screen == .menu || screen == .camera { showsGroup = true }
        }

        func go(_ next: Screen) {
            UserDefaults.standard.set(next == .camera ? DeviceRole.phoneCamera.rawValue : "", forKey: DeviceRole.key)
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
                RoleChooser(direct: { stage.go(.pocket) }, watch: { stage.go(.wall) }, film: { stage.go(.camera) }, group: { stage.showsGroup = true })
            } }
            .onOpenURL { stage.open($0) }
            .sheet(isPresented: $stage.showsGroup) { GroupSheet { stage.go($0) } }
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
        var direct: () -> Void
        var watch: () -> Void
        var film: () -> Void
        var group: () -> Void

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
                Text("¿Qué vas a hacer con este \(device)?").font(.title3).foregroundStyle(.secondary)
                choice("Dirigir", "Dirigir la Pocket, el dron y los móviles a la vez", "square.grid.2x2.fill", watch)
                choice("Solo la Pocket", "Verla, moverla y elegir a quién sigue", "gamecontroller.fill", direct)
                choice("Grabar con este \(device)", "Usar su cámara y que el director la vea", "video.fill", film)
                choice(
                    "Grupo por internet", NetMember.shared.room == nil ? "Entrar con el enlace de tu director" : "Enseñar al director tu cámara, la Osmo o el dron",
                    "antenna.radiowaves.left.and.right", group)
                BrandMark().padding(.top, 10).allowsHitTesting(false)
                Text("Versión \(Self.version)").font(.footnote).foregroundStyle(.secondary)
                AppNews(version: Self.version)
            }
            .frame(maxWidth: 520)
            .padding(24)
            .frame(maxWidth: .infinity)
        }

        private func choice(
            _ title: String, _ detail: String, _ icon: String, _ action: @escaping () -> Void
        ) -> some View {
            Button(action: action) {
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
