import Foundation

enum ImportFailure: LocalizedError {
    case message(String)
    var errorDescription: String? { if case let .message(text) = self { return text }; return nil }
}

struct IncomingPhoto: Sendable {
    let url: URL // Owned temporary file. Pipeline consumes and removes it.
    let source: String
}

enum PhotoSourceEvent {
    case connection(String?)
    case status(String)
    case photo(IncomingPhoto)
    case failure(String)
    case log(String)
}

protocol PhotoSource: AnyObject {
    var onEvent: ((PhotoSourceEvent) -> Void)? { get set }
    func start()
    func stop()
}

struct ImportedPhoto: Codable, Identifiable, Sendable {
    let id: String // SHA-256 of original bytes; also the analysis idempotency key.
    let originalName: String
    let source: String
    let importedAt: Date
    let metadata: [String: String]
    var analysisState: AnalysisState = .notSubmitted
    var feedback: String?
    var originalFilename: String { "\(id).original" }
    var analysisFilename: String { "\(id).jpg" }
}

enum AnalysisState: String, Codable, Sendable {
    case notSubmitted, submitting, complete, uncertain
}

struct AnalysisInput: Sendable {
    let importID: String
    let jpegURL: URL
    let metadata: [String: String]
}

// Transport boundary: BackendClient targets the minimal backend in this project.
// Replace that adapter if a separate PhotoGENic API becomes available.
protocol PhotoAnalyzing: Sendable {
    func analyze(_ input: AnalysisInput) async throws -> String
}

enum Storage {
    static func root() throws -> URL {
        let base = try FileManager.default.url(for: .applicationSupportDirectory,
            in: .userDomainMask, appropriateFor: nil, create: true)
        let root = base.appendingPathComponent("PhotoGENicImports", isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        return root
    }
    static func temporaryDirectory() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }
}
