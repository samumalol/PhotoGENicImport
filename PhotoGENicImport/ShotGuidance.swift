import Foundation

// The arrow comes from a validated direction, never keyword matching in prose.
struct ShotGuidance: Codable {
    let direction: Direction
    let reason: String

    enum Direction: String, Codable, CaseIterable {
        case left, right, lower, raise, closer, back, tilt_up, tilt_down, hold
        var title: String {
            switch self {
            case .left: return "Move a little left."
            case .right: return "Move a little right."
            case .lower: return "Lower the camera."
            case .raise: return "Raise the camera."
            case .closer: return "Move a little closer."
            case .back: return "Take a step back."
            case .tilt_up: return "Tilt slightly up."
            case .tilt_down: return "Tilt slightly down."
            case .hold: return "Keep this angle."
            }
        }
        var symbol: String {
            switch self {
            case .left: return "arrow.left"
            case .right: return "arrow.right"
            case .lower: return "arrow.down"
            case .raise: return "arrow.up"
            case .closer: return "arrow.down.right.and.arrow.up.left"
            case .back: return "arrow.up.left.and.arrow.down.right"
            case .tilt_up: return "arrow.up.forward"
            case .tilt_down: return "arrow.down.forward"
            case .hold: return "viewfinder"
            }
        }
    }
    static func decode(_ text: String?) -> ShotGuidance? {
        guard let text, let result = try? JSONDecoder().decode(Self.self, from: Data(text.utf8)),
              !result.reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              result.reason.count <= 140 else { return nil }
        return result
    }
}
