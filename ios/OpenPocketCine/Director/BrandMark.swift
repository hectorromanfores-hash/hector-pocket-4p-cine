#if !targetEnvironment(macCatalyst)
    import ImageIO
    import SwiftUI
    import UIKit

    /// HRF Tech Studio's animated seal, on its own light plate. Still when Reduce Motion is on.
    struct BrandMark: View {
        var width: CGFloat = 260

        var body: some View {
            Seal(moves: !UIAccessibility.isReduceMotionEnabled)
                .frame(width: width, height: width * Seal.ratio)
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .accessibilityElement()
                .accessibilityLabel("HRF Tech Studio. Drones, 3D y apps")
        }

        private struct Seal: UIViewRepresentable {
            static let ratio: CGFloat = 135 / 498
            var moves: Bool

            static let image: UIImage? = {
                guard let url = Bundle.main.url(forResource: "HRFTechStudio", withExtension: "gif"),
                    let source = CGImageSourceCreateWithURL(url as CFURL, nil)
                else { return nil }
                var seconds = 0.0
                let frames = (0..<CGImageSourceGetCount(source)).compactMap { index -> UIImage? in
                    let all = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any]
                    let gif = all?[kCGImagePropertyGIFDictionary] as? [CFString: Any]
                    seconds += (gif?[kCGImagePropertyGIFUnclampedDelayTime] as? NSNumber)?.doubleValue ?? 0.08
                    return CGImageSourceCreateImageAtIndex(source, index, nil).map { UIImage(cgImage: $0) }
                }
                return UIImage.animatedImage(with: frames, duration: max(seconds, 1))
            }()

            func makeUIView(context: Context) -> UIImageView {
                let view = UIImageView(image: moves ? Self.image : Self.image?.images?.first)
                view.contentMode = .scaleAspectFit
                view.backgroundColor = .white
                view.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
                view.setContentCompressionResistancePriority(.defaultLow, for: .vertical)
                return view
            }

            func updateUIView(_ view: UIImageView, context: Context) {}
        }
    }
#endif
