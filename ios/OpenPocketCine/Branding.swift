import MonitorUI
import SwiftUI

/// Launch identity of this fork (based on OpenPocketCine, Apache 2.0): amber on black.
enum AppBrand {
    static var identity: MonitorBrandIdentity {
        MonitorBrandIdentity(
            name: "Héctor Pocket 4P Cine", monogram: "HRF", accent: { Color(red: 1, green: 176 / 255, blue: 32 / 255) },
            glow: Color(red: 150 / 255, green: 92 / 255, blue: 20 / 255))
    }
}

struct LaunchSplashOverlay: View {
    @Binding var isVisible: Bool

    var body: some View {
        MonitorLaunchSplashOverlay(isVisible: $isVisible) {
            MonitorBrandLaunchSplash(AppBrand.identity)
        }
    }
}
