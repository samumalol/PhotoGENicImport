import SwiftUI

@main
@MainActor
struct PhotoGENicImportApp: App {
    @StateObject private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase
    var body: some Scene {
        WindowGroup {
            ImportView(model: model)
                .onChange(of: scenePhase) { phase in
                    if phase == .background { model.suspendUSB() }
                    if phase == .active { model.resumeUSB() }
                }
        }
    }
}

enum CoachStyle {
    static let background = Color(red: 0.055, green: 0.063, blue: 0.067)
    static let accent = Color(red: 0.73, green: 0.87, blue: 0.67)
    static let muted = Color(red: 0.65, green: 0.68, blue: 0.68)
}

struct ImportView: View {
    @ObservedObject var model: AppModel
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var showSettings = false
    @State private var showReview = false
    private var guidance: ShotGuidance? { ShotGuidance.decode(model.latest?.feedback) }
    private var busy: Bool { model.isReceivingPhoto || model.latest?.analysisState == .submitting }
    private var mapDirection: ShotGuidance.Direction? {
        guard !busy, model.error == nil, model.latest?.analysisState == .complete else { return nil }
        return guidance?.direction
    }

    var body: some View {
        GeometryReader { geometry in
            VStack(spacing: 0) {
                header
                ScrollView {
                    ZStack(alignment: .leading) {
                        if let direction = mapDirection, !typeSize.isAccessibilitySize {
                            ShootingMapView(direction: direction)
                                .frame(width: geometry.size.width * 0.53)
                                .frame(maxWidth: .infinity, alignment: .trailing)
                        } else if !typeSize.isAccessibilitySize {
                            Image(systemName: symbol)
                                .font(.system(size: geometry.size.height < 320 ? 72 : 100, weight: .light))
                                .foregroundStyle(model.error == nil ? CoachStyle.accent : CoachStyle.muted)
                                .frame(maxWidth: .infinity, alignment: .trailing)
                                .padding(.trailing, 60).accessibilityHidden(true)
                        }
                        VStack(alignment: .leading, spacing: 12) {
                            Text(eyebrow).font(.system(size: 11, weight: .semibold)).tracking(2)
                                .foregroundStyle(CoachStyle.muted)
                            Text(title).font(.system(.largeTitle, design: .default, weight: .semibold))
                                .fixedSize(horizontal: false, vertical: true)
                                .accessibilityAddTraits(.isHeader)
                            Text(reason).font(.body).foregroundStyle(CoachStyle.muted)
                                .fixedSize(horizontal: false, vertical: true)
                            if model.error != nil {
                                Button("Open setup") { showSettings = true }.buttonStyle(.bordered)
                            } else if model.latest == nil && !model.usbEnabled {
                                Button("Connect camera") { showSettings = true }.buttonStyle(.bordered)
                            } else if model.latest?.analysisState == .notSubmitted && !busy {
                                Button("Get next-shot guidance") { model.analyzeLatest() }.buttonStyle(.bordered)
                            }
                        }.frame(width: typeSize.isAccessibilitySize ? geometry.size.width - 48 : (geometry.size.width - 48) * 0.43, alignment: .leading)
                    }
                    .frame(minHeight: max(210, geometry.size.height - 122))
                    .padding(.vertical, 8)
                }
                footer
            }.padding(.horizontal, 24)
        }
        .background(CoachStyle.background.ignoresSafeArea())
        .foregroundStyle(.white).tint(CoachStyle.accent).preferredColorScheme(.dark)
        .sheet(isPresented: $showSettings) { SetupView(model: model) }
        .sheet(isPresented: $showReview) { ReviewView(model: model) }
    }

    private var header: some View {
        HStack {
            Text("PhotoGENic").font(.system(size: 16, weight: .semibold))
            Spacer()
            HStack(spacing: 7) {
                Circle().fill(model.connectedCamera == nil ? CoachStyle.muted : CoachStyle.accent).frame(width: 5, height: 5)
                Text(model.connectedCamera.map { "\($0) · Connected" } ?? (model.usbEnabled ? "Connecting camera…" : "Camera disconnected"))
                    .font(.caption).foregroundStyle(CoachStyle.muted).lineLimit(1)
            }.accessibilityElement(children: .combine)
            Spacer()
            Button { showSettings = true } label: {
                Image(systemName: "slider.horizontal.3").font(.system(size: 19)).frame(width: 44, height: 44)
            }.accessibilityLabel("Camera and coaching setup")
        }.frame(minHeight: 52)
    }

    private var footer: some View {
        VStack(spacing: 0) {
            Rectangle().fill(.white.opacity(0.12)).frame(height: 1)
            HStack(spacing: 16) {
                Button { showReview = true } label: {
                    Label("Last shot", systemImage: "photo").font(.subheadline).frame(minHeight: 48)
                }.disabled(model.latest == nil).foregroundStyle(model.latest == nil ? CoachStyle.muted : .white)
                Spacer()
                Text(busy ? "Guidance updates after each shot" : model.connectedCamera == nil && model.latest == nil ? "Connect your camera in Setup" : "Shoot again using your camera’s shutter")
                    .font(.caption).foregroundStyle(CoachStyle.muted)
            }
        }
    }

    private var eyebrow: String {
        if model.error != nil { return "CONNECTION & COACHING" }
        if busy { return "YOUR LAST SHOT" }
        return guidance == nil ? "GETTING STARTED" : "FOR YOUR NEXT SHOT"
    }
    private var title: String {
        if model.error != nil { return "Needs your attention." }
        if model.isReceivingPhoto { return "Receiving your shot." }
        if model.latest?.analysisState == .submitting { return "Looking at your shot." }
        if model.latest?.analysisState == .uncertain { return "Guidance unavailable." }
        if let guidance { return guidance.direction.title }
        if model.latest?.feedback != nil { return "Your feedback is ready." }
        if model.latest != nil { return "Your shot is ready." }
        return model.connectedCamera == nil ? "Connect your camera." : "Take your first shot."
    }
    private var reason: String {
        if model.error != nil { return "Open setup to review what needs attention." }
        if busy { return "Keep your attention on the scene. Your next suggestion will appear here." }
        if model.latest?.analysisState == .uncertain { return "We couldn’t confirm the response. Open setup for details." }
        if let guidance { return guidance.reason }
        if model.latest?.feedback != nil { return "Open Last shot to read the feedback saved with this photograph." }
        if model.latest != nil { return "Ask for one useful change to your camera position." }
        return model.connectedCamera == nil ? "Your camera takes the photograph. PhotoGENic helps with the next angle." : "Use the camera’s shutter. We’ll work from the photograph you take."
    }
    private var symbol: String {
        if model.error != nil || model.latest?.analysisState == .uncertain { return "exclamationmark.circle" }
        if busy { return "ellipsis" }
        return guidance?.direction.symbol ?? "viewfinder"
    }
}

private struct SetupView: View {
    @ObservedObject var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var showPicker = false
    var body: some View {
        NavigationStack {
            Form {
                if let error = model.error {
                    Section("Needs attention") {
                        Text(error)
                        Button("Dismiss message") { model.error = nil }
                    }
                }
                Section("Camera") {
                    Text(model.connection)
                    Button(model.usbEnabled ? "Stop USB import" : "Start USB import") { model.toggleUSB() }
                    Text("Use the Nikon shutter to take photos. USB compatibility needs testing on your camera and iPhone.").font(.caption).foregroundStyle(.secondary)
                }
                Section("Coaching") {
                    TextField("Backend origin", text: $model.backendURL).textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                    SecureField("App access token", text: $model.appToken).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Toggle("Coach after every shot", isOn: $model.aiEnabled)
                    Text("New photos and camera settings are sent to your backend and OpenRouter when coaching is on. API charges may apply. Enter the app token, not your OpenRouter key. Credentials stay in memory.").font(.caption).foregroundStyle(.secondary)
                }
                Section("Test without a camera") {
                    Button("Import from photo library") { model.library.start(); showPicker = true }
                    Text("Library images use the same coaching pipeline.").font(.caption).foregroundStyle(.secondary)
                }
                Section("Diagnostics") {
                    ShareLink("Share connection log", item: model.logs.joined(separator: "\n"))
                    DisclosureGroup("Connection log") { Text(model.logs.joined(separator: "\n")).font(.caption.monospaced()).textSelection(.enabled) }
                }
            }.navigationTitle("Setup").navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
                .sheet(isPresented: $showPicker) { LibraryPicker(source: model.library) }
        }.preferredColorScheme(.dark)
    }
}

private struct ReviewView: View {
    @ObservedObject var model: AppModel
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if let image = model.preview {
                        Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 240)
                            .accessibilityLabel("Last imported photograph")
                    }
                    if let photo = model.latest {
                        if let guidance = ShotGuidance.decode(photo.feedback) {
                            Text(guidance.direction.title).font(.title2.bold())
                            Text(guidance.reason)
                        } else if let feedback = photo.feedback { Text(feedback).textSelection(.enabled) }
                        DisclosureGroup("Camera settings") {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Source: \(photo.source)")
                                ForEach(photo.metadata.keys.sorted(), id: \.self) { key in Text("\(key): \(photo.metadata[key] ?? "Unknown")") }
                            }.font(.caption).frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }.padding()
            }.navigationTitle("Last shot").navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Back to shooting") { dismiss() } } }
        }.preferredColorScheme(.dark)
    }
}
