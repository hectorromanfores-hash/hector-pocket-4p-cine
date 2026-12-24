#if !targetEnvironment(macCatalyst)
    import SwiftUI

    /// When this copy stops opening (Apple's free signing lasts seven days) and whether there is a newer one.
    struct AppNews: View {
        var version: String
        @State private var newer: String?

        /// The end of this copy's permission, from the profile Apple's signing leaves in the app.
        static let expires: Date? = {
            guard let file = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
                let data = try? Data(contentsOf: file),
                let start = data.range(of: Data("<?xml".utf8)), let end = data.range(of: Data("</plist>".utf8)),
                start.lowerBound < end.upperBound,
                let plist = try? PropertyListSerialization.propertyList(
                    from: data[start.lowerBound..<end.upperBound], format: nil) as? [String: Any]
            else { return nil }
            return plist["ExpirationDate"] as? Date
        }()

        private var days: Int? { Self.expires.map { Int(($0.timeIntervalSinceNow / 86_400).rounded(.down)) } }

        private var expiry: String? {
            guard let days, let date = Self.expires else { return nil }
            switch days {
            case ..<1: return "Caduca hoy. Renuévala con el PC antes de grabar."
            case 1: return "Caduca mañana. Renuévala con el PC antes de grabar."
            case 2: return "Caduca en 2 días. Renuévala con el PC antes de grabar."
            default:
                let day = date.formatted(.dateTime.day().month(.wide).locale(Locale(identifier: "es_ES")))
                return "Funciona hasta el \(day)"
            }
        }

        var body: some View {
            VStack(spacing: 10) {
                if let expiry {
                    if (days ?? 9) <= 2 { warning(expiry, "clock.badge.exclamationmark.fill") } else {
                        Text(expiry).font(.footnote).foregroundStyle(.secondary)
                    }
                }
                if let newer { warning("Hay una versión nueva: \(newer). Está en tu PC, en la carpeta HRF Director.", "arrow.down.circle.fill") }
            }
            .task {
                guard let url = URL(string: "https://raw.githubusercontent.com/hectorromanfores-hash/hector-pocket-4p-cine/main/hector/version.json"),
                    let (data, _) = try? await URLSession.shared.data(from: url),
                    let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                    let latest = json["version"] as? String, latest.count < 12,
                    latest.compare(version, options: .numeric) == .orderedDescending
                else { return }
                newer = latest
            }
        }

        private func warning(_ text: String, _ icon: String) -> some View {
            Label(text, systemImage: icon).font(.footnote.weight(.semibold)).foregroundStyle(.black)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(PhoneStyle.amber, in: RoundedRectangle(cornerRadius: 12))
        }
    }
#endif
