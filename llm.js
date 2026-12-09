
import {
  CreateMLCEngine,
  prebuiltAppConfig
} from "https://esm.run/@mlc-ai/web-llm";

let engine = null;
let loadedModel = null;

export function getModels() {
  return [...prebuiltAppConfig.model_list]
    .sort((a, b) =>
      (a.vram_required_MB ?? Infinity) -
      (b.vram_required_MB ?? Infinity)
    );
}

export function hasWebGPU() {
  return !!navigator.gpu;
}

export function isLoaded() {
  return !!engine;
}

export function getLoadedModel() {
  return loadedModel;
}

export async function loadModel(modelId, onProgress = () => {}) {
  if (!hasWebGPU()) {
    throw new Error(
      "WebGPU is not available. Try a recent version of Chrome or Edge on a supported device."
    );
  }

  if (engine && loadedModel === modelId) {
    return engine;
  }

  engine = null;
  loadedModel = null;

  const newEngine = await CreateMLCEngine(modelId, {
    initProgressCallback: (report) => {
      onProgress({
        text: report.text || "Preparing model...",
        progress: report.progress ?? 0
      });
    }
  });

  engine = newEngine;
  loadedModel = modelId;

  return engine;
}

export async function streamResponse(
  messages,
  onToken,
  options = {}
) {
  if (!engine) {
    throw new Error("Load a model before sending a message.");
  }

  const chunks = await engine.chat.completions.create({
    messages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 512,
    stream: true
  });

  let fullText = "";

  for await (const chunk of chunks) {
    const token = chunk.choices?.[0]?.delta?.content || "";

    if (token) {
      fullText += token;
      onToken(token, fullText);
    }
  }

  return fullText;
}