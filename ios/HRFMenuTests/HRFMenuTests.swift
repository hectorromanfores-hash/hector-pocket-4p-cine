import XCTest

/// Touches every choice of the first screen, upright and lying down, and leaves a picture of each.
final class HRFMenuTests: XCTestCase {
    @MainActor private func run() -> [String] {
        var bad: [String] = []
        for (turn, name) in [(UIDeviceOrientation.portrait, "vertical"), (.landscapeLeft, "horizontal")] {
            XCUIDevice.shared.orientation = turn
            for choice in ["Dirigir", "Solo la Pocket", "Grabar con este"] {
                let app = XCUIApplication()
                app.launch()
                let menu = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "¿Qué vas a hacer")).firstMatch
                let seen = menu.waitForExistence(timeout: 20)
                let button = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", choice)).firstMatch
                let tag = "\(name)-\(choice.replacingOccurrences(of: " ", with: "_"))"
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

    /// In and out of the Pocket's monitor, and the first page of adding one to the wall.
    @MainActor func testWays() {
        XCUIDevice.shared.orientation = .portrait
        let app = XCUIApplication()
        app.launch()
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Solo la Pocket")).firstMatch.tap()
        let home = app.buttons["Inicio"]
        XCTAssertTrue(home.waitForExistence(timeout: 15))
        shot("pocket-inicio")
        home.tap()
        let wall = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Dirigir")).firstMatch
        XCTAssertTrue(wall.waitForExistence(timeout: 10))
        wall.tap()
        XCTAssertTrue(app.buttons["Añadir"].waitForExistence(timeout: 10))
        app.buttons["Añadir"].tap()
        app.buttons["Una Pocket"].tap()
        let hand = app.staticTexts["Escribirlo a mano"]
        XCTAssertTrue(hand.waitForExistence(timeout: 10))
        shot("wifi-1")
        hand.tap()
        Thread.sleep(forTimeInterval: 1)
        shot("wifi-2")
        XCTAssertTrue(app.buttons["Usar este wifi"].exists)
    }

    @MainActor func testMenu() { XCTAssertEqual(run(), []) }
}
