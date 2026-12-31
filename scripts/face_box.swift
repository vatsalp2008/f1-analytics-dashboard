// Prints the largest face in each image as normalised x, y, width, height
// (origin bottom-left), or "none". Uses Apple's Vision framework (macOS only).
// Usage: swift scripts/face_box.swift image1.jpg image2.jpg ...
import Foundation
import ImageIO
import Vision

for path in CommandLine.arguments.dropFirst() {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        print("\(path)\tnone")
        continue
    }
    let request = VNDetectFaceRectanglesRequest()
    try? VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    let faces = (request.results ?? []).sorted {
        $0.boundingBox.width * $0.boundingBox.height > $1.boundingBox.width * $1.boundingBox.height
    }
    if let box = faces.first?.boundingBox {
        print("\(path)\t\(box.minX)\t\(box.minY)\t\(box.width)\t\(box.height)")
    } else {
        print("\(path)\tnone")
    }
}
