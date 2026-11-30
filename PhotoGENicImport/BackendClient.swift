import Foundation

struct BackendClient: PhotoAnalyzing {
    let endpoint: URL
    let accessToken: String

    init(baseURL: String, accessToken: String) throws {
        guard let base = URL(string: baseURL.trimmingCharacters(in: .whitespacesAndNewlines)),
              let host = base.host, base.user == nil, base.password == nil,
              base.query == nil, base.fragment == nil,
              base.path.isEmpty || base.path == "/",
              base.scheme == "https" || (base.scheme == "http" &&
                (host.hasSuffix(".local") || host == "localhost" || host == "127.0.0.1")),
              !host.hasSuffix("openrouter.ai"), accessToken.count >= 24 else {
            throw ImportFailure.message("Enter your backend origin (HTTPS, or http://computer.local:8787 on a trusted LAN) and its app access token. Do not enter an OpenRouter key.")
        }
        endpoint = base.appendingPathComponent("analyze")
        self.accessToken = accessToken
    }

    func analyze(_ input: AnalysisInput) async throws -> String {
        struct Body: Encodable { let importID: String; let jpegBase64: String; let metadata: [String: String] }
        struct Reply: Decodable { let importID: String; let feedback: String }
        let jpeg = try Data(contentsOf: input.jpegURL)
        guard jpeg.count <= 4 * 1024 * 1024 else { throw ImportFailure.message("Analysis JPEG exceeds 4 MB.") }
        var request = URLRequest(url: endpoint, timeoutInterval: 65)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONEncoder().encode(Body(importID: input.importID,
            jpegBase64: jpeg.base64EncodedString(), metadata: input.metadata))
        let session = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw ImportFailure.message("Backend did not confirm analysis. Check its configuration and logs; automatic retry is disabled.")
        }
        let result = try JSONDecoder().decode(Reply.self, from: data)
        guard result.importID == input.importID, !result.feedback.isEmpty else {
            throw ImportFailure.message("Backend returned an invalid analysis response.")
        }
        return result.feedback
    }
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
