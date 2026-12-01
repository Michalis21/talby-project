import unittest
from unittest.mock import patch

import httpx

from openhands_review import changed_files


class RemoteReviewTests(unittest.TestCase):
    def run_fixture(self, pathname):
        def responder(request):
            self.assertEqual(request.method, "GET")
            self.assertTrue(request.url.path.endswith("/git/changes"))
            self.assertEqual(request.url.params["path"], "/workspace")
            self.assertEqual(request.headers["X-Session-API-Key"], "fixture")
            return httpx.Response(200, json=[{"status": "UPDATED", "path": pathname}])

        make_client = httpx.Client
        with patch("httpx.Client", side_effect=lambda **kw: make_client(
            transport=httpx.MockTransport(responder), **kw
        )):
            return changed_files("https://worker.invalid", "fixture")

    def test_inventory(self):
        self.assertEqual(self.run_fixture("src/main.py")["files"], [{"path": "src/main.py", "status": "UPDATED"}])

    def test_unscoped_path(self):
        with self.assertRaises(ValueError):
            self.run_fixture("../private")

    def test_requires_tls(self):
        with self.assertRaises(ValueError):
            changed_files("http://worker.invalid", "fixture")
