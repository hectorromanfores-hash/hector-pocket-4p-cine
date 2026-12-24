import MonitorPresentation
import MonitorUI
import OpenCineCameraControls
import OpenCineRelayApple
import OpenPocketViewCore
import SwiftUI
import UIKit
import OpenCineAppKit
import OpenCineAppKitApple
import OpenCineApple
import OpenCineFrameIOApple

/// Operator-facing Settings help. Never name a sister app or another camera brand.
enum SettingsHelpCopy {
    static let currentTransport =
        "La Pocket se enlaza por Bluetooth y manda la imagen por su propio wifi."
    static let themeHelp =
        "Oscuro, para que no haga reflejos al grabar."
}


struct SettingsRootView: View {
    var safeArea: EdgeInsets = EdgeInsets()
    var onClose: (() -> Void)? = nil
    @Environment(AppModel.self) private var model

    var body: some View {
        MonitorOperatorSettingsScreen(shell: model.shell, brand: "HRF Director",
            preferences: OperatorPrefs.common, display: OperatorPrefs.display, assist: model.assist,
            library: model.session.mediaLibrary, operatorSession: model.operatorSession,
            configuration: configuration.withCameraPresets(model.cameraPresets)
                .withVoiceControl(MonitorVoiceControl.supported ? model.voiceControl.preferences : nil)
                .withLiveStream(model.liveStream))
        .allowsHitTesting(!model.assist.teleprompterSettingsPresented)
        .accessibilityHidden(model.assist.teleprompterSettingsPresented)
        .overlay {
            // Keep the live picture's UIKit host in the window while the operator imports a script.
            if model.assist.teleprompterSettingsPresented, let reader = model.assist.teleprompter {
                MonitorTeleprompterScreen(model: reader,
                    onClose: { model.assist.teleprompterSettingsPresented = false },
                    onUseScript: model.isLive ? {
                        model.assist.teleprompterEnabled = true
                        model.assist.persist()
                        model.assist.teleprompterSettingsPresented = false
                        closeSettings()
                    } : nil)
            }
        }
        .onDisappear {
            // The flag lives on the assist model, so Settings closing from outside (the session
            // ending, starting to watch) must clear it, or the next Settings opens on the manager.
            guard model.assist.teleprompterSettingsPresented else { return }
            model.assist.teleprompter?.cancelImport()
            model.assist.teleprompterSettingsPresented = false
        }
    }

    private func closeSettings() {
        model.settingsAccount.retire()
        model.settingsSupport.retire()
        if let onClose { onClose() } else { model.shell.dismissCover() }
    }

    private var configuration: MonitorOperatorSettingsConfiguration<MonitorLUTLooks> {
        let transfer = model.monitorTransfer ?? model.monitorColorMode.map(MonitorTransfer.init) ?? .rec709
        return .init(safeArea: safeArea, phase: model.session.phase.label, isLive: model.isLive,
            sharingSubtitle: MonitorSettingsCopy.sharingSubtitle(app: "HRF Director"),
            close: closeSettings,
            disconnect: {
                model.settingsAccount.retire()
                model.settingsSupport.retire()
                model.disconnect()
            }, feedback: feedback, link: link, sharing: sharing,
            assist: .init(state: model.assist, stores: .app, falseColorLooks: .app, palette: LiveDesign.self,
                haptics: .app, transfer: transfer, clipByte: model.monitorSamples.exposureCeiling.clipByte(transfer: transfer),
                exposureHelp: "Enseña el medidor de exposición de la cámara a la izquierda de la imagen. No cambia nada en la cámara.",
                lookLabel: model.assist.lutStatusLabel, lookCatalog: { AnyView(LUTPicker(assist: model.assist)) }),
            controls: .init(recordConfirmation: Bindable(model).recordConfirmationEnabled,
                haptics: .init(value: Bindable(model).hapticsEnabled, help: MonitorSettingsCopy.gimbalHaptics),
                keepAwake: .init(value: Bindable(model).keepScreenAwake, help: MonitorSettingsCopy.keepScreenAwake),
                input: .init(remoteShutter: .volumeButtons(enabled: Bindable(model).remoteShutterEnabled)),
                motion: motion),
            display: .init(hdr: .init(value: Bindable(model).hdrDisplay, help: MonitorSettingsCopy.hdrPanel(cameraMode: "modo de color HDR/HLG")),
                sections: availableDisplay),
            cache: .init(source: cache,
                cacheOriginals: .init(value: Bindable(model).cacheFullResolution, help: MonitorSettingsCopy.cacheFullResolution),
                clearHelp: MonitorSettingsCopy.clearAllCamerasCache),
            account: .init(title: "Frame.io", help: MonitorSettingsCopy.accountHelp(service: "Frame.io"), model: model.settingsAccount,
                actions: model.settingsAccountActions, readState: { accountState },
                consentTitle: MonitorSettingsCopy.accountConsentTitle,
                consentMessage: MonitorSettingsCopy.accountConsentMessage(service: "Frame.io"),
                consentAction: MonitorSettingsCopy.accountConsentAction),
            support: support,
            information: .init(theme: "DJI Black", protocolName: "DUML / BLE + Wi-Fi", version: Self.appVersionText,
                themeHelp: SettingsHelpCopy.themeHelp, protocolHelp: "Cómo habla la app con la cámara, por Bluetooth y wifi.",
                versionHelp: MonitorSettingsCopy.versionHelp(app: "HRF Director")))
    }

    private func feedback() { OperatorSettingsHaptics.selection(enabled: model.hapticsEnabled) }

    private var link: MonitorSettingsLinkSource {
        .init(transport: model.isLive ? "Bluetooth y wifi conectados" : "Sin conectar",
            transportHelp: SettingsHelpCopy.currentTransport, phase: model.session.phase.label,
            phaseHelp: "Por dónde va la conexión con la cámara.", network: model.session.joinedSSID.flatMap { $0.isEmpty ? nil : $0 },
            networkHelp: "El wifi que usa ahora. La clave se queda en este aparato.",
            signalBars: model.session.liveSignalBars, saved: model.savedCameras.map { camera in
                let network = camera.lastSSID
                return .init(id: camera.id, name: camera.displayName,
                    detail: camera.modelName + (network.map { " · \($0)" } ?? ""), network: network)
            }, savedHelp: "Para enlazar una cámara nueva, ve a la lista de cámaras.",
            processing: .init(upscaler: Binding(get: { FeedUpscaleSwitch.shared.upscaler },
                set: { FeedUpscaleSwitch.shared.upscaler = $0 })))
    }

    private var sharing: MonitorSettingsSharingSource {
        .init(enabled: !model.session.isMultiviewBorrowed, unavailableHelp: "Conecta una cámara para poder compartir su imagen.",
            sharing: Binding(get: { model.shareThisFeed }, set: model.setShareThisFeed),
            passcode: Bindable(model).sharePasscode, controlRequests: Bindable(model).controlRequestsAllowed,
            priority: Bindable(model).broadcastPriority,
            help: .init(sharing: MonitorSettingsCopy.shareThisFeed, passcode: MonitorSettingsCopy.watcherPasscode,
                controlRequests: MonitorSettingsCopy.controlRequests, priority: MonitorSettingsCopy.broadcastPriority),
            browseHelp: MonitorSettingsCopy.shareThisFeed, browse: model.openWatcherBrowse,
            passcodeChanged: { WatcherRelayKeychain.app.hostPasscode = $0 },
            joinCode: { AnyView(WatcherWiFiCodeSheet().environment(model)) })
    }

    private var motion: MonitorSettingsMotionSource {
        let capabilities = OsmoMonitorPresentation.capabilities(model.session)
        return .init(sensitivity: capabilities.gimbal ? .init(value: Bindable(model).gimbalStickSensitivity,
                range: 1...5, help: MonitorSettingsCopy.joystickSensitivity, feedback: feedback) : nil,
            headTracking: capabilities.headTracking ? .init(value: Bindable(model).headTrackingEnabled,
                help: MonitorSettingsCopy.headTracking, feedback: feedback) : nil,
            joystick: capabilities.gimbal ? .init(
                size: .init(options: MonitorJoystickSize.allCases.map(\.label),
                    selection: Binding(get: { model.virtualJoystickSize.label }, set: { model.virtualJoystickSize = MonitorJoystickSize.fromLabel($0) }),
                    help: MonitorSettingsCopy.virtualJoystickSize, feedback: feedback),
                invertPan: .init(value: Bindable(model).virtualJoystickInvertPan,
                    help: MonitorSettingsCopy.virtualJoystickInvertPan, feedback: feedback),
                invertTilt: .init(value: Bindable(model).virtualJoystickInvertTilt,
                    help: MonitorSettingsCopy.virtualJoystickInvertTilt, feedback: feedback),
                deadZone: .init(value: Bindable(model).virtualJoystickDeadzonePercent,
                    range: GimbalStick.deadzonePercentRange, help: MonitorSettingsCopy.virtualJoystickDeadzone, suffix: "%", feedback: feedback),
                response: .init(options: GimbalStick.ResponseCurve.allCases.map(\.label),
                    selection: Binding(get: { model.virtualJoystickResponseCurve.label }, set: { model.virtualJoystickResponseCurve = GimbalStick.ResponseCurve.fromLabel($0) }),
                    help: MonitorSettingsCopy.virtualJoystickResponse, feedback: feedback), identifier: "gimbal.virtual") : nil,
            controller: .init(options: GamepadGimbalStick.allCases.map(\.label),
                selection: Binding(get: { OperatorPrefs.gimbalGamepadStick.label }, set: {
                    let next = GamepadGimbalStick.fromLabel($0)
                    guard next != OperatorPrefs.gimbalGamepadStick else { return }
                    OperatorPrefs.gimbalGamepadStick = next
                    model.gimbalPadHeld = false
                    model.session.gimbal.endStick()
                }), help: MonitorSettingsCopy.gimbalJoystick, feedback: feedback),
            controllerStatus: model.gamepadConnected ? "Connected" : "Sin conectar", controllerHelp: MonitorSettingsCopy.gamepad)
    }

    private var availableDisplay: Set<MonitorDisplayChrome.Section> {
        let capabilities = OsmoMonitorPresentation.capabilities(model.session)
        return Set(MonitorDisplayChrome.Section.allCases.filter {
            if $0 == .zoomChip { return capabilities.zoom }
            if $0 == .gimbalStick { return capabilities.gimbal }

            return true
        })
    }
    private var accountState: MonitorAccountState {
        if !model.frameio.isConfigured { return .notConfigured }
        if model.frameio.connecting || model.settingsAccount.busy { return .connecting }
        return model.frameio.isConnected ? .signedIn : .signedOut
    }
    private var cache: MonitorSettingsCacheSource { model.settingsCacheSource }
    private var support: MonitorSettingsSupportSource {
        .init(consent: Binding(get: { AppDiagnostics.reporting.isOptedIn }, set: AppDiagnostics.reporting.setConsent),
            available: AppDiagnostics.reporting.isAvailable, automaticHelp: MonitorSettingsCopy.automaticReports,
            unavailableHelp: MonitorSettingsCopy.automaticReportsUnavailable,
            sourceHelp: MonitorSettingsCopy.sourceHelp(app: "HRF Director"), termsHelp: MonitorSettingsCopy.termsHelp(app: "HRF Director"),
            model: model.settingsSupport, actions: model.settingsSupportActions, links: [featureRequestLink].compactMap { $0 }, privacy: nil,
            source: browserDestination("settings.source", "Código fuente", OpenPocketCineLinks.source),
            terms: browserDestination("settings.terms", "Condiciones de uso", OpenPocketCineLinks.terms),
            reportTitle: "Avisar de un problema", reportActionTitle: "Abrir", diagnosticsHelp: DiagnosticsSendCopy.shareHelp(),
            report: { model.isProblemReportPresented = true },
            shareReport: { AnyView(MonitorActivityShareSheet(items: [$0])) },
            deleteStoredReports: { AppDiagnostics.incidents.deleteStoredIncidents {} },
            deleteReportsHelp: MonitorSettingsCopy.deleteSavedFeedReports,
            supportEmail: "support@openpocketcine.app", legal: .settings)
    }
    private var featureRequestLink: MonitorSettingsSupportLink? {
        browserDestination("settings.featureRequest", "Pedir algo nuevo", OpenPocketCineLinks.featureRequest).map {
            .init(destination: $0, help: "Propón ideas a los creadores del programa original. Hace falta cuenta de GitHub.",
                actionTitle: "Abrir", accessibilityLabel: "Pedir algo nuevo")
        }
    }
    private func browserDestination(_ id: String, _ title: String, _ url: URL?) -> MonitorSettingsBrowserDestination? {
        url.map {
            .init(id: id, title: title, url: $0,
                confirmationMessage: MonitorSettingsCopy.browserConfirmation(title: title, app: "HRF Director"))
        }
    }
    static var appVersionText: String { MonitorSettingsAppInformation.version() }
}


extension AppModel {
    var settingsCacheSource: MonitorSettingsCacheSource {
        let model = self
        let session = model.session
        let revision = session.mediaCacheRevision
        let source = model.shell.monitor?.id
        // Delivery exports count and clear with the media cache (A2-58). The scope is every
        // camera's cache on this phone (A2-33), so the identity is the shared cache root.
        return model.delivery.cacheSource(.init(
            identity: .init(namespace: session.cameraMedia.mediaCacheRootPath, source: source), revision: revision,
            isCurrent: { model.session === session && model.shell.monitor?.id == source },
            count: { await session.cameraMedia.cacheByteCountAllCameras() },
            clear: { try await session.clearAllCamerasMediaCache() }))
    }
}
