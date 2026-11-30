import SwiftUI
import PhotosUI
import UniformTypeIdentifiers

final class LibraryPhotoSource: PhotoSource {
    var onEvent: ((PhotoSourceEvent) -> Void)?
    func start() { onEvent?(.status("Choose a library image to simulate a capture.")) }
    func stop() {}
    func accept(_ provider: NSItemProvider) {
        guard let identifier = provider.registeredTypeIdentifiers.first(where: {
            guard let type = UTType($0) else { return false }
            return type.conforms(to: .jpeg) || type.conforms(to: .heic) || type.conforms(to: .png)
        }) else { onEvent?(.failure("Choose a JPEG, HEIC, or PNG image.")); return }
        onEvent?(.status("Loading selected image…"))
        provider.loadFileRepresentation(forTypeIdentifier: identifier) { [weak self] url, error in
            do {
                guard let url else { throw error ?? ImportFailure.message("Photo library did not provide a file.") }
                let folder = try Storage.temporaryDirectory()
                let copy = folder.appendingPathComponent(url.lastPathComponent)
                do { try FileManager.default.copyItem(at: url, to: copy) }
                catch { try? FileManager.default.removeItem(at: folder); throw error }
                DispatchQueue.main.async {
                    self?.onEvent?(.photo(IncomingPhoto(url: copy, source: "Photo library")))
                    self?.onEvent?(.status("Library image received"))
                }
            } catch {
                DispatchQueue.main.async { self?.onEvent?(.failure(error.localizedDescription)) }
            }
        }
    }
}

struct LibraryPicker: UIViewControllerRepresentable {
    let source: LibraryPhotoSource
    @Environment(\.dismiss) private var dismiss
    func makeCoordinator() -> Coordinator { Coordinator(parent: self) }
    func makeUIViewController(context: Context) -> PHPickerViewController {
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = 1
        config.preferredAssetRepresentationMode = .current
        let controller = PHPickerViewController(configuration: config)
        controller.delegate = context.coordinator
        return controller
    }
    func updateUIViewController(_ controller: PHPickerViewController, context: Context) {}
    final class Coordinator: NSObject, PHPickerViewControllerDelegate {
        let parent: LibraryPicker
        init(parent: LibraryPicker) { self.parent = parent }
        func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
            parent.dismiss()
            if let item = results.first { parent.source.accept(item.itemProvider) }
        }
    }
}
