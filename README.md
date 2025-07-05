# uChat
uChat is a simple, Chrome Extension that lets you ask questions about the content of any YouTube video.

### Project Structure

```
├── backend/                # FastAPI backend for transcript fetching & RAG
│   ├── rag_pipeline.py
│   ├── transcript_fetcher.py
│   └── __init__.py
├── frontend/               # Chrome Extension
│   ├── popup.html
│   ├── popup.js
│   ├── manifest.json
│   └── style.css
├── requirements.txt        # Python dependencies for backend
├── .gitignore
|── main.py
```

![image](https://github.com/user-attachments/assets/c52b9b89-5995-46e2-a582-f6c32e3cc1fc) ![image](https://github.com/user-attachments/assets/504e6442-f757-420e-948b-92f88b5ac5a5)



### Features

* Ask questions about any YouTube video directly from your browser
* Gets answers based only on the video's actual transcript while watching it
* Automatically detects the video you're watching — no need to copy links
* Clean and simple popup interface for quick interactions

### Local Setup

1. Clone repo
```bash
git clone https://github.com/R1FA7/uChat.git
cd uChat
```
2. Create and activate virtual environment
```bash
python -m venv venv
venv\Scripts\activate    # On Windows
```
3. Install dependencies
```bash
pip install -r requirements.txt
```
4. Get your free key from: https://openrouter.ai
5. Create a .env file in the root and set OPENROUTER_API_KEY=your_openrouter_api_key

6. Run the API via following command which will run at: http://localhost:5000
```bash
uvicorn backend.main:app --reload --port 5000
```
7. Now to chat with any English video open Chrome and go to: chrome://extensions/
8. Enable Developer mode
9. Click "Load unpacked" and select the frontend/ folder
10. Pin the extension to the toolbar
11. Open any YouTube video
12. Click the extension icon, ask your questions

### How It Works
### Backend
* Built with FastAPI to handle user questions
* Uses youtube-transcript-api to get video transcript
* Texts splitted into chunks using RecursiveCharacterTextSplitter and created text embeddings all-MiniLM-L6-v2 from HuggingFace via langchain_huggingface
* Stores embeddings in FAISS for fast similarity search
* Uses OpenRouter LLM (cypher-alpha:free) to generate answers

### Frontend
* Chrome extension made with HTML, JS, and manifest.json
* From the question and video shows the AI answer in a popup inside the browser
