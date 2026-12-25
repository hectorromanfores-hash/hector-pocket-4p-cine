import XCTest

/// Touches every choice of the first screen, upright and lying down, and leaves a picture of each.
final class HRFMenuTests: XCTestCase {
    @MainActor private func run() -> [String] {
        var bad: [String] = []
        for (turn, name) in [(UIDeviceOrientation.portrait, "vertical"), (.landscapeLeft, "horizontal")] {
            XCUIDevice.shared.orientation = turn
            for choice in ["Soy el director", "Llevo la Osmo", "Llevo el dron", "Soy cámara", "Manejar la Osmo"] {
                let app = XCUIApplication()
                start(app)
                let menu = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "¿Quién eres?")).firstMatch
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

    /// Always from the first screen, whatever this device was last time.
    @MainActor private func start(_ app: XCUIApplication) {
        app.launchArguments = ["-hrf.role", "menu"]
        app.launch()
    }

    @MainActor private func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().image.jpegData(compressionQuality: 0.6)?.write(to: URL(fileURLWithPath: "/tmp/hrf-shots/\(name).jpg"))
    }

    /// The internet link for real: first however it can, then with no direct way, so only through our bridge.
    @MainActor func testInternet() {
        for relay in ["0", "1"] {
            let app = XCUIApplication()
            app.launchEnvironment["HRF_NETTEST"] = "1"
            app.launchEnvironment["HRF_RELAY"] = relay
            start(app)
            let text = app.staticTexts["nettest"]
            XCTAssertTrue(text.waitForExistence(timeout: 20))
            let ok = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label BEGINSWITH 'INTERNET OK'"), object: text)
            let result = XCTWaiter().wait(for: [ok], timeout: 60)
            print("HRF-RESULT internet relay=\(relay) \(text.label)")
            XCTAssertEqual(result, .completed, text.label)
            app.terminate()
        }
    }

    /// The group: the director's link, the app opened by it, and what each one carries.
    @MainActor func testGroup() {
        continueAfterFailure = true
        XCUIDevice.shared.orientation = .portrait
        let app = XCUIApplication()
        start(app)
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Soy el director")).firstMatch.tap()
        XCTAssertTrue(app.buttons["Añadir"].waitForExistence(timeout: 10))
        shot("director-negro")
        app.buttons["Invitar a mi equipo"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Listo: ya pueden entrar"].waitForExistence(timeout: 30))
        shot("grupo-director")
        app.terminate()
        start(app)
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Llevo la Osmo")).firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Prepáralo una vez"].waitForExistence(timeout: 15))
        shot("osmo-1")
        app.buttons["Preparar"].tap()
        XCTAssertTrue(app.staticTexts["Preparar la Osmo"].waitForExistence(timeout: 10))
        shot("osmo-2")
        app.buttons["Cerrar"].tap()
        app.buttons["Más"].tap()
        app.buttons["El grupo del director"].tap()
        XCTAssertTrue(app.buttons["Pegar el enlace"].waitForExistence(timeout: 10))
        shot("osmo-3")
        app.terminate()
        start(app)
        app.open(URL(string: "hrfdirector://grupo/abcdefghijkmnpqrstuvwxyz")!)
        XCTAssertTrue(app.staticTexts["Llevo el dron"].waitForExistence(timeout: 15))
        shot("grupo-entrar")
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Llevo el dron")).allElementsBoundByIndex.last?.tap()
        XCTAssertTrue(app.staticTexts["Esperando al dron…"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["rtmp://172.20.10.1:1935/live/dron"].exists)
        Thread.sleep(forTimeInterval: 8)
        shot("grupo-dron")
        app.terminate()
        // Chosen once, it opens there; «Inicio» forgets it.
        app.launchArguments = []
        app.launch()
        XCTAssertTrue(app.staticTexts["Esperando al dron…"].waitForExistence(timeout: 15))
        app.buttons["Inicio"].tap()
        XCTAssertTrue(app.staticTexts["¿Quién eres?"].waitForExistence(timeout: 10))
        app.terminate()
        app.launch()
        XCTAssertTrue(app.staticTexts["¿Quién eres?"].waitForExistence(timeout: 15))
    }

    /// The way back never covers another button of the Pocket's own screens.
    @MainActor func testHomeCoversNothing() {
        continueAfterFailure = true
        for screen in ["live", "pair", "cameras"] {
            let app = XCUIApplication()
            app.launchEnvironment["OPV_UI_REVIEW_SCREEN"] = screen
            start(app)
            app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Manejar la Osmo")).firstMatch.tap()
            let home = app.buttons["Inicio"]
            XCTAssertTrue(home.waitForExistence(timeout: 20), screen)
            for (side, name) in [(UIDeviceOrientation.portrait, "v"), (.landscapeLeft, "h")] {
                XCUIDevice.shared.orientation = side
                Thread.sleep(forTimeInterval: 3)
                shot("tapa-\(screen)-\(name)")
                XCTAssertTrue(home.isHittable, "\(screen) \(name)")
                if screen == "live" { XCTAssertTrue(app.buttons["monitor.system.record"].exists) }
                let mine = home.frame
                for other in app.buttons.allElementsBoundByIndex where other.label != "Inicio" && other.exists {
                    let theirs = other.frame
                    if theirs.width < 600, mine.intersects(theirs) { XCTFail("Inicio tapa \(other.label) en \(screen) \(name)") }
                }
            }
            XCUIDevice.shared.orientation = .portrait
            app.terminate()
        }
    }

    /// In and out of the Pocket's monitor, and the first page of adding one to the wall.
    @MainActor func testWays() {
        XCUIDevice.shared.orientation = .portrait
        let app = XCUIApplication()
        start(app)
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Manejar la Osmo")).firstMatch.tap()
        let home = app.buttons["Inicio"]
        XCTAssertTrue(home.waitForExistence(timeout: 15))
        shot("pocket-inicio")
        home.tap()
        let wall = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Soy el director")).firstMatch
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
