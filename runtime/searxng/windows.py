"""Serve Horizon's private SearXNG JSON endpoint on Windows."""

import hmac
import json
import os
import sys
from pathlib import Path

from waitress import create_server


def main():
    source = Path(sys.argv[1]).resolve(strict=True)
    sys.path.insert(0, str(source))
    expected = "Bearer " + os.environ.pop("HORIZON_SEARXNG_TOKEN")

    from searx.webapp import app

    def private_endpoint(environ, start_response):
        credential = environ.pop("HTTP_AUTHORIZATION", "")
        if not hmac.compare_digest(credential.encode("utf-8"), expected.encode("ascii")):
            start_response("401 Unauthorized", [("Content-Length", "0")])
            return [b""]
        if environ.get("REQUEST_METHOD") != "GET" or environ.get("PATH_INFO") not in {"/config", "/search"}:
            start_response("404 Not Found", [("Content-Length", "0")])
            return [b""]
        return app(environ, start_response)

    server = create_server(
        private_endpoint,
        host="127.0.0.1",
        port=0,
        threads=4,
        expose_tracebacks=False,
        clear_untrusted_proxy_headers=True,
        max_request_header_size=16384,
    )
    print(json.dumps({"horizon_searxng_port": int(server.effective_port)}), flush=True)
    server.run()


if __name__ == "__main__":
    main()
