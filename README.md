# uChat
**uChat** is a simple, Chrome Extension that lets you ask questions about the content of any YouTube video.
---

## Project Structure
├── backend/ # FastAPI backend for transcript fetching & RAG
│ ├── main.py
│ ├── rag_pipeline.py
│ ├── transcript_fetcher.py
│ └── init.py
├── frontend/ # Chrome Extension
│ ├── popup.html
│ ├── popup.js
│ ├── manifest.json
│ └── style.css
├── requirements.txt # Python dependencies for backend
├── .gitignore
---

### Features

* Ask questions about any YouTube video directly from your browser
* Gets answers based only on the video's actual transcript while watching it
* Automatically detects the video you're watching — no need to copy links
* Clean and simple popup interface for quick interactions

### Local Setup

# Clone repo
```bash
git clone https://github.com/R1FA7/uChat.git
cd uChat
```
# Create and activate virtual environment
```bash
python -m venv venv
venv\Scripts\activate    # On Windows
```
# Install dependencies
```bash
pip install -r requirements.txt
```
# Get your free key from: https://openrouter.ai
# Create a .env file in the root and set OPENROUTER_API_KEY=your_openrouter_api_key

# Run the API via following command which will run at: http://localhost:5000
```bash
uvicorn backend.main:app --reload --port 5000
```
# Now to chat with any English video open Chrome and go to: chrome://extensions/
# Enable Developer mode
# Click "Load unpacked" and select the backend/ folder
# Pin the extension to the toolbar
# Open any YouTube video
# Click the extension icon, ask your questions

### How It Works
## Backend
* Built with FastAPI to handle user questions
* Uses youtube-transcript-api to get video transcript
* Texts splitted into chunks using RecursiveCharacterTextSplitter and created text embeddings all-MiniLM-L6-v2 from HuggingFace via langchain_huggingface
* Stores embeddings in FAISS for fast similarity search
* Uses OpenRouter LLM (cypher-alpha:free) to generate answers

# Frontend
* Chrome extension made with HTML, JS, and manifest.json
* From the question and video shows the AI answer in a popup inside the browser
