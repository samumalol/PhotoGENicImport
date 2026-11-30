import Foundation
import CryptoKit
import ImageIO
import UniformTypeIdentifiers

enum ImageProcessor {
    static func prepare(_ incoming: IncomingPhoto, root: URL) throws -> ImportedPhoto {
        let attrs = try FileManager.default.attributesOfItem(atPath: incoming.url.path)
        guard let size = attrs[.size] as? NSNumber, size.intValue > 0,
              size.intValue <= 100 * 1024 * 1024 else {
            throw ImportFailure.message("Image is empty or exceeds the 100 MB import limit.")
        }
        let bytes = try Data(contentsOf: incoming.url, options: .mappedIfSafe)
        let hash = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
        guard let source = CGImageSourceCreateWithURL(incoming.url as CFURL, nil),
              let type = CGImageSourceGetType(source) as String?,
              [UTType.jpeg.identifier, UTType.heic.identifier, UTType.png.identifier].contains(type),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any] else {
            throw ImportFailure.message("Select a JPEG, HEIC, or PNG image. For the Nikon, enable JPEG or RAW+JPEG.")
        }
        let metadata = extract(properties)
        let photo = ImportedPhoto(id: hash, originalName: incoming.url.lastPathComponent,
            source: incoming.source, importedAt: Date(), metadata: metadata)
        let originalURL = root.appendingPathComponent(photo.originalFilename)
        if !FileManager.default.fileExists(atPath: originalURL.path) {
            try bytes.write(to: originalURL, options: .atomic)
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 1600,
            kCGImageSourceShouldCacheImmediately: true
        ]
        guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            throw ImportFailure.message("Could not decode the image. The original was retained.")
        }
        let output = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(output, UTType.jpeg.identifier as CFString, 1, nil) else {
            throw ImportFailure.message("Could not create analysis JPEG.")
        }
        // Rendered pixels are upright. Do not copy GPS or the original orientation into this derivative.
        CGImageDestinationAddImage(destination, thumbnail,
            [kCGImageDestinationLossyCompressionQuality: 0.82] as CFDictionary)
        guard CGImageDestinationFinalize(destination) else {
            throw ImportFailure.message("Could not finish the analysis JPEG.")
        }
        try (output as Data).write(to: root.appendingPathComponent(photo.analysisFilename), options: .atomic)
        return photo
    }

    private static func extract(_ properties: [String: Any]) -> [String: String] {
        let exif = properties[kCGImagePropertyExifDictionary as String] as? [String: Any] ?? [:]
        let tiff = properties[kCGImagePropertyTIFFDictionary as String] as? [String: Any] ?? [:]
        var result: [String: String] = [:]
        func copy(_ key: String, _ value: Any?) {
            guard let value else { return }
            if let values = value as? [NSNumber] { result[key] = values.map { $0.stringValue }.joined(separator: ", ") }
            else { result[key] = String(describing: value) }
        }
        copy("Exposure time (s)", exif[kCGImagePropertyExifExposureTime as String])
        copy("Aperture (f/)", exif[kCGImagePropertyExifFNumber as String])
        copy("ISO", exif[kCGImagePropertyExifISOSpeedRatings as String])
        copy("Focal length (mm)", exif[kCGImagePropertyExifFocalLength as String])
        copy("Exposure compensation (EV)", exif[kCGImagePropertyExifExposureBiasValue as String])
        copy("Captured", exif[kCGImagePropertyExifDateTimeOriginal as String])
        copy("Lens", exif[kCGImagePropertyExifLensModel as String])
        copy("Camera", tiff[kCGImagePropertyTIFFModel as String])
        copy("Width", properties[kCGImagePropertyPixelWidth as String])
        copy("Height", properties[kCGImagePropertyPixelHeight as String])
        copy("Original orientation", properties[kCGImagePropertyOrientation as String])
        return result
    }
}
