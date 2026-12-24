#if !targetEnvironment(macCatalyst)
    import Foundation

    /// The names the director gives each device, kept between sessions. Safe from any thread.
    enum WallNames {
        private static let key = "hrf.wall-names"

        static func custom(_ id: String) -> String? {
            (UserDefaults.standard.dictionary(forKey: key) as? [String: String])?[id]
        }

        static func set(_ name: String, for id: String) {
            var all = UserDefaults.standard.dictionary(forKey: key) as? [String: String] ?? [:]
            let clean = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(24))
            all[id] = clean.isEmpty ? nil : clean
            UserDefaults.standard.set(all, forKey: key)
        }
    }
#endif
