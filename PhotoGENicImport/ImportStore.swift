import Foundation

// Serializes disk writes and image processing off the UI actor.
actor ImportStore {
    private let root: URL
    private var records: [String: ImportedPhoto] = [:]
    private let indexURL: URL

    init(root: URL) throws {
        self.root = root
        indexURL = root.appendingPathComponent("imports.json")
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        if FileManager.default.fileExists(atPath: indexURL.path) {
            // Fail closed on corrupt history; resetting it silently could repeat paid analyses.
            records = try JSONDecoder().decode([String: ImportedPhoto].self, from: Data(contentsOf: indexURL))
        }
        for key in Array(records.keys) where records[key]?.analysisState == .submitting {
            records[key]?.analysisState = .uncertain
        }
        try JSONEncoder().encode(records).write(to: indexURL, options: .atomic)
    }

    func latest() -> ImportedPhoto? { records.values.max { $0.importedAt < $1.importedAt } }

    func receive(_ incoming: IncomingPhoto) throws -> (ImportedPhoto, Bool) {
        defer { try? FileManager.default.removeItem(at: incoming.url.deletingLastPathComponent()) }
        let candidate = try ImageProcessor.prepare(incoming, root: root)
        if let existing = records[candidate.id] { return (existing, false) }
        try commit(candidate)
        return (candidate, true)
    }

    func beginAnalysis(_ id: String) throws -> AnalysisInput? {
        guard var record = records[id], record.analysisState == .notSubmitted else { return nil }
        record.analysisState = .submitting
        try commit(record) // Durable before any network request.
        return AnalysisInput(importID: id, jpegURL: root.appendingPathComponent(record.analysisFilename), metadata: record.metadata)
    }

    func finish(_ id: String, feedback: String?) throws -> ImportedPhoto? {
        guard var record = records[id] else { return nil }
        record.analysisState = feedback == nil ? .uncertain : .complete
        record.feedback = feedback
        try commit(record)
        return record
    }

    private func commit(_ record: ImportedPhoto) throws {
        var updated = records
        updated[record.id] = record
        try JSONEncoder().encode(updated).write(to: indexURL, options: .atomic)
        records = updated
    }
}
