import XCTest
import UIKit
import ImageIO
import UniformTypeIdentifiers
@testable import PhotoGENicImport

final class ImportPipelineTests: XCTestCase {
    func testGuidanceUsesExplicitDirectionAndRejectsLegacyProse() {
        let tip = ShotGuidance.decode(#"{"direction":"lower","reason":"Meet your subject at eye level."}"#)
        XCTAssertEqual(tip?.direction.title, "Lower the camera.")
        XCTAssertEqual(tip?.direction.symbol, "arrow.down")
        XCTAssertNil(ShotGuidance.decode("Do not move left."))
        XCTAssertNil(ShotGuidance.decode(#"{"direction":"spin","reason":"Try this."}"#))
    }
    private var root: URL!
    override func setUpWithError() throws { root = try Storage.temporaryDirectory() }
    override func tearDownWithError() throws { try FileManager.default.removeItem(at: root) }

    private func fixture() throws -> Data {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(size: CGSize(width: 2400, height: 1200), format: format).image { context in
            UIColor.orange.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 2400, height: 1200))
        }
        let output = NSMutableData()
        let destination = try XCTUnwrap(CGImageDestinationCreateWithData(output, UTType.jpeg.identifier as CFString, 1, nil))
        CGImageDestinationAddImage(destination, try XCTUnwrap(image.cgImage), [
            kCGImagePropertyOrientation: 6,
            kCGImagePropertyExifDictionary: [kCGImagePropertyExifFNumber: 2.8,
                                           kCGImagePropertyExifISOSpeedRatings: [400]],
            kCGImagePropertyGPSDictionary: [kCGImagePropertyGPSLatitude: 37.0]
        ] as CFDictionary)
        XCTAssertTrue(CGImageDestinationFinalize(destination))
        return output as Data
    }

    private func incoming(_ data: Data) throws -> IncomingPhoto {
        let folder = try Storage.temporaryDirectory()
        let url = folder.appendingPathComponent("fixture.jpg")
        try data.write(to: url)
        return IncomingPhoto(url: url, source: "Unit test")
    }

    func testPreservesOriginalAndNormalizesOrientationWithoutGPS() async throws {
        let bytes = try fixture()
        let store = try ImportStore(root: root)
        let (photo, fresh) = try await store.receive(incoming(bytes))
        XCTAssertTrue(fresh)
        XCTAssertEqual(try Data(contentsOf: root.appendingPathComponent(photo.originalFilename)), bytes)
        XCTAssertEqual(photo.metadata["ISO"], "400")
        XCTAssertEqual(photo.metadata["Aperture (f/)"], "2.8")
        let source = try XCTUnwrap(CGImageSourceCreateWithURL(root.appendingPathComponent(photo.analysisFilename) as CFURL, nil))
        let properties = try XCTUnwrap(CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any])
        XCTAssertEqual(properties[kCGImagePropertyPixelWidth as String] as? Int, 800)
        XCTAssertEqual(properties[kCGImagePropertyPixelHeight as String] as? Int, 1600)
        XCTAssertNil(properties[kCGImagePropertyGPSDictionary as String])
    }

    func testDuplicateAcrossSourcesAndRestartCannotReanalyze() async throws {
        let bytes = try fixture()
        let store = try ImportStore(root: root)
        let (photo, _) = try await store.receive(incoming(bytes))
        let first = try await store.beginAnalysis(photo.id)
        XCTAssertNotNil(first)
        let duplicate = try await store.beginAnalysis(photo.id)
        XCTAssertNil(duplicate)
        let reopened = try ImportStore(root: root)
        let (restored, fresh) = try await reopened.receive(incoming(bytes))
        XCTAssertFalse(fresh)
        XCTAssertEqual(restored.analysisState, .uncertain)
        let retry = try await reopened.beginAnalysis(photo.id)
        XCTAssertNil(retry)
    }

    func testCompleteFeedbackPersists() async throws {
        let store = try ImportStore(root: root)
        let (photo, _) = try await store.receive(incoming(fixture()))
        _ = try await store.beginAnalysis(photo.id)
        _ = try await store.finish(photo.id, feedback: "Test response")
        let reopened = try ImportStore(root: root)
        let restored = await reopened.latest()
        XCTAssertEqual(restored?.feedback, "Test response")
        XCTAssertEqual(restored?.analysisState, .complete)
    }

    func testCorruptHistoryFailsClosed() throws {
        try Data("not json".utf8).write(to: root.appendingPathComponent("imports.json"))
        XCTAssertThrowsError(try ImportStore(root: root))
    }

    func testRejectsInvalidImages() async throws {
        let store = try ImportStore(root: root)
        do {
            _ = try await store.receive(incoming(Data("not an image".utf8)))
            XCTFail("Expected invalid image rejection")
        } catch { XCTAssertTrue(error is ImportFailure) }
    }
}
