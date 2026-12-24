#if !targetEnvironment(macCatalyst)
    import Foundation

    /// Every setting of the phone's camera as plain lists, so any director's screen can show and change
    /// them without knowing this phone: `key`, `label`, the `items` it offers and the current `value`.
    enum PhoneRemoteOptions {
        static func list(_ camera: PhoneCameraEngine) -> [[String: Any]] {
            let settings = camera.settings
            func row(_ key: String, _ label: String, _ items: [(String, String)], _ value: String, idle: Bool = false) -> [String: Any] {
                [
                    "key": key, "label": label, "items": items.map { [$0.0, $0.1] }, "value": value,
                    "off": idle && camera.recording,
                ]
            }
            func same(_ values: [String]) -> [(String, String)] { values.map { ($0, $0) } }
            var rows = [row("mode", "Modo", same(PhoneMode.allCases.map(\.rawValue)), settings.mode.rawValue, idle: true)]
            if settings.mode == .video {
                rows.append(row("res", "Resolución", same(camera.resolutions.map(\.rawValue)), settings.resolution.rawValue, idle: true))
                rows.append(row("fps", "Imágenes por segundo", same(camera.rates.map(String.init)), String(settings.fps), idle: true))
                rows.append(row("color", "Color", same(camera.colors.map(\.rawValue)), settings.color.rawValue, idle: true))
                rows.append(row("stab", "Estabilización", same(PhoneStabilization.allCases.map(\.rawValue)), settings.stabilization.rawValue, idle: true))
                if camera.proResAvailable {
                    rows.append(row("prores", "ProRes", [("0", "No"), ("1", "Sí")], settings.proRes ? "1" : "0", idle: true))
                }
            }
            if !camera.isoStops.isEmpty {
                rows.append(row("iso", "ISO", [("", "Automático")] + same(camera.isoStops.map(String.init)), camera.iso.map(String.init) ?? ""))
                rows.append(row("shutter", "Obturación", [("", "Automática")] + camera.shutterStops.map { (String($0), "1/\($0)") }, camera.shutter.map(String.init) ?? ""))
            }
            rows.append(row("wb", "Blancos", [("", "Automático")] + PhoneCameraEngine.kelvins.map { (String($0), "\($0) K") }, camera.kelvin.map(String.init) ?? ""))
            rows.append(row("front", "Cámara", [("0", "Trasera"), ("1", "Delantera")], camera.front ? "1" : "0", idle: true))
            if camera.torchAvailable, settings.mode == .video {
                rows.append(row("torch", "Linterna", [("0", "No"), ("1", "Sí")], camera.torch ? "1" : "0"))
            }
            return rows
        }

        /// Only values this phone offers right now are accepted.
        static func apply(_ command: PhoneCommand, to camera: PhoneCameraEngine) -> Bool {
            guard let option = list(camera).first(where: { $0["key"] as? String == command.key }),
                option["off"] as? Bool != true, option["value"] as? String != command.text,
                let items = option["items"] as? [[String]], items.contains(where: { $0.first == command.text })
            else { return false }
            let text = command.text
            switch command.key {
            case "mode": if let mode = PhoneMode(rawValue: text) { camera.change { $0.mode = mode } }
            case "res": if let size = PhoneResolution(rawValue: text) { camera.change { $0.resolution = size } }
            case "fps": if let fps = Int(text) { camera.change { $0.fps = fps } }
            case "color": if let color = PhoneColor(rawValue: text) { camera.change { $0.color = color } }
            case "stab": if let stab = PhoneStabilization(rawValue: text) { camera.change { $0.stabilization = stab } }
            case "prores": camera.change { $0.proRes = text == "1" }
            case "iso": camera.setExposure(iso: Int(text), shutter: camera.shutter)
            case "shutter": camera.setExposure(iso: camera.iso, shutter: Int(text))
            case "wb": camera.setWhite(Int(text))
            case "front": camera.flip()
            case "torch": camera.toggleTorch()
            default: return false
            }
            return true
        }
    }
#endif
