'use strict';

const pickerCommands = {
  'open-source-picker': 'source',
  'open-target-picker': 'target',
};

chrome.commands.onCommand.addListener((command, tab) => {
  const direction = pickerCommands[command];
  if (!direction || tab?.id === undefined) return;

  // Tabs without the Google Translate content script have no receiver.
  chrome.tabs.sendMessage(tab.id, { type: 'open-language-picker', direction }).catch(() => {});
});
