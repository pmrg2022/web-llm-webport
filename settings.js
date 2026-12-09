
export const DEFAULTS = {
  theme: "dark",
  temperature: 0.7,
  maxTokens: 512,
  historyMessages: 16,
  systemPrompt: "You are a helpful, knowledgeable AI assistant.",
  customPrompts: []
};

const KEY = "webllm-vanilla-settings";

export function getSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings) {
  const current = getSettings();
  localStorage.setItem(KEY, JSON.stringify({ ...current, ...settings }));
}

export function applyTheme(theme) {
  document.documentElement.classList.toggle("light", theme === "light");
  saveSettings({ theme });
}