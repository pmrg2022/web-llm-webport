import {
  getModels,
  hasWebGPU,
  isLoaded,
  getLoadedModel,
  loadModel,
  streamResponse
} from "./llm.js";

import {
  getConversations,
  getConversation,
  createConversation,
  saveConversation,
  deleteConversation
} from "./storage.js";

import {
  getSettings,
  applyTheme
} from "./settings.js";

const $ = id => document.getElementById(id);

const ui = {
  modelSelect: $("modelSelect"),
  loadModel: $("loadModel"),
  engineStatus: $("engineStatus"),
  conversationList: $("conversationList"),
  newChat: $("newChat"),
  messages: $("messages"),
  welcome: $("welcome"),
  chatForm: $("chatForm"),
  promptInput: $("promptInput"),
  sendButton: $("sendButton"),
  progressPanel: $("progressPanel"),
  progressText: $("progressText"),
  progressPercent: $("progressPercent"),
  progressBar: $("progressBar"),
  toast: $("toast"),
  sidebar: $("sidebar")
};

let settings = getSettings();
let currentConversation = null;
let generating = false;
let toastTimer = null;

applyTheme(settings.theme);

function notify(message) {
  ui.toast.textContent = message;
  ui.toast.classList.remove("hidden");

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    ui.toast.classList.add("hidden");
  }, 3500);
}

function setStatus(message, ready = false) {
  ui.engineStatus.innerHTML =
    `<i></i> ${message}`;

  ui.engineStatus.classList.toggle("ready", ready);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function renderMarkdown(text) {
  const html = window.marked
    ? marked.parse(text || "")
    : escapeHTML(text).replace(/\n/g, "<br>");

  return window.DOMPurify
    ? DOMPurify.sanitize(html)
    : escapeHTML(text);
}

function makeMessage(role, content = "") {
  const wrapper = document.createElement("article");
  wrapper.className = `message ${role}`;

  const avatar = document.createElement("div");
  avatar.className = "avatar";
  avatar.textContent = role === "user" ? "Y" : "✳";

  const body = document.createElement("div");
  body.className = "message-body";

  const name = document.createElement("div");
  name.className = "message-name";
  name.textContent = role === "user" ? "You" : "Assistant";

  const contentElement = document.createElement("div");
  contentElement.className = "message-content";

  body.append(name, contentElement);
  wrapper.append(avatar, body);

  updateMessageElement(contentElement, role, content);

  return { wrapper, contentElement };
}

function updateMessageElement(element, role, content) {
  if (role === "assistant") {
    element.innerHTML = renderMarkdown(content);
  } else {
    element.textContent = content;
  }
}

function showChat() {
  ui.welcome.classList.add("hidden");
  ui.messages.classList.add("visible");
}

function showWelcome() {
  ui.welcome.classList.remove("hidden");
  ui.messages.classList.remove("visible");
}

function renderConversation() {
  ui.messages.innerHTML = "";

  if (!currentConversation?.messages.length) {
    showWelcome();
    return;
  }

  showChat();

  for (const message of currentConversation.messages) {
    const item = makeMessage(message.role, message.content);
    ui.messages.appendChild(item.wrapper);
  }

  scrollToBottom();
}

function scrollToBottom() {
  const area = document.querySelector(".chat-area");
  area.scrollTop = area.scrollHeight;
}

function refreshConversationList() {
  const conversations = getConversations();

  ui.conversationList.innerHTML = "";

  for (const conversation of conversations) {
    const item = document.createElement("div");
    item.className = "conversation-item";

    if (conversation.id === currentConversation?.id) {
      item.classList.add("active");
    }

    const select = document.createElement("button");
    select.className = "conversation-select";
    select.textContent = conversation.title;
    select.title = conversation.title;

    select.addEventListener("click", () => {
      if (generating) return;

      currentConversation = getConversation(conversation.id);
      renderConversation();
      refreshConversationList();
      ui.sidebar.classList.remove("open");
    });

    const remove = document.createElement("button");
    remove.className = "delete-chat";
    remove.textContent = "×";
    remove.title = "Delete conversation";

    remove.addEventListener("click", () => {
      if (generating) return;

      deleteConversation(conversation.id);

      if (currentConversation?.id === conversation.id) {
        currentConversation = null;
        renderConversation();
      }

      refreshConversationList();
    });

    item.append(select, remove);
    ui.conversationList.appendChild(item);
  }
}

function startNewConversation() {
  if (generating) return;

  currentConversation = createConversation();

  renderConversation();
  refreshConversationList();
  ui.promptInput.focus();
  ui.sidebar.classList.remove("open");
}

async function initializeModels() {
  if (!hasWebGPU()) {
    setStatus("WebGPU unavailable");
    ui.loadModel.disabled = true;
    notify("This browser does not currently expose WebGPU.");
  }

  const models = getModels();

  ui.modelSelect.innerHTML = "";

  if (!models.length) {
    ui.modelSelect.add(new Option("No models available", ""));
    ui.loadModel.disabled = true;
    return;
  }

  for (const model of models) {
    const label = model.model_id +
      (model.vram_required_MB
        ? ` (${Math.round(model.vram_required_MB)} MB VRAM)`
        : "");

    ui.modelSelect.add(new Option(label, model.model_id));
  }

  // Prefer an instruction/chat model, then a smaller model for easier loading.
  const chatModels = models.filter(model =>
    /instruct|chat/i.test(model.model_id)
  );
  const candidates = chatModels.length ? chatModels : models;
  const preferred = candidates.find(model =>
    /1B|0\.5B|1\.5B|2B/i.test(model.model_id)
  ) || candidates[0];

  ui.modelSelect.value = preferred.model_id;
}

async function handleLoadModel() {
  const modelId = ui.modelSelect.value;

  if (!modelId || generating) return;

  ui.loadModel.disabled = true;
  ui.modelSelect.disabled = true;
  ui.progressPanel.classList.remove("hidden");

  setStatus("Loading model...");

  try {
    await loadModel(modelId, report => {
      const progress = Math.max(
        0,
        Math.min(100, Math.round(report.progress * 100))
      );

      ui.progressText.textContent = report.text;
      ui.progressPercent.textContent = `${progress}%`;
      ui.progressBar.style.width = `${progress}%`;
    });

    setStatus("Model ready", true);
    ui.loadModel.textContent = "Model loaded";
    ui.sendButton.disabled = false;

    notify("Model loaded successfully.");
  } catch (error) {
    console.error(error);

    setStatus("Load failed");
    notify(error.message || "Unable to load model.");
    ui.loadModel.textContent = "Retry loading";
  } finally {
    ui.loadModel.disabled = false;
    ui.modelSelect.disabled = false;
    ui.progressPanel.classList.add("hidden");
  }
}

function updateSendAvailability() {
  const correctModel =
    isLoaded() &&
    getLoadedModel() === ui.modelSelect.value;

  ui.sendButton.disabled =
    !correctModel ||
    generating ||
    !ui.promptInput.value.trim();
}

async function sendMessage(text) {
  if (generating || !isLoaded() || !text.trim()) return;

  if (!currentConversation) {
    currentConversation = createConversation();
  }

  const userMessage = {
    role: "user",
    content: text.trim()
  };

  currentConversation.messages.push(userMessage);

  if (currentConversation.messages.length === 1) {
    currentConversation.title =
      text.trim().slice(0, 45) +
      (text.trim().length > 45 ? "..." : "");
  }

  saveConversation(currentConversation);
  refreshConversationList();

  showChat();

  const userElement = makeMessage("user", userMessage.content);
  ui.messages.appendChild(userElement.wrapper);

  const assistantElement = makeMessage("assistant", "");
  ui.messages.appendChild(assistantElement.wrapper);

  scrollToBottom();

  generating = true;
  ui.promptInput.disabled = true;
  updateSendAvailability();

  try {
    // Keep the system prompt and only the most recent conversation turns.
    // The current user message is already included in this history.
    const historyLimit = Math.max(
      2,
      Number(settings.historyMessages) || 16
    );
    const recentMessages = currentConversation.messages.slice(-historyLimit);

    const messages = [
      {
        role: "system",
        content: settings.systemPrompt
      },
      ...recentMessages.map(message => ({
        role: message.role,
        content: message.content
      }))
    ];

    const answer = await streamResponse(
      messages,
      (_token, fullText) => {
        updateMessageElement(
          assistantElement.contentElement,
          "assistant",
          fullText
        );
        scrollToBottom();
      },
      {
        temperature: settings.temperature,
        maxTokens: settings.maxTokens
      }
    );

    if (!answer.trim()) {
      throw new Error("The model returned an empty response. Try sending the message again.");
    }

    currentConversation.messages.push({
      role: "assistant",
      content: answer
    });

    saveConversation(currentConversation);
  } catch (error) {
    console.error(error);

    const errorText = `**Error:** ${error.message || "Generation failed."}`;

    updateMessageElement(
      assistantElement.contentElement,
      "assistant",
      errorText
    );

    // Roll back the unanswered user message so the next request does not
    // contain two consecutive user messages. The visible error stays in the UI
    // but is not saved as part of the conversation.
    const failedMessageIndex = currentConversation.messages.indexOf(userMessage);
    if (failedMessageIndex !== -1) {
      currentConversation.messages.splice(failedMessageIndex, 1);
      saveConversation(currentConversation);
    }

    notify("Response generation failed. The unanswered message was not saved.");
  } finally {
    generating = false;
    ui.promptInput.disabled = false;
    ui.promptInput.focus();
    updateSendAvailability();
    refreshConversationList();
    scrollToBottom();
  }
}

ui.chatForm.addEventListener("submit", async event => {
  event.preventDefault();

  const text = ui.promptInput.value.trim();

  if (!text || !isLoaded() || generating) return;

  ui.promptInput.value = "";
  ui.promptInput.style.height = "auto";
  updateSendAvailability();

  await sendMessage(text);
});

ui.promptInput.addEventListener("input", () => {
  ui.promptInput.style.height = "auto";
  ui.promptInput.style.height =
    `${Math.min(ui.promptInput.scrollHeight, 180)}px`;

  updateSendAvailability();
});

ui.promptInput.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    ui.chatForm.requestSubmit();
  }
});

ui.newChat.addEventListener("click", startNewConversation);
ui.loadModel.addEventListener("click", handleLoadModel);

ui.modelSelect.addEventListener("change", () => {
  ui.loadModel.textContent = "Load selected model";
  setStatus("Model change pending");
  updateSendAvailability();
});

$("themeToggle").addEventListener("click", () => {
  const next = settings.theme === "dark" ? "light" : "dark";
  settings.theme = next;
  applyTheme(next);
});

$("menuToggle").addEventListener("click", () => {
  ui.sidebar.classList.add("open");
});

$("closeSidebar").addEventListener("click", () => {
  ui.sidebar.classList.remove("open");
});

document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    ui.promptInput.value = button.dataset.prompt;
    updateSendAvailability();

    if (isLoaded()) {
      ui.chatForm.requestSubmit();
    } else {
      notify("Load a model first, then select this suggestion again.");
    }
  });
});

async function start() {
  await initializeModels();

  refreshConversationList();

  const existing = getConversations()[0];

  if (existing) {
    currentConversation = existing;
    renderConversation();
    refreshConversationList();
  }

  updateSendAvailability();
}

start().catch(error => {
  console.error(error);
  notify("Application initialization failed.");
});