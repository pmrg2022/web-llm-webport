
const KEY = "webllm-vanilla-conversations";

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

function writeAll(items) {
  localStorage.setItem(KEY, JSON.stringify(items));
}

export function getConversations() {
  return readAll().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getConversation(id) {
  return readAll().find(item => item.id === id) || null;
}

export function createConversation() {
  const now = Date.now();
  const conversation = {
    id: crypto.randomUUID(),
    title: "New conversation",
    messages: [],
    createdAt: now,
    updatedAt: now
  };

  const items = readAll();
  items.push(conversation);
  writeAll(items);
  return conversation;
}

export function saveConversation(conversation) {
  const items = readAll();
  const index = items.findIndex(item => item.id === conversation.id);

  conversation.updatedAt = Date.now();

  if (index === -1) items.push(conversation);
  else items[index] = conversation;

  writeAll(items);
}

export function deleteConversation(id) {
  writeAll(readAll().filter(item => item.id !== id));
}