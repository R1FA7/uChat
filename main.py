"""Start with: uvicorn main:app --port 5000"""

import logging

from backend.app import create_app

logging.basicConfig(level=logging.INFO)
app = create_app()
