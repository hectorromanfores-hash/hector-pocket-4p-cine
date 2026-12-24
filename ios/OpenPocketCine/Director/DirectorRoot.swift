#if !targetEnvironment(macCatalyst)
    import SwiftUI
    import UIKit

    /// What this device does on set: direct (the Pocket monitor) or film with its own camera.
    enum DeviceRole: String {
        case director, phoneCamera
        static let key = "hrf.device-role"
    }

    /// First screen: a device that films opens straight on its camera; the others choose each time.
    struct DirectorRoot: View {
        @AppStorage(DeviceRole.key) private var saved = ""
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
                RoleChooser(
                    direct: { directing = true }, watch: { wall = true },
                    film: { saved = DeviceRole.phoneCamera.rawValue })
            }
        }
    }

    private struct RoleChooser: View {
        var direct: () -> Void
        var watch: () -> Void
        var film: () -> Void

        private static let version =
            Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        private var device: String { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }

        var body: some View {
            ScrollView {
                VStack(spacing: 18) {
                    Text("HRF Director").font(.largeTitle.bold())
                    Text("¿Qué vas a hacer con este \(device)?").font(.title3).foregroundStyle(.secondary)
                    choice("Dirigir", "Dirigir la Pocket, el dron y los móviles a la vez", "square.grid.2x2.fill", watch)
                    choice("Solo la Pocket", "Verla, moverla y elegir a quién sigue", "gamecontroller.fill", direct)
                    choice("Grabar con este \(device)", "Usar su cámara y que el director la vea", "video.fill", film)
                    BrandMark().padding(.top, 10)
                    Text("Versión \(Self.version)").font(.footnote).foregroundStyle(.secondary)
                    AppNews(version: Self.version)
                }
                .frame(maxWidth: 520)
                .padding(24)
                .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
            .defaultScrollAnchor(.center)
            .background(Color.black.ignoresSafeArea())
            .foregroundStyle(.white)
            .preferredColorScheme(.dark)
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
            }
            .buttonStyle(.plain)
        }
    }

    enum PhoneStyle {
        static let amber = Color(red: 1, green: 176 / 255, blue: 32 / 255)
        static let rec = Color(red: 1, green: 0.23, blue: 0.19)
    }
#endif
