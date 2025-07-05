//Extract video ID from URL
let detectedVideoId=null;

function getYouTubeVideoID(url) {
  //const match = url.match(/^.*(?:(?:youtu\.be\/|v\/|vi\/|u\/\w\/|embed\/|shorts\/)|(?:(?:watch)?\?v(?:i)?=|\&v(?:i)?=))([^#\&\?]*).*/);
  const match= url.split("v=")[1]?.substring(0, 11);
  return match ? match : null;
}

window.onload = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const videoId = getYouTubeVideoID(tab.url);
  if (videoId) {
    detectedVideoId = videoId;
  } else {
    document.getElementById("question").placeholder = "Not a YouTube video";
  }
};

document.getElementById("submit").addEventListener("click", async () => {
  const question = document.getElementById("question").value.trim();
  const answerDiv = document.getElementById("answer");

  if (!detectedVideoId || !question) {
    answerDiv.textContent = "Please enter both video ID and a question.";
    return;
  }

  try {
    answerDiv.textContent = "⏳ Thinking...";
    const res = await fetch("https://uchat-9dfz.onrender.com/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ video_id: detectedVideoId, question: question })
    });

    const data = await res.json();
    answerDiv.textContent = data.answer || data.error || "No response";
  } catch (err) {
    answerDiv.textContent = "Error: " + err.message;
  }
});
