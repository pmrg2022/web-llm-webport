
# WebLLM Vanilla Chat

A lightweight, framework-free browser AI chat application powered by MLC WebLLM.

## Requirements

- Node.js 18 or newer
- Recent Chrome or Edge
- A browser/device with WebGPU support
- Sufficient available GPU memory for your chosen model

## Installation

1. Extract the project.
2. Open a terminal in the project directory.
3. Run:

   npm install

4. Start the application:

   npm start

5. Open:

   http://localhost:8080

## First launch

1. Select a model from the model selector.
2. Click Load model.
3. Wait for the model to download and initialize.
4. Start chatting.

The first model download can be large and may take some time.

Downloaded model assets are cached by WebLLM in browser storage.

## Create ZIP

Run:

   npm run zip

The resulting archive is:

   webllm-vanilla-chat.zip

## Architecture

- HTML: interface
- CSS: responsive styling and themes
- JavaScript: application logic
- WebLLM: browser-native AI inference
- localStorage: conversation and settings persistence

## Privacy

Conversation history and application settings are stored locally in browser storage.

Model inference is performed locally through WebLLM. The application does not send chat prompts to an application backend.

The initial WebLLM library and model downloads require network access. Browser caching enables subsequent use, subject to browser storage and cache availability.

## Troubleshooting

### WebGPU unavailable

Use a recent supported Chrome or Edge browser and verify GPU acceleration is enabled.

### Model download fails

Check your internet connection and available browser storage.

### Model initialization fails

Try a smaller model. Model memory requirements vary by device and browser.

### Application does not load

Run it through localhost using npm start rather than opening index.html directly.

## Credits and licensing

This is an independent vanilla JavaScript implementation inspired by MLC AI WebLLM Chat.

Original project:
https://github.com/mlc-ai/web-llm-chat

Inference engine:
https://github.com/mlc-ai/web-llm

Refer to the upstream licenses and notices when redistributing upstream code or assets.