#if !targetEnvironment(macCatalyst)
    import AVFoundation
    import CoreImage.CIFilterBuiltins
    import SwiftUI
    import UIKit

    /// The Wi-Fi codes every phone's camera understands: `WIFI:T:WPA;S:name;P:password;;`.
    enum WifiCode {
        static func text(name: String, password: String) -> String {
            func safe(_ value: String) -> String {
                value.reduce(into: "") { out, letter in
                    if "\\;,:\"".contains(letter) { out.append("\\") }
                    out.append(letter)
                }
            }
            return "WIFI:T:\(password.isEmpty ? "nopass" : "WPA");S:\(safe(name));P:\(safe(password));;"
        }

        static func read(_ text: String) -> (name: String, password: String)? {
            guard text.uppercased().hasPrefix("WIFI:") else { return nil }
            var fields: [String: String] = [:]
            var key = "", value = "", inValue = false, escaped = false
            for letter in text.dropFirst(5) {
                if escaped {
                    value.append(letter)
                    escaped = false
                } else if inValue, letter == "\\" {
                    escaped = true
                } else if !inValue, letter == ":" {
                    inValue = true
                } else if letter == ";" {
                    fields[key.uppercased()] = value
                    key = ""
                    value = ""
                    inValue = false
                } else if inValue {
                    value.append(letter)
                } else {
                    key.append(letter)
                }
            }
            guard let name = fields["S"], !name.isEmpty else { return nil }
            return (name, fields["P"] ?? "")
        }

        static func image(_ text: String) -> UIImage? {
            let filter = CIFilter.qrCodeGenerator()
            filter.message = Data(text.utf8)
            filter.correctionLevel = "M"
            guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 12, y: 12)),
                let picture = CIContext().createCGImage(output, from: output.extent)
            else { return nil }
            return UIImage(cgImage: picture)
        }
    }

    /// Reads one Wi-Fi code with this device's camera.
    struct WifiCodeReader: UIViewRepresentable {
        var found: (String, String) -> Void = { _, _ in }
        /// Any other code: true when it is the one expected.
        var other: ((String) -> Bool)?

        final class Host: UIView, AVCaptureMetadataOutputObjectsDelegate {
            let session = AVCaptureSession()
            private let queue = DispatchQueue(label: "hrf.wifi-code")
            private lazy var preview = AVCaptureVideoPreviewLayer(session: session)
            var found: ((String, String) -> Void)?
            var other: ((String) -> Bool)?

            func start() {
                preview.videoGravity = .resizeAspectFill
                layer.addSublayer(preview)
                AVCaptureDevice.requestAccess(for: .video) { granted in
                    guard granted else { return }
                    self.queue.async {
                        guard let device = AVCaptureDevice.default(for: .video),
                            let input = try? AVCaptureDeviceInput(device: device), self.session.canAddInput(input)
                        else { return }
                        self.session.addInput(input)
                        let output = AVCaptureMetadataOutput()
                        guard self.session.canAddOutput(output) else { return }
                        self.session.addOutput(output)
                        output.setMetadataObjectsDelegate(self, queue: .main)
                        output.metadataObjectTypes = [.qr]
                        self.session.startRunning()
                    }
                }
            }

            func stop() { queue.async { self.session.stopRunning() } }

            override func layoutSubviews() {
                super.layoutSubviews()
                preview.frame = bounds
            }

            func metadataOutput(
                _ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection
            ) {
                for case let code as AVMetadataMachineReadableCodeObject in objects {
                    if let text = code.stringValue, let other {
                        guard other(text) else { continue }
                        self.other = { _ in false }
                        stop()
                        return
                    }
                    guard let text = code.stringValue, let wifi = WifiCode.read(text) else { continue }
                    found?(wifi.name, wifi.password)
                    found = nil
                    stop()
                    return
                }
            }
        }

        func makeUIView(context: Context) -> Host {
            let view = Host()
            view.found = found
            view.other = other
            view.start()
            return view
        }

        func updateUIView(_ view: Host, context: Context) {}
        static func dismantleUIView(_ view: Host, coordinator: ()) { view.stop() }
    }
#endif
