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
  saveSettings,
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
  sidebar: $("sidebar"),
  promptSelect: $("promptSelect"),
  promptDialog: $("promptDialog"),
  savedPromptList: $("savedPromptList"),
  promptName: $("promptName"),
  promptContent: $("promptContent"),
  deletePrompt: $("deletePrompt"),
  savePrompt: $("savePrompt")
};

let settings = getSettings();
let currentConversation = null;
let generating = false;
let toastTimer = null;
let editingPromptId = null;

const BUILTIN_PROMPTS = [
  {
    id: "default",
    name: "Default assistant",
    content: "You are a helpful, knowledgeable AI assistant. Respond naturally, answer the user's actual question, and admit when you do not know something."
  },
  {
    id: "programmer",
    name: "Programming assistant",
    content: "You are an experienced programming assistant. Explain concepts clearly, write correct and maintainable code, point out important assumptions, and help debug errors step by step. Keep explanations focused."
  },
  {
    id: "creative",
    name: "Creative assistant",
    content: "You are a creative collaborator. Help brainstorm original ideas, explore alternatives, and develop concepts. Be imaginative while staying relevant to the user's request."
  },
  {
    id: "concise",
    name: "Concise assistant",
    content: "You are a concise assistant. Answer directly using as few words as practical while still being useful and accurate. Expand when the user asks for detail."
  }
];

function allPrompts() {
  if (!Array.isArray(settings.customPrompts)) settings.customPrompts = [];
  return [...BUILTIN_PROMPTS, ...settings.customPrompts];
}

function getPrompt(id) {
  const saved = allPrompts().find(prompt => prompt.id === id);
  if (saved) return saved;
  // A deleted custom prompt can remain as a snapshot on older conversations.
  if (currentConversation?.systemPromptId === id && currentConversation.systemPrompt) {
    return {
      id,
      name: currentConversation.systemPromptName || "Saved conversation prompt",
      content: currentConversation.systemPrompt
    };
  }
  return BUILTIN_PROMPTS[0];
}

function ensureConversationPrompt(conversation) {
  if (!conversation) return;
  if (!conversation.systemPrompt) {
    const prompt = getPrompt("default");
    conversation.systemPromptId = prompt.id;
    conversation.systemPromptName = prompt.name;
    conversation.systemPrompt = prompt.content;
    saveConversation(conversation);
  }
}

function refreshPromptSelect() {
  const selectedId = currentConversation?.systemPromptId || "default";
  ui.promptSelect.innerHTML = "";
  for (const prompt of allPrompts()) {
    ui.promptSelect.add(new Option(prompt.name, prompt.id));
  }
  if (!allPrompts().some(prompt => prompt.id === selectedId) && currentConversation?.systemPrompt) {
    ui.promptSelect.add(new Option(
      `${currentConversation.systemPromptName || "Saved prompt"} (saved in chat)`,
      selectedId
    ));
  }
  ui.promptSelect.value = selectedId;
}

function setConversationPrompt(promptId) {
  if (!currentConversation) currentConversation = createConversation();
  const prompt = getPrompt(promptId);
  currentConversation.systemPromptId = prompt.id;
  currentConversation.systemPromptName = prompt.name;
  currentConversation.systemPrompt = prompt.content;
  saveConversation(currentConversation);
  refreshPromptSelect();
  refreshConversationList();
  notify(`This conversation now uses: ${prompt.name}`);
}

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
      ensureConversationPrompt(currentConversation);
      renderConversation();
      refreshPromptSelect();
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
  const defaultPrompt = getPrompt("default");
  currentConversation.systemPromptId = defaultPrompt.id;
  currentConversation.systemPromptName = defaultPrompt.name;
  currentConversation.systemPrompt = defaultPrompt.content;
  saveConversation(currentConversation);

  renderConversation();
  refreshPromptSelect();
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

    ensureConversationPrompt(currentConversation);
    const messages = [
      {
        role: "system",
        content: currentConversation.systemPrompt || settings.systemPrompt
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

ui.promptSelect.addEventListener("change", () => {
  if (generating) {
    refreshPromptSelect();
    return;
  }
  setConversationPrompt(ui.promptSelect.value);
});

function renderPromptManager() {
  ui.savedPromptList.innerHTML = "";
  for (const prompt of allPrompts()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `saved-prompt-item${editingPromptId === prompt.id ? " active" : ""}`;
    button.innerHTML = `${escapeHTML(prompt.name)}<small>${prompt.id.startsWith("custom-") ? "Custom prompt" : "Built-in prompt"}</small>`;
    button.addEventListener("click", () => loadPromptIntoEditor(prompt.id));
    ui.savedPromptList.appendChild(button);
  }
}

function loadPromptIntoEditor(id) {
  const prompt = getPrompt(id);
  editingPromptId = prompt.id.startsWith("custom-") ? prompt.id : null;
  ui.promptName.value = prompt.name;
  ui.promptContent.value = prompt.content;
  const editable = Boolean(editingPromptId);
  ui.promptName.disabled = !editable;
  ui.promptContent.disabled = !editable;
  ui.savePrompt.textContent = "Save changes";
  ui.savePrompt.disabled = !editable;
  ui.deletePrompt.disabled = !editable;
  renderPromptManager();
}

function newCustomPrompt() {
  editingPromptId = null;
  ui.promptName.disabled = false;
  ui.promptContent.disabled = false;
  ui.promptName.value = "";
  ui.promptContent.value = "";
  ui.savePrompt.textContent = "Create prompt";
  ui.savePrompt.disabled = false;
  ui.deletePrompt.disabled = true;
  renderPromptManager();
  ui.promptName.focus();
}

$("managePrompts").addEventListener("click", () => {
  renderPromptManager();
  loadPromptIntoEditor("default");
  ui.promptDialog.showModal();
});

$("closePromptDialog").addEventListener("click", () => ui.promptDialog.close());
$("newPrompt").addEventListener("click", newCustomPrompt);

ui.savePrompt.addEventListener("click", () => {
  const name = ui.promptName.value.trim();
  const content = ui.promptContent.value.trim();
  if (!name || !content) {
    notify("Enter both a prompt name and instructions.");
    return;
  }

  if (editingPromptId) {
    const existing = settings.customPrompts.find(prompt => prompt.id === editingPromptId);
    if (!existing) return;
    existing.name = name;
    existing.content = content;
  } else {
    const prompt = { id: `custom-${crypto.randomUUID()}`, name, content };
    settings.customPrompts.push(prompt);
    editingPromptId = prompt.id;
  }

  saveSettings({ customPrompts: settings.customPrompts });
  // Update the active chat only when the edited prompt is currently selected.
  if (currentConversation?.systemPromptId === editingPromptId) {
    const updated = getPrompt(editingPromptId);
    currentConversation.systemPromptName = updated.name;
    currentConversation.systemPrompt = updated.content;
    saveConversation(currentConversation);
  }
  refreshPromptSelect();
  loadPromptIntoEditor(editingPromptId);
  notify("System prompt saved.");
});

ui.deletePrompt.addEventListener("click", () => {
  if (!editingPromptId) return;
  const deletedId = editingPromptId;
  settings.customPrompts = settings.customPrompts.filter(prompt => prompt.id !== deletedId);
  saveSettings({ customPrompts: settings.customPrompts });
  // Existing conversations retain their saved instruction snapshot.
  if (currentConversation?.systemPromptId === deletedId) {
    currentConversation.systemPromptId = "default";
    currentConversation.systemPromptName = BUILTIN_PROMPTS[0].name;
    currentConversation.systemPrompt = BUILTIN_PROMPTS[0].content;
    saveConversation(currentConversation);
  }
  refreshPromptSelect();
  loadPromptIntoEditor("default");
  notify("Custom prompt deleted. Existing chats keep their saved instructions.");
});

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
    ensureConversationPrompt(currentConversation);
    renderConversation();
    refreshPromptSelect();
    refreshConversationList();
  }

  if (!existing) refreshPromptSelect();
  updateSendAvailability();
}

start().catch(error => {
  console.error(error);
  notify("Application initialization failed.");
});