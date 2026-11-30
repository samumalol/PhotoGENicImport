import SwiftUI

/// A qualitative diagram of the instruction, not reconstructed scene geometry.
/// Never use these normalized points as measured positions or tracking targets.
struct ShootingMapView: View {
    let direction: ShotGuidance.Direction

    private var sideView: Bool {
        [.lower, .raise, .tilt_up, .tilt_down].contains(direction)
    }
    private var tilt: Bool { direction == .tilt_up || direction == .tilt_down }
    private var origin: UnitPoint {
        switch direction {
        case .left: return UnitPoint(x: 0.76, y: 0.68)
        case .right: return UnitPoint(x: 0.24, y: 0.68)
        case .lower, .raise: return UnitPoint(x: 0.28, y: 0.53)
        case .tilt_up, .tilt_down: return UnitPoint(x: 0.28, y: 0.60)
        case .closer: return UnitPoint(x: 0.53, y: 0.77)
        case .back: return UnitPoint(x: 0.53, y: 0.53)
        case .hold: return UnitPoint(x: 0.53, y: 0.68)
        }
    }
    private var destination: UnitPoint {
        switch direction {
        case .left: return UnitPoint(x: 0.24, y: 0.68)
        case .right: return UnitPoint(x: 0.76, y: 0.68)
        case .lower: return UnitPoint(x: 0.28, y: 0.80)
        case .raise: return UnitPoint(x: 0.28, y: 0.25)
        case .closer: return UnitPoint(x: 0.53, y: 0.48)
        case .back: return UnitPoint(x: 0.53, y: 0.82)
        case .tilt_up, .tilt_down, .hold: return origin
        }
    }
    private var destinationLabel: String {
        if direction == .hold { return "Keep this angle" }
        if tilt { return direction == .tilt_up ? "Tilt up" : "Tilt down" }
        return "Try here"
    }

    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            let start = point(origin, in: size)
            let end = point(destination, in: size)
            let subject = point(sideView ? UnitPoint(x: 0.78, y: 0.48) : UnitPoint(x: 0.52, y: 0.22), in: size)
            ZStack(alignment: .topTrailing) {
                Text(sideView ? "Side view · suggested" : "Top view · suggested")
                    .font(.system(size: 10)).foregroundStyle(CoachStyle.muted)
                Path { path in
                    path.move(to: start)
                    path.addLine(to: subject)
                    if !tilt && direction != .hold { path.addLine(to: end) }
                }.stroke(.white.opacity(0.10), lineWidth: 1)

                if !tilt && direction != .hold {
                    route(from: start, to: end)
                        .stroke(CoachStyle.accent, style: StrokeStyle(lineWidth: 1.5, lineCap: .round, dash: [3, 6]))
                    camera(at: start, label: "Last position", suggested: false)
                }
                VStack(spacing: 5) {
                    Image(systemName: "person.fill")
                        .font(.system(size: 23))
                        .foregroundStyle(.white.opacity(0.75))
                        .frame(width: 45, height: 45)
                        .background(Circle().fill(.white.opacity(0.025)))
                        .overlay(Circle().stroke(.white.opacity(0.10)))
                    Text("Subject").font(.system(size: 10)).foregroundStyle(CoachStyle.muted)
                }.position(x: subject.x, y: subject.y + 10)

                camera(at: end, label: destinationLabel, suggested: true)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Suggested \(sideView ? "side" : "top") view. \(direction.title) Diagram only; positions are not measured.")
        .allowsHitTesting(false)
    }

    private func point(_ value: UnitPoint, in size: CGSize) -> CGPoint {
        CGPoint(x: value.x * size.width, y: value.y * size.height)
    }

    private func camera(at point: CGPoint, label: String, suggested: Bool) -> some View {
        VStack(spacing: 5) {
            Image(systemName: "camera")
                .font(.system(size: 20, weight: .light))
                .rotationEffect(.degrees(suggested && tilt ? (direction == .tilt_up ? -20 : 20) : 0))
                .frame(width: 40, height: 40)
                .background(Circle().fill(suggested ? CoachStyle.background : Color(white: 0.12)))
                .overlay(Circle().stroke(suggested ? CoachStyle.accent : CoachStyle.muted.opacity(0.5),
                    style: StrokeStyle(lineWidth: 1, dash: suggested ? [3, 5] : [])))
            Text(label).font(.system(size: 10))
        }
        .foregroundStyle(suggested ? CoachStyle.accent : CoachStyle.muted)
        .position(x: point.x, y: point.y + 10)
    }

    private func route(from start: CGPoint, to end: CGPoint) -> Path {
        // Trim the line around the two icons. Very short moves remain text-only.
        let dx = end.x - start.x, dy = end.y - start.y
        let length = hypot(dx, dy)
        guard length > 50 else { return Path() }
        let ux = dx / length, uy = dy / length
        let a = CGPoint(x: start.x + ux * 24, y: start.y + uy * 24)
        let b = CGPoint(x: end.x - ux * 24, y: end.y - uy * 24)
        let curved = direction == .left || direction == .right
        let control = CGPoint(x: (a.x + b.x) / 2, y: a.y + 34)
        let tangentX = curved ? b.x - control.x : ux
        let tangentY = curved ? b.y - control.y : uy
        let tangentLength = hypot(tangentX, tangentY)
        let tx = tangentX / tangentLength, ty = tangentY / tangentLength
        return Path { path in
            path.move(to: a)
            if curved { path.addQuadCurve(to: b, control: control) }
            else { path.addLine(to: b) }
            path.move(to: CGPoint(x: b.x - tx * 7 - ty * 4, y: b.y - ty * 7 + tx * 4))
            path.addLine(to: b)
            path.addLine(to: CGPoint(x: b.x - tx * 7 + ty * 4, y: b.y - ty * 7 - tx * 4))
        }
    }
}

#if DEBUG
struct ShootingMapView_Previews: PreviewProvider {
    static var previews: some View {
        ForEach(ShotGuidance.Direction.allCases, id: \.rawValue) { direction in
            ShootingMapView(direction: direction)
                .padding(24).frame(width: 390, height: 270)
                .background(CoachStyle.background)
                .previewLayout(.sizeThatFits)
                .previewDisplayName(direction.rawValue)
        }
    }
}
#endif
