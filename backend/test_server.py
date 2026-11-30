import base64
import json
from pathlib import Path
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from unittest.mock import patch

from server import AnalysisService, RequestProblem, handler_for, openrouter_feedback, normalize_guidance, MAX_BODY


def payload():
    # Envelope fixture, not a real decodable image. The provider validates image contents.
    return {"importID": "a" * 64, "jpegBase64": base64.b64encode(b"\xff\xd8test\xff\xd9").decode(),
            "metadata": {"ISO": "400"}}


class AnalysisTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "test.sqlite3"
        self.calls = 0

        def upstream(image, metadata):
            self.calls += 1
            return "Try moving closer to the window."
        self.service = AnalysisService(self.path, upstream)

    def tearDown(self):
        self.temp.cleanup()

    def test_duplicate_and_restart_use_saved_result(self):
        expected = self.service.analyze(payload())
        self.assertEqual(expected, self.service.analyze(payload()))
        restarted = AnalysisService(self.path, lambda *_: self.fail("Called upstream twice"))
        self.assertEqual(expected, restarted.analyze(payload()))
        self.assertEqual(self.calls, 1)

    def test_concurrent_duplicates_make_one_call(self):
        entered, release = threading.Event(), threading.Event()

        def upstream(*_):
            self.calls += 1
            entered.set()
            self.assertTrue(release.wait(5))
            return "Feedback"
        self.service.upstream = upstream
        with ThreadPoolExecutor(max_workers=2) as executor:
            first = executor.submit(self.service.analyze, payload())
            self.assertTrue(entered.wait(5))
            try:
                with self.assertRaises(RequestProblem) as context:
                    self.service.analyze(payload())
                self.assertEqual(context.exception.status, 409)
            finally:
                release.set()
            self.assertEqual(first.result()["feedback"], "Feedback")
        self.assertEqual(self.calls, 1)

    def test_timeout_never_retries(self):
        def timeout(*_):
            self.calls += 1
            raise TimeoutError()
        self.service.upstream = timeout
        with self.assertRaises(RequestProblem) as context:
            self.service.analyze(payload())
        self.assertEqual(context.exception.status, 502)
        with self.assertRaises(RequestProblem) as context:
            self.service.analyze(payload())
        self.assertEqual(context.exception.status, 409)
        self.assertEqual(self.calls, 1)

    def test_pending_at_restart_is_uncertain(self):
        with self.service.connect() as db:
            db.execute("INSERT INTO analyses VALUES (?,?,'pending',NULL)", ("b" * 64, "fingerprint"))
        restarted = AnalysisService(self.path, lambda *_: self.fail("Unexpected request"))
        with restarted.connect() as db:
            self.assertEqual(db.execute("SELECT state FROM analyses").fetchone()[0], "uncertain")

    def test_same_id_different_payload_rejected(self):
        self.service.analyze(payload())
        changed = payload()
        changed["metadata"]["ISO"] = "800"
        with self.assertRaises(RequestProblem) as context:
            self.service.analyze(changed)
        self.assertEqual(context.exception.status, 409)
        self.assertEqual(self.calls, 1)

    def test_bad_inputs_do_not_call_upstream(self):
        cases = [[], {}, {**payload(), "importID": "filename.jpg"},
                 {**payload(), "jpegBase64": "!"}, {**payload(), "jpegBase64": "YQ=="},
                 {**payload(), "metadata": {"ISO": 400}}]
        for case in cases:
            with self.subTest(case=case), self.assertRaises(RequestProblem):
                self.service.analyze(case)
        self.assertEqual(self.calls, 0)


class HTTPTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.service = AnalysisService(Path(self.temp.name) / "test.sqlite3", lambda *_: "Feedback")
        self.token = "local-test-token-24-characters"
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler_for(self.service, self.token))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temp.cleanup()

    def request(self, body, token=None, headers=None):
        connection = HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        all_headers = {"Content-Type": "application/json", "Authorization": "Bearer " + (token or self.token)}
        all_headers.update(headers or {})
        connection.request("POST", "/analyze", body, all_headers)
        reply = connection.getresponse()
        result = reply.status, json.loads(reply.read())
        connection.close()
        return result

    def test_http_contract(self):
        status, response = self.request(json.dumps(payload()))
        self.assertEqual(status, 200)
        self.assertEqual(response, {"importID": "a" * 64, "feedback": "Feedback"})

    def test_auth_required(self):
        self.assertEqual(self.request(json.dumps(payload()), token="wrong")[0], 401)

    def test_invalid_json(self):
        self.assertEqual(self.request("{")[0], 400)

    def test_rejects_oversized_body_before_read(self):
        self.assertEqual(self.request("", headers={"Content-Length": str(MAX_BODY + 1)})[0], 413)


class OpenRouterContractTests(unittest.TestCase):
    @patch("server.urlopen")
    def test_vision_request_and_response(self, urlopen):
        urlopen.return_value.__enter__.return_value.read.return_value = json.dumps(
            {"choices": [{"message": {"content": json.dumps({"direction": "left", "reason": "Separate the subject from the background."})}}]}).encode()
        answer = openrouter_feedback("encoded-jpeg", {"ISO": "400"}, "server-only-key", "configured-model")
        request = urlopen.call_args.args[0]
        body = json.loads(request.data)
        self.assertEqual(body["model"], "configured-model")
        self.assertEqual(body["messages"][1]["content"][1]["image_url"]["url"], "data:image/jpeg;base64,encoded-jpeg")
        self.assertEqual(request.get_header("Authorization"), "Bearer server-only-key")
        self.assertEqual(json.loads(answer), {"direction": "left", "reason": "Separate the subject from the background."})

    def test_guidance_rejects_invalid_directions_and_unbounded_copy(self):
        for value in ({"direction": "spin", "reason": "Try this."},
                      {"direction": "left", "reason": "x" * 141},
                      {"direction": "left", "reason": " "},
                      {"reason": "Try this."},
                      {"direction": [], "reason": "Try this."},
                      ["left", "Try this."]):
            with self.subTest(value=value), self.assertRaises(ValueError):
                normalize_guidance(json.dumps(value))

    def test_guidance_preserves_hold_without_inventing_movement(self):
        result = json.loads(normalize_guidance('{"direction":"hold","reason":"  Keep the clear background.  "}'))
        self.assertEqual(result, {"direction": "hold", "reason": "Keep the clear background."})

    def test_guidance_keeps_valid_scene_estimates(self):
        result = json.loads(normalize_guidance(json.dumps({
            "direction": "lower", "reason": "A lower angle puts more sky behind the car.",
            "move": {"distance_m": 0.34, "angle_deg": None},
            "scene": {"subject_distance_m": 3.26, "camera_height": "chest", "camera_pitch_deg": -4.6,
                      "light": [{"source": "sun", "from": "back_left", "role": "key"},
                                {"source": "street_light", "from": "right", "role": "fill"}]}})))
        self.assertEqual(result["move"], {"distance_m": 0.3})
        self.assertEqual(result["scene"], {
            "subject_distance_m": 3.3, "camera_height": "chest", "camera_pitch_deg": -5,
            "light": [{"source": "sun", "from": "back_left", "role": "key"},
                      {"source": "street_light", "from": "right", "role": "fill"}]})

    def test_guidance_drops_invalid_estimates_but_keeps_the_instruction(self):
        result = json.loads(normalize_guidance(json.dumps({
            "direction": "tilt_up", "reason": "Show the treetops.", "angle": 15,
            "move": {"distance_m": 2, "angle_deg": 900},
            "scene": {"subject_distance_m": -1, "camera_height": ["eye"], "camera_pitch_deg": True,
                      "light": [{"source": "laser", "from": "left"}, {"source": "sun", "from": {}}, "sun"]}})))
        self.assertEqual(result, {"direction": "tilt_up", "reason": "Show the treetops."})

    def test_guidance_hold_never_gets_a_move_and_tilt_gets_an_angle(self):
        hold = json.loads(normalize_guidance('{"direction":"hold","reason":"Keep it.","move":{"distance_m":1}}'))
        self.assertNotIn("move", hold)
        tilt = json.loads(normalize_guidance('{"direction":"tilt_down","reason":"Drop the sky.","move":{"distance_m":1,"angle_deg":9.6}}'))
        self.assertEqual(tilt["move"], {"angle_deg": 10})

    def test_guidance_keeps_valid_subject_tips(self):
        result = json.loads(normalize_guidance(json.dumps({
            "direction": "hold", "reason": "The framing already works.",
            "subject": {"face": "chin_down", "step": "closer", "say": "  Lower your chin a touch and step toward me.  "}})))
        self.assertEqual(result["subject"], {"face": "chin_down", "step": "closer", "say": "Lower your chin a touch and step toward me."})

    def test_guidance_drops_invalid_subject_tips(self):
        result = json.loads(normalize_guidance(json.dumps({
            "direction": "left", "reason": "Cleaner background.",
            "subject": {"face": "smile", "step": ["left"], "say": "x" * 101}})))
        self.assertNotIn("subject", result)
        partial = json.loads(normalize_guidance(json.dumps({
            "direction": "left", "reason": "Cleaner background.", "subject": {"face": "turn_right", "step": "upstairs"}})))
        self.assertEqual(partial["subject"], {"face": "turn_right"})

    def test_guidance_accepts_a_fenced_json_reply(self):
        result = json.loads(normalize_guidance('```json\n{"direction":"left","reason":"Clean background."}\n```'))
        self.assertEqual(result, {"direction": "left", "reason": "Clean background."})


if __name__ == "__main__":
    unittest.main()
