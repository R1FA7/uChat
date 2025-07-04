from youtube_transcript_api import YouTubeTranscriptApi, TranscriptsDisabled

def get_transcript(video_id):
  try:
    transcript_list = YouTubeTranscriptApi.get_transcript(video_id, languages=["en"])
    transcript = " ".join([chunk["text"] for chunk in transcript_list])
    #print(transcript)
    return transcript
  except TranscriptsDisabled:
    error = "No caption available"
    #print(error)
    return error
  