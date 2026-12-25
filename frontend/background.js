// Clicking the toolbar button (or the shortcut) opens the panel.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Pages and injected scripts can't read saved data, the key included.
chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
