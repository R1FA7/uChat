# uChat

Ask a question about the YouTube video you're watching and get an answer that links to the moment it was said. Free, no build step, and no server needed.

![A question set as a yellow subtitle, above a strip that marks where the video answers it](site/share.png)

## What it does

- **Answers with proof.** Every answer cites times like `3:12`. Press one and the video plays from there.
- **The strip.** The bar at the top is the whole video. Bar height is how much is being said, and yellow marks show where the last answer, or your search, points.
- **One-press questions.** Summary, chapters, study notes, and a five question quiz that shows which moment to rewatch.
- **Transcript.** Search it, follow along, copy it, or save it as text or `.srt` subtitles. This needs no key.
- **Any language.** Ask in Bangla about an English video, or the other way round.
- **Remembers.** Chats are kept per video in your browser and can be saved as Markdown.

## Install the extension

1. Download this repo and open `chrome://extensions` (Edge and Brave work too).
2. Turn on **Developer mode**, press **Load unpacked** and choose the `frontend` folder.
3. Open a YouTube video and press the uChat button, or `Alt+U`.
4. Create a free key at [OpenRouter](https://openrouter.ai/settings/keys) and paste it in.

If your computer can run Chrome's built-in model, you can choose that in Settings instead. It needs no key and has no daily limit.

## Staying free

OpenRouter's free plan counts **requests**: 50 a day, or 1,000 once you have bought $10 of credit. uChat is built around that number.

| | Version 1 | Version 2 |
|---|---|---|
| Transcript | Downloaded again for every question | Read once, then kept |
| Finding the right part | A neural network re-read the whole video for every question | The whole transcript is sent if it fits. Longer ones use keyword search (BM25), in milliseconds |
| Asking the same thing twice | Two requests | One. The second answer is the saved one |
| When a model disappears | Everything stops | The next free model answers |
| Server | Required, with PyTorch | Optional, small enough for a 512 MB free plan |

Limits checked on 25 December 2026: [OpenRouter](https://openrouter.ai/docs/api/reference/limits), [Render](https://render.com/docs/free).

## How it works

```mermaid
flowchart LR
  A[YouTube tab] -->|captions the player loads| B[uChat panel]
  B -->|fits: all of it<br>too long: best passages| C{Where to ask}
  C --> D[OpenRouter free models]
  C --> E[Chrome's built-in model]
  C --> F[Your uChat server] --> D
  D & E -->|answer with times| B
  B -->|press 3:12| A
```

```
frontend/            the extension, and the web version
  manifest.json
  panel.html/.js     extension entry
  web.html/.js       web entry, served by the server
  ui/                the panel itself, shared by both
  lib/               captions, search, prompts, models, storage (no browser UI)
  page/probe.js      the only code that runs inside YouTube
  platform/          what differs between extension, web and demo
backend/             optional server (FastAPI)
index.html, site/    the website, with a live demo
tests/               js, python, and a fixture both must agree on
```

## The server (optional)

Run it if you want uChat on your phone, or want friends to use it without their own key.

```bash
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env          # then add your OpenRouter key
uvicorn main:app --port 5000
```

Open <http://localhost:5000>, or choose **A uChat server** in the extension's settings.

### On your phone

Phones can't run Chrome extensions, so the server also serves uChat as a web page.

1. Start it with `uvicorn main:app --host 0.0.0.0 --port 5000`.
2. On the same Wi-Fi, open `http://<your computer's address>:5000`.
3. Paste a YouTube link.

If you host it with HTTPS and add it to your home screen on Android, uChat also appears in YouTube's Share menu.

### Hosting it

The `Dockerfile` works on any free container host. **Set `UCHAT_ACCESS_CODE` first**, or anyone who finds the address can use up your key.

YouTube often blocks hosting companies from reading captions. The extension still works with a hosted server, because it reads captions in your own browser. The web page will ask you to paste a transcript when that happens.

| Variable | Default | |
|---|---|---|
| `OPENROUTER_API_KEY` | | Required |
| `UCHAT_ACCESS_CODE` | | What people must enter to use the server |
| `UCHAT_DAILY_LIMIT` | `45` | Requests to OpenRouter a day |
| `UCHAT_PER_MINUTE` | `10` | Requests a minute from one address |
| `UCHAT_PROXY_HOPS` | `0` | Proxies in front of the server, so limits see the real address |
| `UCHAT_MODELS` | three free ones | Tried in order |

## Tests

```bash
npm test                              # extension, needs only Node 22
pip install -r requirements-dev.txt
pytest                                # server
```

## Privacy

Chats, transcripts, settings and your key stay in your browser. When you ask, the transcript and your question go to the model you chose, and free models may log them. With Chrome's built-in model nothing leaves your computer. There is no account, tracking or advertising.

The extension can only see YouTube and OpenRouter. It asks before it talks to any other address.

## Website

`index.html` is ready for GitHub Pages: Settings, Pages, deploy from the `main` branch, root folder.

The typeface is [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/), under the SIL Open Font License.
