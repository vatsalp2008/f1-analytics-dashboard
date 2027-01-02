// Lifts the subject of a photo onto a transparent background with Apple's Vision framework (macOS 14+).
//
//   swift scripts/cutout.swift car    in.jpg out.png [in2.jpg out2.png ...]
//   swift scripts/cutout.swift person in.jpg out.png [...]
//
// `car` keeps everything Vision calls foreground. `person` keeps only whoever has the largest face.
// Prints one line per photo: "ok", the output path, and for people the face box (x y width height,
// as shares of the photo, from the top left). Used by fetch_team_photos.py and fetch_driver_photos.py.
import CoreImage
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

let args = Array(CommandLine.arguments.dropFirst())
let wantsPerson = args.first == "person"
let context = CIContext()

func save(_ buffer: CVPixelBuffer, to path: String) -> Bool {
    let image = CIImage(cvPixelBuffer: buffer)
    guard let cg = context.createCGImage(image, from: image.extent),
          let file = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)
    else { return false }
    CGImageDestinationAddImage(file, cg, nil)
    return CGImageDestinationFinalize(file)
}

/// The mask instance most of the face belongs to.
func instance(under face: CGRect, in observation: VNInstanceMaskObservation) -> IndexSet? {
    let mask = observation.instanceMask
    CVPixelBufferLockBaseAddress(mask, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }
    let width = CVPixelBufferGetWidth(mask), height = CVPixelBufferGetHeight(mask), row = CVPixelBufferGetBytesPerRow(mask)
    let pixels = CVPixelBufferGetBaseAddress(mask)!.assumingMemoryBound(to: UInt8.self)
    var votes: [UInt8: Int] = [:]
    for fx in stride(from: 0.25, through: 0.75, by: 0.1) {
        for fy in stride(from: 0.2, through: 0.8, by: 0.1) {
            let x = min(width - 1, Int((face.minX + face.width * fx) * Double(width)))
            let y = min(height - 1, Int((1 - (face.minY + face.height * fy)) * Double(height)))
            votes[pixels[y * row + x], default: 0] += 1
        }
    }
    guard let best = votes.filter({ $0.key != 0 }).max(by: { $0.value < $1.value }), best.value > 8 else { return nil }
    return IndexSet(integer: Int(best.key))
}

for i in stride(from: 1, to: args.count - 1, by: 2) {
    let (source, target) = (args[i], args[i + 1])
    guard let raw = CIImage(contentsOf: URL(fileURLWithPath: source), options: [.applyOrientationProperty: true]) else {
        print("cannot read", source); continue
    }
    let image = raw.transformed(by: CGAffineTransform(translationX: -raw.extent.minX, y: -raw.extent.minY))
    let handler = VNImageRequestHandler(ciImage: image)
    let foreground = VNGenerateForegroundInstanceMaskRequest()
    do {
        if !wantsPerson {
            try handler.perform([foreground])
            guard let found = foreground.results?.first else { print("no subject", source); continue }
            let buffer = try found.generateMaskedImage(ofInstances: found.allInstances, from: handler, croppedToInstancesExtent: false)
            print(save(buffer, to: target) ? "ok" : "cannot write", target)
            continue
        }
        let faces = VNDetectFaceRectanglesRequest(), people = VNGeneratePersonInstanceMaskRequest()
        try handler.perform([faces, foreground, people])
        guard let face = (faces.results ?? []).max(by: { $0.boundingBox.width < $1.boundingBox.width })?.boundingBox else {
            print("no face", source); continue
        }
        var buffer: CVPixelBuffer?
        for found in [foreground.results?.first, people.results?.first].compactMap({ $0 }) where buffer == nil {
            if let who = instance(under: face, in: found) {
                buffer = try found.generateMaskedImage(ofInstances: who, from: handler, croppedToInstancesExtent: false)
            }
        }
        guard let cut = buffer, save(cut, to: target) else { print("no cut-out", source); continue }
        print("ok", target, String(format: "%.4f %.4f %.4f %.4f", face.minX, 1 - face.maxY, face.width, face.height))
    } catch {
        print("failed", source, error)
    }
}
