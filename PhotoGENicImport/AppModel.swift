import SwiftUI
import OSLog

@MainActor
final class AppModel: ObservableObject {
    @Published var connection = "USB not started"
    @Published var connectedCamera: String?
    @Published var isReceivingPhoto = false
    @Published var latest: ImportedPhoto?
    @Published var preview: UIImage?
    @Published var message = "Import a photo to begin. AI feedback is optional."
    @Published var error: String?
    @Published var logs: [String] = []
    @Published var usbEnabled = false
    @Published var aiEnabled = false
    @Published var backendURL = "http://localhost:8787"
    @Published var appToken = ""
    let usb = USBCameraSource()
    let library = LibraryPhotoSource()
    private var store: ImportStore?
    private var root: URL?
    private var imports: [IncomingPhoto] = []
    private var importing = false
    private var analyses: [(String, any PhotoAnalyzing)] = []
    private var analyzing = false
    private let logger = Logger(subsystem: "edu.berkeley.photogenic.import", category: "Import")

    init() {
        do {
            let root = try Storage.root()
            self.root = root
            store = try ImportStore(root: root)
        } catch { self.error = "Import storage unavailable: \(error.localizedDescription)" }
        usb.onEvent = { [weak self] event in Task { @MainActor in self?.handle(event, isUSB: true) } }
        library.onEvent = { [weak self] event in Task { @MainActor in self?.handle(event, isUSB: false) } }
        Task {
            if let saved = await store?.latest(), latest == nil {
                show(saved)
                message = saved.feedback == nil ? "Restored latest import. Analysis: \(saved.analysisState.rawValue)." : "Feedback restored."
            }
        }
    }

    func toggleUSB() {
        error = nil
        usbEnabled.toggle()
        if usbEnabled { usb.start() } else { usb.stop() }
    }
    func suspendUSB() {
        if usbEnabled { usb.stop(); connection = "Paused while app is in the background" }
    }
    func resumeUSB() { if usbEnabled { usb.start() } }

    private func handle(_ event: PhotoSourceEvent, isUSB: Bool) {
        switch event {
        case .connection(let name): connectedCamera = name
        case .status(let text):
            if isUSB { connection = text }
            log(text)
        case .failure(let text): error = text; log(text)
        case .log(let text): log(text)
        case .photo(let photo):
            imports.append(photo)
            pumpImports()
        }
    }

    private func pumpImports() {
        guard !importing, !imports.isEmpty else { return }
        guard let store else { error = "Storage is unavailable; imports are disabled."; return }
        importing = true
        isReceivingPhoto = true
        let incoming = imports.removeFirst()
        Task {
            defer { importing = false; isReceivingPhoto = false; pumpImports() }
            do {
                let (photo, isNew) = try await store.receive(incoming)
                guard isNew else {
                    log("Duplicate image skipped; no additional analysis requested.")
                    message = "Already imported. No duplicate analysis was sent."
                    return
                }
                show(photo)
                message = "Original saved. EXIF available where present."
                log("Imported \(photo.id.prefix(12)) from \(photo.source).")
                if aiEnabled { enqueueAnalysis(photo.id) }
            } catch { self.error = error.localizedDescription; log("Import failed: \(error.localizedDescription)") }
        }
    }

    func analyzeLatest() {
        guard let latest else { return }
        enqueueAnalysis(latest.id)
    }

    private func enqueueAnalysis(_ id: String) {
        do {
            let client = try BackendClient(baseURL: backendURL, accessToken: appToken)
            error = nil
            guard !analyses.contains(where: { $0.0 == id }) else { return }
            analyses.append((id, client))
            pumpAnalyses()
        } catch { self.error = error.localizedDescription }
    }

    private func pumpAnalyses() {
        guard !analyzing, !analyses.isEmpty, let store else { return }
        analyzing = true
        let (id, client) = analyses.removeFirst()
        Task {
            defer { analyzing = false; pumpAnalyses() }
            do {
                guard let input = try await store.beginAnalysis(id) else {
                    log("Analysis skipped: already submitted or uncertain.")
                    return
                }
                if latest?.id == id { latest?.analysisState = .submitting; message = "Analyzing photograph…" }
                do {
                    let feedback = try await client.analyze(input)
                    let record = try await store.finish(id, feedback: feedback)
                    if latest?.id == id { latest = record; message = "Feedback ready. Try one change in your next photograph." }
                    log("Analysis complete for \(id.prefix(12)).")
                } catch {
                    let record = try await store.finish(id, feedback: nil)
                    if latest?.id == id { latest = record; message = "Analysis outcome uncertain. It will not be retried automatically." }
                    self.error = error.localizedDescription
                    log("Analysis not confirmed for \(id.prefix(12)).")
                }
            } catch { self.error = "Could not save analysis state: \(error.localizedDescription)" }
        }
    }

    private func show(_ photo: ImportedPhoto) {
        latest = photo
        if let root { preview = UIImage(contentsOfFile: root.appendingPathComponent(photo.analysisFilename).path) }
        error = nil
    }

    private func log(_ text: String) {
        logger.info("\(text, privacy: .public)")
        logs.append("\(Date().formatted(date: .omitted, time: .standard))  \(text)")
        if logs.count > 120 { logs.removeFirst(logs.count - 120) }
    }
}
