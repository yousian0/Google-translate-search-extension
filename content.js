(() => {
  'use strict';

  // Google renders a separate picker for each translation mode and direction.
  const languagePicker = '[data-auto-open-search]';
  const searchInput = 'input:is([jsname="oA4zhb"], [aria-label="搜尋語言"], [aria-label="Search languages"])';
  const languageToggle = 'button:is([jsname="RCbdJd"], [jsname="zumM6d"])';
  const pickerDirections = {
    source: { toggle: 'button[jsname="RCbdJd"]', wrapper: '[jsname="XBgn9c"]' },
    target: { toggle: 'button[jsname="zumM6d"]', wrapper: '[jsname="Kxj0sc"]' },
  };
  const nativeOption = '[role="option"][data-language-code]';
  const resultsClass = 'gt-english-language-results';
  const showingResults = 'data-gt-english-results';
  const languageAliases = new Map([
    ['ar', ['العربية']],
    ['ber', ['提非納文柏柏語', 'Tifinagh Tamazight']],
    ['ber-Latn', ['拉丁字母柏柏語', 'Latin Tamazight']],
    ['bm-Nkoo', ['恩科文字', 'N’Ko script']],
    ['crh', ['西里爾字母克里米亞韃靼語', 'Cyrillic Crimean Tatar']],
    ['crh-Latn', ['拉丁字母克里米亞韃靼語', 'Latin Crimean Tatar']],
    ['de', ['Deutsch']],
    ['es', ['Español', 'Castellano', '西班牙語', '西班牙语']],
    ['fr', ['Français', '法國法語', 'European French']],
    ['fr-CA', ['Français canadien', '加拿大法語', '加拿大法文']],
    ['hmn', ['Hmoob']],
    ['iu', ['因紐特音節文字', 'Inuktut syllabary']],
    ['iu-Latn', ['拉丁字母因紐特語', 'Latin Inuktut']],
    ['ja', ['日本語']],
    ['ko', ['한국어', '조선말']],
    ['mni-Mtei', ['曼尼普爾語梅泰文', 'Manipuri Meitei script']],
    ['ms-Arab', ['爪夷文馬來語', 'Jawi Malay']],
    ['pa', ['古木基文旁遮普語', 'Gurmukhi Punjabi']],
    ['pa-Arab', ['沙穆基文旁遮普語', 'Shahmukhi Punjabi']],
    ['pt', ['Português do Brasil', '巴西葡語', '巴西葡文', '巴西葡萄牙語']],
    ['pt-PT', ['Português de Portugal', '葡萄牙葡語', '葡萄牙葡文', '歐洲葡語', 'European Portuguese']],
    ['ru', ['Русский']],
    ['sat', ['奧爾奇基文桑塔利語', 'Ol Chiki Santali']],
    ['sat-Latn', ['拉丁字母桑塔利語', 'Latin Santali']],
    ['vi', ['Tiếng Việt']],
    ['yue', ['廣東話', '广东话', '粵語', '粤语']],
    ['zh-CN', ['简体中文', '簡中', '简中', '簡體字', '简体字']],
    ['zh-TW', ['繁體中文', '繁中', '繁體字', '正體中文', '正體字']],
  ]);
  const languageCodeAliases = new Map([
    ['he', 'iw'],
    ['jv', 'jw'],
    ['fil', 'tl'],
    ['fr fr', 'fr'],
    ['pt br', 'pt'],
    ['zh hans', 'zh-CN'],
    ['zh hant', 'zh-TW'],
  ]);
  const traditionalChinese = /^(zh(?:-Hant|-TW|-HK|-MO))(?:-|$)/i
    .test(document.documentElement.lang);
  const displayNames = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' });
  const translatedDisplayNames = ['es', 'pt-BR', 'fr', 'it']
    .map(locale => new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' }));
  const endonymCache = new Map();
  const pickers = new WeakMap();
  let activePicker;
  let frame = 0;
  let pickerSwitchTimer;

  function normalize(text) {
    return text.normalize('NFKD').toLowerCase()
      .replace(/(\p{Script=Latin})\p{Mark}+/gu, '$1')
      .normalize('NFC')
      .replace(/[^\p{Letter}\p{Number}\p{Mark}]+/gu, ' ')
      .trim();
  }

  function endonym(code) {
    if (!endonymCache.has(code)) {
      let name;
      try {
        const options = { type: 'language', fallback: 'none', localeMatcher: 'lookup' };
        if (code !== 'auto' && Intl.DisplayNames.supportedLocalesOf(code, options).length) {
          name = new Intl.DisplayNames(code, options).of(code);
        }
      } catch {
        // A language may use a Google-specific code that Intl cannot read.
      }
      endonymCache.set(code, name);
    }
    return endonymCache.get(code);
  }

  function englishName(code) {
    if (code === 'auto') return 'Detect language';
    const known = englishLanguageNames.get(code);
    if (known) return known;

    try {
      return displayNames.of(code);
    } catch {
      // Google may introduce codes that Intl does not recognize.
      return undefined;
    }
  }

  function translatedNames(code) {
    const known = [spanishLanguageNames.get(code), ...(additionalLanguageNames.get(code) ?? [])];
    try {
      return translatedDisplayNames.map((display, index) => known[index] ?? display.of(code));
    } catch {
      return known;
    }
  }

  function reset(picker) {
    picker.panel.removeAttribute(showingResults);
    picker.results.remove();
    picker.query = null;
  }

  function getPicker(panel) {
    const input = panel.querySelector(searchInput);
    if (!input) return;

    const existing = pickers.get(panel);
    if (existing?.input === input) return existing;
    if (existing) reset(existing);

    const results = document.createElement('div');
    results.className = resultsClass;
    results.setAttribute('role', 'group');
    results.setAttribute('aria-label', traditionalChinese ? '語言搜尋結果' : 'Language search results');
    input.placeholder = traditionalChinese ? '搜尋語言名稱或代碼' : 'Search by language name or code';
    const picker = { panel, input, results, query: null, options: new Map() };
    pickers.set(panel, picker);
    return picker;
  }

  function readOptions(picker) {
    for (const option of picker.panel.querySelectorAll(nativeOption)) {
      const code = option.dataset.languageCode;
      if (picker.options.has(code)) continue;

      const name = englishName(code);
      if (!name) continue;

      const label = [...option.children].findLast(child => child.getAttribute('aria-hidden') !== 'true');
      const localName = label?.textContent.trim();
      const aliases = languageAliases.get(code) ?? [];
      const searchNames = new Map();
      for (const text of [name, localName, ...translatedNames(code), endonym(code), ...aliases]) {
        if (!text) continue;
        const normalized = normalize(text);
        if (normalized && !searchNames.has(normalized)) searchNames.set(normalized, text);
      }
      picker.options.set(code, { code, name, localName, searchNames });
    }
  }

  function spellingRank(query, name, limit) {
    const firstPrefixLength = query.length - limit;
    const lastPrefixLength = Math.min(name.length, query.length + limit);
    if (lastPrefixLength < firstPrefixLength) return Infinity;

    let earlier;
    let previous = Array.from({ length: lastPrefixLength + 1 }, (_, index) => index);

    for (let row = 1; row <= query.length; row++) {
      const current = [row];
      for (let column = 1; column <= lastPrefixLength; column++) {
        const sameLetter = query[row - 1] === name[column - 1];
        let distance = Math.min(current[column - 1] + 1, previous[column] + 1,
          previous[column - 1] + Number(!sameLetter));
        if (row > 1 && column > 1 && query[row - 1] === name[column - 2] &&
            query[row - 2] === name[column - 1]) {
          distance = Math.min(distance, earlier[column - 2] + 1);
        }
        current[column] = distance;
      }
      earlier = previous;
      previous = current;
    }

    let rank = Infinity;
    for (let length = firstPrefixLength; length <= lastPrefixLength; length++) {
      if (previous[length] > limit) continue;
      // At the same distance, put complete names ahead of unfinished ones.
      const prefixPenalty = length === name.length ? 0 : 0.5;
      rank = Math.min(rank, previous[length] + prefixPenalty);
    }
    return rank;
  }

  function spellingSuggestions(options, query, directMatches) {
    const letters = Array.from(query);
    if (letters.length < 4 || letters.length > 64) return [];

    const limit = !directMatches.length && letters.length >= 6 ? 2 : 1;
    const matchedCodes = new Set(directMatches.map(({ code }) => code));
    const matches = [];
    for (const language of options.values()) {
      if (matchedCodes.has(language.code)) continue;
      let rank = Infinity;
      let matchedName;
      for (const [normalizedName, text] of language.searchNames) {
        const score = spellingRank(letters, Array.from(normalizedName), limit);
        if (score < rank) {
          rank = score;
          matchedName = text;
        }
        if (rank === 1) break;
      }
      if (rank !== Infinity) matches.push({ ...language, rank, matchedName, suggestion: true });
    }
    return matches;
  }

  function getMatches(options, query) {
    const matches = [];
    const words = query.split(' ');
    const aliasCode = languageCodeAliases.get(query);
    const mayBeCode = /^[a-z]{2,3}(?: [a-z0-9]{1,8})*$/.test(query);
    const aliasPrefixes = new Map();
    if (mayBeCode) {
      for (const [alias, code] of languageCodeAliases) {
        if (alias.startsWith(query)) aliasPrefixes.set(code, alias.replaceAll(' ', '-'));
      }
    }
    for (const language of options.values()) {
      const code = normalize(language.code);
      if (language.code === aliasCode || code === query) {
        const matchedName = code === query ? undefined : query.replaceAll(' ', '-');
        matches.push({ ...language, rank: -1, matchedName });
        continue;
      }

      // A code prefix comes after an exact name but before a partial name.
      const codePrefix = mayBeCode && code.startsWith(query);
      let matchedName = codePrefix ? undefined : aliasPrefixes.get(language.code);
      let rank = codePrefix || matchedName ? 0.5 : Infinity;
      for (const [normalizedName, text] of language.searchNames) {
        if (!words.every(word => normalizedName.includes(word))) continue;

        const nameRank = normalizedName === query ? 0 : normalizedName.startsWith(query) ? 1 : 2;
        if (nameRank < rank) {
          rank = nameRank;
          matchedName = text;
        }
      }
      if (rank !== Infinity) matches.push({ ...language, rank, matchedName });
    }
    const byRank = (a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'en');
    matches.sort(byRank);
    if (matches[0]?.rank <= 0.5) return matches;

    const suggestions = spellingSuggestions(options, query, matches).sort(byRank);
    return [...matches, ...suggestions.slice(0, 3)];
  }

  function positionResults({ panel, input, results }) {
    const panelRect = panel.getBoundingClientRect();
    const headerRect = input.parentElement.getBoundingClientRect();
    const top = Math.max(headerRect.bottom, panelRect.top);
    results.style.top = `${top}px`;
    results.style.left = `${panelRect.left}px`;
    results.style.width = `${panelRect.width}px`;
    results.style.maxHeight = `${Math.max(0, window.innerHeight - top - 12)}px`;
    const colors = getComputedStyle(panel);
    results.style.backgroundColor = colors.backgroundColor === 'rgba(0, 0, 0, 0)' ? '' : colors.backgroundColor;
    results.style.color = colors.color;
  }

  function render(picker) {
    const { panel, input, results } = picker;
    const query = normalize(input.value);
    if (query === picker.query) {
      if (results.isConnected) positionResults(picker);
      return;
    }

    readOptions(picker);
    const matches = query ? getMatches(picker.options, query) : [];
    if (!matches.length) {
      reset(picker);
      picker.query = query;
      return;
    }

    const suggestionLabel = traditionalChinese ? '拼字建議' : 'Spelling suggestions';
    const resultLabel = matches[0].suggestion ? suggestionLabel
      : (traditionalChinese ? '語言搜尋結果' : 'Language search results');
    results.setAttribute('aria-label', resultLabel);

    const firstSuggestion = matches.findIndex(match => match.suggestion);
    const items = [];
    for (const [index, { code, name, localName, matchedName, suggestion }] of matches.entries()) {
      if (index === firstSuggestion) {
        const heading = document.createElement('div');
        heading.className = 'gt-suggestions-heading';
        heading.textContent = suggestionLabel;
        items.push(heading);
      }

      const button = document.createElement('button');
      button.type = 'button';
      const englishLabel = document.createElement('span');
      englishLabel.lang = 'en';
      englishLabel.className = 'gt-language-name';
      englishLabel.textContent = name;
      button.append(englishLabel);
      if (localName && localName !== name) {
        const label = document.createElement('span');
        label.lang = document.documentElement.lang;
        label.textContent = localName;
        button.append(label);
      }
      const codeLabel = document.createElement('code');
      codeLabel.className = 'gt-language-code';
      codeLabel.textContent = code;
      button.append(codeLabel);
      if (matchedName && (suggestion || (matchedName !== name && matchedName !== localName))) {
        const matchedLabel = document.createElement('span');
        matchedLabel.className = 'gt-matched-name';
        const matchPrefix = traditionalChinese ? '符合名稱' : 'Matched name';
        const suggestionPrefix = traditionalChinese ? '建議名稱' : 'Suggested name';
        matchedLabel.textContent = `${suggestion ? suggestionPrefix : matchPrefix} · ${matchedName}`;
        button.append(matchedLabel);
      }
      button.addEventListener('click', () => {
        // Select the site's real option so Google updates the current translation.
        const option = panel.querySelector(`${nativeOption}[data-language-code="${CSS.escape(code)}"]:not([aria-disabled="true"])`);
        option?.click();
        scheduleUpdate();
      });
      items.push(button);
    }

    results.replaceChildren(...items);
    positionResults(picker);
    if (!results.isConnected) document.body.append(results);
    results.scrollTop = 0;
    panel.setAttribute(showingResults, '');
    picker.query = query;
  }

  const pickerObserver = new MutationObserver(() => {
    if (!activePicker) return;
    if (!activePicker.results.isConnected) activePicker.query = null;
    scheduleUpdate();
  });

  function update() {
    frame = 0;
    const focused = document.activeElement;
    const focusedPanel = focused?.matches(searchInput) ? focused.closest(languagePicker) : undefined;
    const panel = focusedPanel ?? [...document.querySelectorAll(languagePicker)]
      .find(candidate => candidate.querySelector(searchInput)?.getBoundingClientRect().height > 0);
    if (activePicker && activePicker.panel !== panel) {
      pickerObserver.disconnect();
      reset(activePicker);
      activePicker = undefined;
    }
    if (!panel) return;

    const picker = getPicker(panel);
    if (picker !== activePicker) {
      pickerObserver.disconnect();
      activePicker = picker;
      if (picker) pickerObserver.observe(panel, { childList: true, subtree: true });
    }
    if (activePicker) render(activePicker);
  }

  function scheduleUpdate() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function openLanguagePicker(direction) {
    const picker = pickerDirections[direction];
    if (!picker) return;

    const toggle = [...document.querySelectorAll(picker.toggle)]
      .find(button => button.getClientRects().length && getComputedStyle(button).visibility === 'visible');
    if (!toggle || toggle.disabled) return;
    clearTimeout(pickerSwitchTimer);
    const shouldOpen = toggle.getAttribute('aria-expanded') !== 'true';
    const otherPickerOpen = shouldOpen && [...document.querySelectorAll(languageToggle)]
      .some(button => button.getAttribute('aria-expanded') === 'true' && button.getClientRects().length);
    if (shouldOpen) toggle.click();

    const focusSearch = () => {
      const fields = document.querySelectorAll(`${picker.wrapper} ${languagePicker} ${searchInput}`);
      [...fields].find(input => input.getClientRects().length)?.focus();
      scheduleUpdate();
    };

    if (otherPickerOpen) {
      // Let Google's closing animation finish before opening the other picker.
      pickerSwitchTimer = setTimeout(() => {
        if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
        requestAnimationFrame(focusSearch);
      }, 200);
    } else {
      requestAnimationFrame(focusSearch);
    }
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === 'open-language-picker') openLanguagePicker(message.direction);
  });

  document.addEventListener('input', event => {
    if (!event.isComposing && event.target.matches(searchInput) && event.target.closest(languagePicker)) {
      scheduleUpdate();
    }
  }, true);
  document.addEventListener('compositionend', event => {
    if (event.target.matches(searchInput) && event.target.closest(languagePicker)) scheduleUpdate();
  }, true);
  document.addEventListener('focusin', event => {
    if (event.target.matches(searchInput) && event.target.closest(languagePicker)) scheduleUpdate();
  }, true);
  document.addEventListener('click', event => {
    if (event.target.closest(languagePicker)) scheduleUpdate();
  }, true);
  window.addEventListener('resize', scheduleUpdate);
  document.addEventListener('scroll', event => {
    if (activePicker?.results.isConnected && event.target !== activePicker.results) scheduleUpdate();
  }, true);

  new MutationObserver(records => {
    if (records.some(record => record.target.matches(languageToggle))) scheduleUpdate();
  }).observe(document.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-expanded'],
  });

  document.addEventListener('keydown', event => {
    if (!activePicker?.results.isConnected || event.isComposing) return;
    const { input, results } = activePicker;
    const buttons = [...results.querySelectorAll('button')];
    const index = buttons.indexOf(event.target);
    const inInput = event.target === input;
    if (!inInput && index === -1) return;

    let next;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const move = event.key === 'ArrowDown' ? 1 : -1;
      next = inInput ? buttons[move === 1 ? 0 : buttons.length - 1] : buttons[index + move] ?? input;
    } else if (!inInput && event.key === 'Escape') {
      next = input;
    } else if (inInput && event.key === 'Enter') {
      if (normalize(input.value) !== activePicker.query) return;
      buttons[0].click();
    } else {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    next?.focus();
  }, true);

  scheduleUpdate();
})();
