"""Interactive launcher: API credentials stay in process memory, not source files."""
import argparse
import getpass
import os
import secrets
import socket

from server import main


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Start the PhotoGENic development backend")
    parser.add_argument("--lan", action="store_true", help="Listen on the local network for a physical iPhone")
    args = parser.parse_args()
    os.environ["OPENROUTER_API_KEY"] = os.environ.get("OPENROUTER_API_KEY") or getpass.getpass("OpenRouter API key (hidden): ")
    os.environ["OPENROUTER_MODEL"] = os.environ.get("OPENROUTER_MODEL") or input("Vision model ID from OpenRouter: ").strip()
    token = os.environ.get("PHOTOGENIC_APP_TOKEN") or secrets.token_urlsafe(32)
    os.environ["PHOTOGENIC_APP_TOKEN"] = token
    os.environ["PHOTOGENIC_HOST"] = "0.0.0.0" if args.lan else "127.0.0.1"
    print("App access token (enter in the iPhone app, not your OpenRouter key): " + token)
    if args.lan:
        print("On a Mac, use its LocalHostName + .local with port 8787. Check System Settings → General → Sharing.")
        print("Current host label: " + socket.gethostname())
    else:
        print("Simulator backend origin: http://localhost:8787")
    main()
