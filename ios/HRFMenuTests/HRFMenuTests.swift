import XCTest

/// Touches every choice of the first screen, upright and lying down, and leaves a picture of each.
final class HRFMenuTests: XCTestCase {
    @MainActor private func run(old: Bool) -> [String] {
        var bad: [String] = []
        for (turn, name) in [(UIDeviceOrientation.portrait, "vertical"), (.landscapeLeft, "horizontal")] {
            XCUIDevice.shared.orientation = turn
            for choice in ["Dirigir", "Solo la Pocket", "Grabar con este"] {
                let app = XCUIApplication()
                if old { app.launchEnvironment["HRF_OLD_MENU"] = "1" }
                app.launchArguments = ["-hrf.old-role", ""]
                app.launch()
                let menu = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "¿Qué vas a hacer")).firstMatch
                let seen = menu.waitForExistence(timeout: 20)
                let button = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", choice)).firstMatch
                let tag = "\(old ? "antes" : "nuevo")-\(name)-\(choice.replacingOccurrences(of: " ", with: "_"))"
                shot(tag + "-1")
                let where_ = "existe \(button.exists) tocable \(button.exists && button.isHittable) \(button.exists ? button.frame : .zero)"
                if button.exists { button.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
                Thread.sleep(forTimeInterval: 4)
                let stuck = menu.exists
                shot(tag + "-2")
                print("HRF-RESULT \(tag) menu \(seen) \(where_) -> \(stuck ? "NO ENTRA" : "entra") estado \(app.state.rawValue)")
                if !seen || stuck || app.state != .runningForeground { bad.append(tag) }
                app.terminate()
            }
        }
        return bad
    }

    @MainActor private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().image.jpegData(compressionQuality: 0.6)?.write(to: URL(fileURLWithPath: "/tmp/hrf-shots/\(name).jpg"))
    }

    @MainActor func testBefore() { _ = run(old: true) }
    @MainActor func testMenu() { XCTAssertEqual(run(old: false), []) }
}
