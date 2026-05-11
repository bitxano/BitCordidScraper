chrome.action.onClicked.addListener((tab) => {
  if (!tab?.id) return;
  const u = tab.url || "";
  if (!u.includes("discord.com")) return;
  chrome.tabs.sendMessage(tab.id, { action: "bitcordPanelToggle" }).catch(() => {});
});
