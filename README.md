GitHub repository: https://github.com/udjoshi1658-del/HCI-TALK-AND-GESTURE-CD4

# Talk & Gesture

**Voice and hand control for a 3D room.**

Talk & Gesture is a browser-based 3D room editor that you control with your voice and your hands. You say what you want ("select lamp", "move left two") and use a webcam-tracked hand to show where it goes. It is not meant to replace mouse and keyboard. It is an alternative for people who prefer a more active way of working in 3D.

Built as the group project for the Human-Computer Interaction module (LZSCC.241).

- **Live app:** https://hci-talk-and-gesture-cd4.udjoshi1658.workers.dev/
- **Project wiki:** https://github.com/udjoshi1658-del/HCI-TALK-AND-GESTURE-CD4/wiki (weekly logs, test plans, results, contributions)

## What you can do

**Voice** (type the same phrases in the command bar if you prefer)

- **Add:** "add sofa", "add lamp"
- **Select or deselect:** "select table", "deselect"
- **Move:** "move left two", "move the lamp right 1.5", "move closer"
- **Rotate:** "rotate left", "rotate right 45", "rotate 90 degrees"
- **Resize:** "make bigger", "make it 50 percent bigger", "make smaller by 20 percent"
- **Recolour:** "change color to purple" (red, blue, green, yellow, white, black, purple, orange, brown)
- **Delete or undo:** "delete selected", "delete table", "undo"
- **Gestures on or off:** "pause", "resume"

Objects are sofa, table and lamp. A number after the name picks a copy (for example "lamp 2"). Common mishearings (such as "couch" or "lamb") are accepted.

**Hand gestures** (webcam; the cursor follows the centre of your palm)

- **Right-hand pinch:** pinch over an object to grab it and move your hand to drag it. Moving your hand towards or away from the webcam moves the object in depth.
- **Pinch on a button:** a quick pinch over a colour swatch or the Add, Delete and Undo buttons presses it.
- **Left-hand fist:** close your left hand and move it to rotate the selected object. With nothing selected, it orbits the camera.
- **Both open palms:** move your hands apart or together to zoom the camera.
- **Thumbs up (hold):** restores the selected object to its original position.

**On screen**

- Furniture panel: add a sofa, table or lamp, delete the selected object, undo, and recolour with the swatches.
- Commands menu: pick add, select, delete, colour and rotate from drop-downs without speaking.
- Status line that shows how hand movement maps to the current camera view.
- Developer console (below the page): graphics quality, drag sensitivity, a left/right hand swap for rear cameras, live hand and gesture readouts, and an event log.
- On phones the furniture panel is hidden and the layout adapts to the screen; the 3D view stays.

## Requirements

- A computer with a **webcam** and **microphone**.
- **Google Chrome** (or another Chromium browser that supports the Web Speech API). Voice does not work in browsers without it.
- An **internet connection**. Chrome sends speech to its own online speech service, and the hand-tracking library and model are downloaded from a CDN when you start the webcam.
- Allow camera and microphone access when the browser asks.

## Run it

**Online (nothing to install):** open the live app link above.

**Locally (Ubuntu, macOS or Windows):** the app is static files in `public/`, so any static web server works. Camera and microphone access needs `localhost` or HTTPS.

```bash
git clone https://github.com/udjoshi1658-del/HCI-TALK-AND-GESTURE-CD4.git
cd HCI-TALK-AND-GESTURE-CD4/public
python3 -m http.server 8000
```

Then open http://localhost:8000 in Chrome.

To run it the way it is deployed (Cloudflare Workers with static assets, configured in `wrangler.jsonc`):

```bash
npx wrangler dev
```

**First steps**

1. Click **Start webcam** and hold your hand in view (the preview shows tracking).
2. Click **Start listening** and say "add sofa", then "select sofa".
3. Pinch over the sofa with your right hand and move to drag it.

Expected result: the sofa is added, highlighted when selected, and follows your hand while pinched. The command result and status messages appear above the command bar.

## Software and versions

- **3D editor:** three.js ^0.187.0, built with Vite ^8.3.8 (source in `3d_model/`, built output in `public/editor/`)
- **Hand tracking:** MediaPipe Tasks Vision 0.10.14 and Google's gesture recognizer model, loaded from a CDN
- **Speech:** the browser's Web Speech API (Chrome)
- **Hosting:** Cloudflare Workers with static assets (`wrangler.jsonc`)

## Project structure
public/ the web app (deployed)
index.html page and layout
main.js wires voice, tracking and the editor together
voice.js speech recognition (Web Speech API)
voiceCommands.js turns spoken text into commands
gestures.js MediaPipe hand tracking
gestureRecognizer.js pinch, fist and open-palm classification
pointer.js cursor, drag, depth and rotation from hand movement
gestureExtras.js two-palm zoom and thumbs-up restore
bridge.js sends commands and gestures to the 3D editor
editor/ built 3D editor (iframe)
3d_model/ source of the 3D editor (three.js + Vite)
wrangler.jsonc Cloudflare Workers configuration

## User testing

We ran a pilot round and a final round, each with five participants, comparing mouse & keyboard, voice only, and voice + gesture on the same tasks.

- **Pilot:** every participant preferred mouse & keyboard, and voice + gesture was the most tiring condition (mean tiredness 7.4/10). All five SUS scores were below the usability benchmark of 68. The pilot led to the changes listed below.
- **Final round:** voice + gesture was less tiring and lower in workload than voice only, and faster on every task timed in both. Mouse & keyboard was still the fastest, and 4 of 5 participants preferred it. The mean SUS score was 60.5, below the benchmark of 68.


### Changes made after the pilot

- The cursor now follows the palm centre instead of the index fingertip, so pointing is no longer mistaken for pinching, and pinching does not move the cursor.
- Pinch detection uses separate start and release thresholds and needs several consistent frames, which reduces accidental grabs and drift.
- Dragging works in three axes: sideways, up and down, and towards or away from the webcam.
- Resizing moved to voice ("make it 50 percent bigger") because the double-pinch gesture felt awkward.
- Voice commands accept spoken numbers, extra phrasings and common mishearings, and a typed command bar and Commands menu give a non-voice route to every command.
- A status line explains how movement maps to the current camera view.
- Left-hand fist rotation, two-palm zoom, thumbs-up restore, and a "pause" command were added.

## Known limitations

- Voice recognition struggles with some accents, and commands are fixed phrases.
- Resizing objects with gestures did not work in the final tests; resizing is by voice.
- Depth is estimated from how large your hand looks to the webcam, not measured, so it is imprecise.
- Arms get tired during longer sessions.
- Voice needs Chrome and an internet connection.
- Participants were mostly people with 3D experience, and there were only five per round, so results show trends, not proof.

## Privacy

The webcam and microphone are used live only. This project does not record or store audio, video or images. Speech is converted to text by the browser's own speech service, which is why an internet connection is needed. The page also loads Cloudflare Web Analytics, which counts anonymous page visits.

## Data

Anonymised test data (task times, tiredness ratings, SUS scores and interview notes, identified only by participant number) is on the project wiki: [add the exact wiki page or `data/` folder]. No names, signed consent forms, photos or recordings are published.

## AI-use statement

We used Perplexity, Gemini, ChatGPT, Deepseek,  to suggest libraries and approaches for webcam-based
hand tracking, including MediaPipe. We then looked up MediaPipe and consulted
its documentation. We also used AI assistance to explore how to integrate
the three.js editor with our voice and gesture controls and to troubleshoot
parts of the code when they did not work.

We also used Perplexity to help draft and organize parts of the report, format
the document and check references.

## Credits and licence

- Gesture interaction patterns were adapted with reference to [Hand2Robot](https://github.com/xlistenz/Hand2Robot) by xlistenz (MIT licence).
- MediaPipe Tasks Vision and its gesture recognizer model are by Google and are loaded from their CDN at runtime.
- 3D editor and furniture models: [Michaella].
- Licence: MIT (see `LICENSE`).

## Team

Uday · Michaella · Egor · Kerem · Martin · Mohamad
