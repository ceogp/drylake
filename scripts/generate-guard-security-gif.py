"""The public scan clip is generated with the seal and timer clips."""

from pathlib import Path
import runpy

runpy.run_path(str(Path(__file__).with_name("generate-secrets-mcp-gifs.py")))
