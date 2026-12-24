import MonitorUI
import OpenCineAppKit
import OpenCineAppKitApple
import OpenCineCameraControls
import OpenCineCore
import OpenPocketViewCore
import SwiftUI
import OpenCineDJIApple

enum LiveDesign {
    static let background = MonitorTheme.canvas
    static let surface = MonitorTheme.surface
    static let glass = MonitorTheme.surface
    static let glassOpaque = MonitorTheme.surface
    static let chromePlate = MonitorTheme.surface
    static let chromeTint = MonitorTheme.surface
    static let glassBright = MonitorTheme.raised
    static let hairline = MonitorTheme.border
    static let hairlineStrong = MonitorTheme.faint.opacity(0.5)
    static var text: Color { LiveHDRDisplay.app.chromeColor(red: 1, green: 1, blue: 1) }
    static var muted: Color { LiveHDRDisplay.app.chromeColor(hex: 0x8D9293) }
    static var faint: Color { LiveHDRDisplay.app.chromeColor(hex: 0x5E6262) }
    static var accent: Color { LiveHDRDisplay.app.chromeColor(hex: 0x00A3E0) }
    static let accentDim = MonitorTheme.accent.opacity(0.16)
    static var amber: Color { LiveHDRDisplay.app.chromeColor(red: 0.914, green: 0.674, blue: 0.208) }
    static var good: Color { LiveHDRDisplay.app.chromeColor(red: 0.18, green: 0.78, blue: 0.42) }
    /// AE lock yellow: the focus box, its `AE-L` tag and the unlock key.
    static var aeLock: Color { LiveHDRDisplay.app.chromeColor(hex: 0xF5D052) }
    static var rec: Color { LiveHDRDisplay.app.chromeColor(hex: 0xD13034) }
    static var info: Color { accent }
    static let cornerRadius = MonitorTheme.radius
    static let controlHeight: CGFloat = 58
}

/// The shared live chrome reads this app's palette.
extension LiveDesign: LiveChromePalette {
    /// Ink on the accent stays this app's white text.
    static var onAccent: Color { text }
    static var destructive: Color { StartupColors.destructive }

    static func chromeColor(red: CGFloat, green: CGFloat, blue: CGFloat) -> Color {
        LiveHDRDisplay.app.chromeColor(red: red, green: green, blue: blue)
    }
}

typealias CloseButton = LiveCloseButton<LiveDesign>

extension View {
    /// Compositor-owned Field Monitor material; no application-side frame copy.
    func liveChromeGlass(in shape: some Shape, interactive: Bool = false) -> some View {
        monitorGlass(in: shape)
            .environment(\.colorScheme, .dark)
    }
    func liveChromeCapsule(interactive: Bool = false) -> some View {
        liveChromeGlass(in: Capsule(), interactive: interactive)
    }
    func liveChromeCircle(interactive: Bool = false) -> some View {
        liveChromeGlass(in: Circle(), interactive: interactive)
    }
}

enum StartupConnectionCopy {
    static let openSettings = "Abrir Ajustes"
    static let localNetworkDenied =
        "HRF Director necesita permiso de red local para llegar a la cámara. Abre Ajustes, activa Red local para HRF Director y vuelve a intentarlo."
    static let bluetoothDenied =
        "HRF Director necesita Bluetooth para encontrar la cámara. Abre Ajustes, activa Bluetooth para HRF Director y vuelve a intentarlo."
    static let bluetoothOff =
        "El Bluetooth está apagado. Enciéndelo y prueba otra vez."
    static let bluetoothNotReady = "El Bluetooth aún no está listo. Prueba en un momento."
    static let personalHotspotOn =
        "Apaga el punto de acceso personal y prueba otra vez. Con él encendido, este iPhone no puede entrar en el wifi de la cámara."
    /// DJI Frame Tap or a running DJI Mimo holds the camera and blocks pairing and the
    /// video link. `preCheck` and `scanEmptyHint` match Android word for word.
    static let preCheckTitle = "Antes de empezar"
    static let preCheck = "Cierra del todo DJI Mimo y apaga DJI FrameTap."
    static let scanEmptyTitle = "Sigo buscando"
    static let scanEmptyHint =
        "Cierra DJI Mimo en todos los móviles que haya cerca y apaga DJI FrameTap. Mira que la cámara esté encendida y acércate."
    static let pairingDeferred =
        "La cámara aún no está lista. Cierra DJI Mimo en todos los móviles que haya cerca, espera unos segundos y prueba otra vez."
    /// Datalink never answered: another phone holds the camera, or a VPN eats the UDP.
    static let datalinkSilent =
        "La cámara no contesta por su wifi. Cierra DJI Mimo en todos los móviles que haya cerca, apaga DJI FrameTap, pausa la VPN si tienes y prueba otra vez."
    static let bluetoothTimedOut =
        "La cámara ha tardado demasiado. Mira el Bluetooth, cierra DJI Mimo en todos los móviles que haya cerca, apaga DJI FrameTap y prueba otra vez."
    static let bluetoothEnded =
        "La cámara ha cortado la conexión. Cierra DJI Mimo en todos los móviles que haya cerca, apaga DJI FrameTap y prueba otra vez."

    /// Why a Bluetooth scan cannot run (`DjiAppleBluetoothLink.unavailableReason`).
    static let bluetoothProblems: Set<String> = [bluetoothDenied, bluetoothOff, bluetoothNotReady]

    /// Failures the operator can only fix in iOS Settings get an Open Settings action.
    static func opensSettings(_ raw: String) -> Bool {
        raw == localNetworkDenied || raw == bluetoothDenied
    }

    static func friendly(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return trimmed }
        let lower = trimmed.lowercased()
        if lower.contains("datalink handshake") || lower.contains("not ready for the datalink") {
            return datalinkSilent
        }
        if lower.contains("timed out") || lower.contains("timeout") {
            return bluetoothTimedOut
        }
        if lower.contains("disconnected") || lower.contains("camera disappeared") {
            return bluetoothEnded
        }
        if lower.contains("approve") {
            return trimmed
        }
        return trimmed
    }
}

extension AppModel {
    /// The pair wizard in OpenPocketCine's words: the four Pocket and Nano pages, the pre-check (or
    /// the still-looking hint once a scan turns up nothing), the session's live label, a Bluetooth
    /// failure, the camera Wi-Fi joined and a local VPN.
    func pairingWizard() -> PairingWizard {
        #if targetEnvironment(macCatalyst)
            // The Mac cannot join the camera's Wi-Fi: the camera joins the Mac's network.
            let bodies = [
                "Enciende la cámara y déjala cerca de este Mac. Cuando salga en la lista, tócala.",
                "Si la cámara pregunta, acepta en su pantalla. Verás el código HRF. La primera vez espera hasta 90 segundos.",
                "",  // The shared wizard words the Mac's network step.
                "En cuanto llegue la imagen ya puedes manejarla.",
            ]
            let joinLines = ["Deja la cámara encendida", "Puede tardar un minuto; sigo probando"]
        #else
            let bodies = [
                "Enciende la cámara y deja este aparato cerca. Cuando salga en la lista, tócala.",
                "Si la cámara pregunta, acepta en su pantalla. Verás el código HRF. La primera vez espera hasta 90 segundos.",
                "La app entra sola en el wifi de la cámara.",
                "En cuanto llegue la imagen ya puedes manejarla.",
            ]
            let joinLines = [
                "Deja la cámara encendida: ella crea su wifi",
                "Puede tardar un minuto; sigo probando",
            ]
        #endif
        return PairingWizard(
            bodies: bodies,
            approveLines: ["Mira la pantalla de la cámara", "Toca Aceptar cuando lo pida"],
            joinLines: joinLines,
            choosing: cameras.scanLooksEmpty
                ? .init(
                    title: StartupConnectionCopy.scanEmptyTitle, icon: .camera,
                    lines: [StartupConnectionCopy.scanEmptyHint])
                : .init(
                    title: StartupConnectionCopy.preCheckTitle, icon: .phone, lines: [StartupConnectionCopy.preCheck]),
            label: liveLabel,
            discoveryFailure: discoveryFailure, joinedNetwork: session.joinedSSID,
            vpnActive: LocalVPNProbe.isActive())
    }

    /// The wizard with its actions on the pair page. On the Mac, Continue joins the camera to the
    /// camera network (asked once) and the page shows that network with Change network.
    func pairingFlow() -> IntegrationPairingFlow {
        let wizard = pairingWizard()
        let done = { [weak self] in self?.shell.endPairing() ?? () }
        let rescan = { [weak self] in self?.session.startScan() ?? () }
        #if targetEnvironment(macCatalyst)
            return wizard.flow(
                cameras, host: .mac, stationNetwork: cameraNetwork.network,
                connect: { [weak self] in self?.pair($0) },
                content: AnyView(
                    CameraNetworkPairingView(
                        pairing: cameraNetwork, model: cameras, brand: PocketStationNetwork.brand,
                        services: PocketStationNetwork.services)),
                onDone: done, rescan: rescan)
        #else
            return wizard.flow(cameras, onDone: done, rescan: rescan)
        #endif
    }

    /// Pairs a nearby camera: its own Wi-Fi on iPhone and iPad, the camera network on the Mac.
    func pair(_ sighting: CamerasModel.Sighting) {
        #if targetEnvironment(macCatalyst)
            Task { await cameraNetwork.pair(sighting, in: cameras) }
        #else
            cameras.connect(sighting)
        #endif
    }

    /// Main's live label: the scan while choosing, then the session's phase (a connect starts at
    /// the Bluetooth link; the simulator review's scripted camera never moves the session).
    private var liveLabel: String {
        typealias Phase = OpenPocketViewCore.ConnectionPhase
        if cameras.attempts.isEmpty { return Phase.scanning.label }
        return session.phase == .idle ? Phase.connectingGatt.label : session.phase.label
    }

    /// Why Bluetooth discovery is not running, in this app's copy, with Open Settings where only
    /// Settings fixes it.
    var discoveryFailure: ConnectionFailure? {
        guard cameras.attempts.isEmpty, case .failed(let why) = session.phase,
            StartupConnectionCopy.bluetoothProblems.contains(why)
        else { return nil }
        let (reason, code) = CameraSession.reason(nil, why)
        var failure = CameraSession.failure(reason, code, StartupConnectionCopy.friendly(why))
        if StartupConnectionCopy.opensSettings(why) { failure.actions = [.openSettings, .retry] }
        return failure
    }
}
