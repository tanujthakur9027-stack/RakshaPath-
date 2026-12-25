"""Read-only check. Supply approved staging URLs and full expected revision."""
import argparse
import json
import urllib.request
from urllib.parse import urlsplit


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("Unexpected redirect")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("api", "frontend", "revision"):
        parser.add_argument(name)
    args = parser.parse_args()
    for origin in (args.api, args.frontend):
        url = urlsplit(origin)
        if url.scheme != "https" or not url.hostname or url.username or origin != "https://" + url.netloc:
            parser.error("Expected bare HTTPS origins")
    opener = urllib.request.build_opener(NoRedirect)
    request = urllib.request.Request(args.api + "/ops/status", headers={"Origin": args.frontend})
    with opener.open(request, timeout=10) as response:
        data = json.load(response)
        if response.headers.get("Access-Control-Allow-Origin") != args.frontend:
            raise SystemExit("Unexpected CORS")
        if (data.get("environment"), data.get("api_status"), data.get("build_sha")) != (
            "staging", "healthy", args.revision
        ) or len(args.revision) != 40:
            raise SystemExit("Check staging environment, health and revision")
    with opener.open(args.frontend, timeout=10) as response:
        if response.headers.get_content_type() != "text/html":
            raise SystemExit("Unexpected frontend")
    print("Staging status, revision, CORS and frontend HTML passed")


if __name__ == "__main__":
    main()
