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
        enum Screen { case menu, wall, pocket, camera }
        static let shared = DirectorStage()

        @Published private(set) var screen: Screen

        private init() {
            // An iPhone that films opens straight on its camera. An iPad directs: it always starts on the menu.
            let films = UserDefaults.standard.string(forKey: DeviceRole.key) == DeviceRole.phoneCamera.rawValue
            screen = films && UIDevice.current.userInterfaceIdiom == .phone ? .camera : .menu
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
            #if DEBUG
                if ProcessInfo.processInfo.environment["HRF_OLD_MENU"] != nil { OldDirectorRoot() } else { current }
            #else
                current
            #endif
        }

        @ViewBuilder private var current: some View {
            switch stage.screen {
            case .camera: PhoneCameraScreen { stage.go(.menu) }
            case .pocket: AppRoot(makeModel: { PocketApp.model })
            case .wall: WallScreen { stage.go(.menu) }
            case .menu:
                RoleChooser(direct: { stage.go(.pocket) }, watch: { stage.go(.wall) }, film: { stage.go(.camera) })
            }
        }
    }

    #if DEBUG
    struct OldDirectorRoot: View {
        @AppStorage("hrf.old-role") private var saved = ""
        @State private var directing = false
        @State private var wall = false
        var body: some View {
            if saved == DeviceRole.phoneCamera.rawValue {
                PhoneCameraScreen { saved = "" }
            } else if directing {
                AppRoot(makeModel: { PocketApp.model })
            } else if wall {
                WallScreen { wall = false }
            } else {
                RoleChooser(old: true, direct: { directing = true }, watch: { wall = true }, film: { saved = DeviceRole.phoneCamera.rawValue })
            }
        }
    }
    #endif

    private struct RoleChooser: View {
        var old = false
        var direct: () -> Void
        var watch: () -> Void
        var film: () -> Void

        private static let version =
            Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        private var device: String { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }

        var body: some View {
            Group {
                if old {
                    ScrollView { menu }.scrollBounceBehavior(.basedOnSize).defaultScrollAnchor(.center)
                } else {
                    // Centered by its own height, not by the scroll: what is seen is where it is touched.
                    GeometryReader { box in
                        ScrollView { menu.frame(minHeight: box.size.height) }.scrollBounceBehavior(.basedOnSize)
                    }
                }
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
                BrandMark().padding(.top, 10).allowsHitTesting(old)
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
