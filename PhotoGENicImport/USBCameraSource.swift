import Foundation
import ImageCaptureCore
import CoreGraphics

// All mutable state is confined to the main queue. SDK callbacks are explicitly marshalled.
final class USBCameraSource: NSObject, PhotoSource, ICDeviceBrowserDelegate, ICCameraDeviceDelegate {
    var onEvent: ((PhotoSourceEvent) -> Void)?
    private let browser = ICDeviceBrowser()
    private var camera: ICCameraDevice?
    private var generation = UUID()
    private var active = false
    private var ready = false
    private var seen = Set<ObjectIdentifier>()
    private var queue: [ICCameraFile] = []
    private var downloading = false
    private var watchdog: DispatchWorkItem?
    private var transferWatchdog: DispatchWorkItem?
    private var progress: Progress?

    override init() { super.init(); browser.delegate = self }

    func start() {
        dispatchPrecondition(condition: .onQueue(.main))
        guard !active else { return }
        active = true
        let token = generation
        emit(.status("Requesting camera access…"))
        browser.requestContentsAuthorization { [weak self] status in
            DispatchQueue.main.async {
                guard let self, self.active, self.generation == token else { return }
                guard status == .authorized else {
                    self.active = false
                    self.emit(.failure("Camera access was not granted. Check Settings → PhotoGENic Import, then try again."))
                    return
                }
                self.emit(.status("Looking for a USB camera…"))
                self.browser.start()
                self.watchdog = DispatchWorkItem { [weak self] in
                    guard let self, !self.ready else { return }
                    self.emit(.failure("Camera not ready after 30 seconds. Check MTP/PTP mode, adapter power, unlock the phone, and reconnect. USB support is not yet verified."))
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 30, execute: self.watchdog!)
            }
        }
    }

    func stop() {
        dispatchPrecondition(condition: .onQueue(.main))
        active = false
        browser.stop()
        reset()
        emit(.status("USB import stopped"))
    }

    private func reset() {
        emit(.connection(nil))
        generation = UUID()
        watchdog?.cancel(); transferWatchdog?.cancel(); progress?.cancel()
        progress = nil
        let old = camera
        camera = nil
        old?.delegate = nil
        old?.requestCloseSession()
        ready = false; downloading = false; queue.removeAll(); seen.removeAll()
    }

    private func emit(_ event: PhotoSourceEvent) { onEvent?(event) }

    func deviceBrowser(_ browser: ICDeviceBrowser, didAdd device: ICDevice, moreComing: Bool) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.active, self.camera == nil, let camera = device as? ICCameraDevice else { return }
            self.camera = camera
            camera.delegate = self
            self.emit(.status("Opening \(camera.name ?? "camera")…"))
            self.emit(.log("Camera discovered; capabilities: \(camera.capabilities)"))
            camera.requestOpenSession()
        }
    }

    func deviceBrowser(_ browser: ICDeviceBrowser, didRemove device: ICDevice, moreGoing: Bool) { didRemove(device) }
    func didRemove(_ device: ICDevice) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.camera === device else { return }
            self.reset()
            self.emit(.status("Camera disconnected. Waiting for reconnection…"))
        }
    }

    func device(_ device: ICDevice, didOpenSessionWithError error: Error?) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.camera === device else { return }
            if let error { self.emit(.failure("Session could not open: \(error.localizedDescription). Stop and reconnect.")) }
            else { self.emit(.status("Reading camera catalog…")) }
        }
    }
    func device(_ device: ICDevice, didCloseSessionWithError error: Error?) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.camera === device else { return }
            self.reset()
            self.emit(.failure("Camera session closed. Stop and start USB import to reconnect."))
        }
    }
    func device(_ device: ICDevice, didEncounterError error: Error?) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.camera === device else { return }
            self.emit(.failure(error?.localizedDescription ?? "Camera reported an error."))
        }
    }

    func deviceDidBecomeReady(withCompleteContentCatalog device: ICCameraDevice) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.camera === device, !self.ready else { return }
            self.ready = true
            self.emit(.connection(device.name ?? "Camera"))
            self.watchdog?.cancel()
            let files = (device.mediaFiles ?? []).compactMap { $0 as? ICCameraFile }.filter(Self.isJPEG)
            self.seen = Set(files.map { ObjectIdentifier($0) })
            self.emit(.log("Catalog ready: \(files.count) JPEGs. Existing card content baselined."))
            self.emit(.status("Connected. Take a photo using the Nikon shutter."))
            if let latest = files.max(by: { ($0.creationDate ?? .distantPast) < ($1.creationDate ?? .distantPast) }) {
                self.queue.append(latest)
                self.downloadNext()
            } else {
                self.emit(.log("No JPEGs found. Set the camera to JPEG or RAW+JPEG."))
            }
        }
    }

    private static func isJPEG(_ file: ICCameraFile) -> Bool {
        ["jpg", "jpeg"].contains(((file.name ?? "") as NSString).pathExtension.lowercased())
    }

    func cameraDevice(_ camera: ICCameraDevice, didAdd items: [ICCameraItem]) {
        DispatchQueue.main.async { [weak self] in
            guard let self, self.camera === camera, self.ready else { return }
            for file in items.compactMap({ $0 as? ICCameraFile }).filter(Self.isJPEG) {
                if self.seen.insert(ObjectIdentifier(file)).inserted { self.queue.append(file) }
            }
            self.downloadNext()
        }
    }

    private func downloadNext() {
        guard ready, !downloading, !queue.isEmpty else { return }
        let file = queue.removeFirst()
        downloading = true
        download(file, attempt: 0, token: generation)
    }

    private func download(_ file: ICCameraFile, attempt: Int, token: UUID) {
        guard generation == token, ready else { return }
        do {
            let folder = try Storage.temporaryDirectory()
            let target = folder.appendingPathComponent("capture.jpg")
            emit(.status("Downloading JPEG…"))
            transferWatchdog?.cancel()
            let timeout = DispatchWorkItem { [weak self] in
                guard let self, self.generation == token, self.downloading else { return }
                self.reset()
                self.emit(.failure("Download timed out. Stop and restart USB import. No camera files were deleted."))
            }
            transferWatchdog = timeout
            DispatchQueue.main.asyncAfter(deadline: .now() + 45, execute: timeout)
            progress = file.requestDownload(options: [
                .downloadsDirectoryURL: folder, .saveAsFilename: target.lastPathComponent,
                .deleteAfterSuccessfulDownload: false, .overwrite: false
            ]) { [weak self] _, error in
                DispatchQueue.main.async {
                    guard let self, self.generation == token else {
                        try? FileManager.default.removeItem(at: folder)
                        return
                    }
                    self.transferWatchdog?.cancel(); self.progress = nil
                    if error != nil || !FileManager.default.fileExists(atPath: target.path) {
                        try? FileManager.default.removeItem(at: folder)
                        if attempt < 2 {
                            self.emit(.log("JPEG not ready; download retry \(attempt + 1) of 2."))
                            DispatchQueue.main.asyncAfter(deadline: .now() + Double(attempt + 1)) { [weak self] in
                                self?.download(file, attempt: attempt + 1, token: token)
                            }
                        } else {
                            self.downloading = false
                            self.emit(.failure("JPEG download failed. Reconnect to retry the latest image."))
                            self.downloadNext()
                        }
                        return
                    }
                    self.emit(.photo(IncomingPhoto(url: target, source: "Nikon USB")))
                    self.downloading = false
                    self.emit(.status("Connected. Waiting for the next photograph."))
                    self.downloadNext()
                }
            }
        } catch {
            downloading = false
            emit(.failure("Could not prepare download storage: \(error.localizedDescription)"))
            downloadNext()
        }
    }

    // Required delegate methods; metadata is read from the preserved original using ImageIO.
    func cameraDevice(_ camera: ICCameraDevice, didRemove items: [ICCameraItem]) {}
    func cameraDevice(_ camera: ICCameraDevice, didRenameItems items: [ICCameraItem]) {}
    func cameraDevice(_ camera: ICCameraDevice, didReceiveMetadata metadata: [AnyHashable: Any]?, for item: ICCameraItem, error: Error?) {}
    func cameraDevice(_ camera: ICCameraDevice, didReceiveThumbnail thumbnail: CGImage?, for item: ICCameraItem, error: Error?) {}
    func cameraDeviceDidChangeCapability(_ camera: ICCameraDevice) {}
    func cameraDeviceDidEnableAccessRestriction(_ device: ICDevice) {
        DispatchQueue.main.async { [weak self] in self?.emit(.failure("Camera access is restricted. Unlock the device and reconnect.")) }
    }
    func cameraDeviceDidRemoveAccessRestriction(_ device: ICDevice) {
        DispatchQueue.main.async { [weak self] in self?.emit(.log("Camera access restriction removed.")) }
    }
    func cameraDevice(_ camera: ICCameraDevice, didReceivePTPEvent eventData: Data) {
        DispatchQueue.main.async { [weak self] in self?.emit(.log("PTP event received (\(eventData.count) bytes).")) }
    }
}
