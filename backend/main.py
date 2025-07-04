from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

from transcript_fetcher import get_transcript
from rag_pipeline import build_rag_pipeline

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins (you can later restrict to just your extension)
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class QueryRequest(BaseModel):
  video_id: str 
  question: str


@app.post("/ask")
def ask_question(request: QueryRequest):
    print(f"Received request: {request}")

    transcript = get_transcript(request.video_id)
    if transcript.startswith("Error:"):
        return {"error": transcript}

    try:
        # Step 2: Run RAG pipeline → answer
        answer = build_rag_pipeline(transcript, request.question)
        print(f"Final Answer: {answer}")
        return {"answer": answer}
    except Exception as e:
        print(f"Error during RAG pipeline: {e}")
        return {"error": str(e)}


"""
@app.get("/transcript/{video_id}")
def read_transcript(video_id:str):
  transcript = get_transcript(video_id)
  return {"video_id":video_id, "transcript":transcript}

"""
