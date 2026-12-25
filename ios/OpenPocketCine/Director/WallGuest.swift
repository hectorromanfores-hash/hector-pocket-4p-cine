#if !targetEnvironment(macCatalyst)
    import Foundation
    import UIKit
    import WebKit

    /// A phone without the app: it opens a link and its browser sends its camera here. The page
    /// `invitado-receptor.html` holds the connection and the picture; this gives it a place on the wall.
    @MainActor final class WallGuest: NSObject, WKScriptMessageHandler {
        static let page = "https://hectorromanfores-hash.github.io/hector-pocket-4p-cine/invitado/"

        let room: String
        let source: WallSource
        /// Joined at least once: before that it only waits for someone to open the link.
        private(set) var accepted = false
        var changed: (() -> Void)?
        var asks: ((WallGuest) -> Void)?

        var link: URL { URL(string: Self.page + "#" + room)! }

        init?(number: Int) {
            guard let file = Bundle.main.url(forResource: "invitado-receptor", withExtension: "html"),
                let html = try? String(contentsOf: file, encoding: .utf8)
            else { return nil }
            var random = SystemRandomNumberGenerator()
            let letters = Array("abcdefghijkmnpqrstuvwxyz23456789")
            room = String((0..<24).map { _ in letters.randomElement(using: &random)! })
            source = WallSource(id: "invitado-\(room)", name: number == 1 ? "Invitado" : "Invitado \(number)", isPhone: true)
            super.init()
            let setup = WKWebViewConfiguration()
            setup.allowsInlineMediaPlayback = true
            setup.mediaTypesRequiringUserActionForPlayback = []
            setup.websiteDataStore = .nonPersistent()
            setup.userContentController.add(self, name: "hrf")
            setup.userContentController.addUserScript(
                WKUserScript(source: "window.HRF_ROOM='\(room)'", injectionTime: .atDocumentStart, forMainFrameOnly: true))
            let web = WKWebView(frame: .zero, configuration: setup)
            web.isOpaque = false
            web.backgroundColor = .black
            web.scrollView.isScrollEnabled = false
            web.isUserInteractionEnabled = false
            source.web = web
            Self.park(web)
            source.command = { [weak web] order in
                guard let data = try? JSONSerialization.data(withJSONObject: order) else { return }
                web?.evaluateJavaScript("hrf(\(String(decoding: data, as: UTF8.self)))", completionHandler: nil)
            }
            web.loadHTMLString(html, baseURL: URL(string: Self.page))
        }

        /// A page outside every window is stopped by the system: while it is not on the wall it stays here, unseen.
        static func park(_ web: WKWebView) {
            let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            guard let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow) else { return }
            web.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
            web.alpha = 0.02
            window.addSubview(web)
        }

        func answer(_ allow: Bool) {
            accepted = allow
            source.command?(["allow": allow])
            changed?()
        }

        func close() {
            source.command?(["allow": false])
            let web = source.web
            web?.configuration.userContentController.removeScriptMessageHandler(forName: "hrf")
            // The page needs a moment to say goodbye.
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                web?.loadHTMLString("", baseURL: nil)
                web?.removeFromSuperview()
            }
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard let text = message.body as? String,
                let json = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any]
            else { return }
            if json["asking"] as? Bool == true { if accepted { answer(true) } else { asks?(self) } }
            if let status = json["status"] as? [String: Any], !status.isEmpty { source.status = status }
            if let live = json["live"] as? Bool, source.live != live { source.live = live }
            if let size = json["size"] as? [NSNumber], size.count == 2, size[0].intValue > 0, size[1].intValue > 0 {
                source.size = CGSize(width: size[0].doubleValue, height: size[1].doubleValue)
            }
        }
    }
#endif
