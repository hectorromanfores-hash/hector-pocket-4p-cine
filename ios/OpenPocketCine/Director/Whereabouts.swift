#if !targetEnvironment(macCatalyst)
    import CoreLocation
    import Foundation

    /// Where this device is, for the director of its group, and only while its owner wants to say it.
    @MainActor final class Whereabouts: NSObject, ObservableObject, CLLocationManagerDelegate {
        static let shared = Whereabouts()
        private static let key = "hrf.share-place"

        @Published var shares: Bool {
            didSet {
                UserDefaults.standard.set(shares, forKey: Self.key)
                shares ? start() : stop()
            }
        }
        private let manager = CLLocationManager()
        private var place: CLLocation?

        /// The two numbers for the report; nothing when it is not shared or not known.
        var status: [String: Any] {
            guard shares, NetMember.shared.room != nil, let at = place?.coordinate else { return [:] }
            return ["lat": (at.latitude * 10_000).rounded() / 10_000, "lon": (at.longitude * 10_000).rounded() / 10_000]
        }

        private override init() {
            shares = UserDefaults.standard.bool(forKey: Self.key)
            super.init()
            manager.delegate = self
            manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
            manager.distanceFilter = 25
        }

        func start() {
            guard shares else { return }
            manager.requestWhenInUseAuthorization()
            manager.startUpdatingLocation()
        }

        func stop() {
            manager.stopUpdatingLocation()
            place = nil
        }

        nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
            let last = locations.last
            MainActor.assumeIsolated { place = last }
        }

        nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
    }
#endif
