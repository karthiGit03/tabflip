(() => {
  const CONTEXT_KEY = "__tabflipContentContext";
  globalThis[CONTEXT_KEY]?.controller?.abort();
  const CONTEXT_ATTRIBUTE = "data-tabflip-active-context";
  const contextToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const context = { controller: new AbortController(), token: contextToken };
  globalThis[CONTEXT_KEY] = context;
  const claimDocument = () => {
    if (!document.documentElement) return false;
    document.documentElement.setAttribute(CONTEXT_ATTRIBUTE, contextToken);
    return true;
  };
  let markerObserver = null;
  if (!claimDocument()) {
    markerObserver = new MutationObserver(() => {
      if (claimDocument()) {
        markerObserver.disconnect();
        markerObserver = null;
      }
    });
    markerObserver.observe(document, { childList: true, subtree: true });
  }
  const isCurrentContext = () => document.documentElement?.getAttribute(CONTEXT_ATTRIBUTE) === contextToken;
  document.getElementById("tabflip-switcher-host")?.remove();

  const styles = `
    :host { all: initial; position: fixed; top: 12px; left: 12px; z-index: 2147483647; display: block; width: min(410px, calc(100vw - 24px)); max-height: min(70vh, 470px); color: #f1f5fc; font: 13px/1.4 "Segoe UI", system-ui, sans-serif; }
    * { box-sizing: border-box; }
    .panel { display: flex; flex-direction: column; max-height: inherit; padding: 12px; overflow: hidden; border: 1px solid #41516d; border-radius: 13px; background: #151d2b; box-shadow: 0 12px 42px #0008; }
    header { display: flex; align-items: center; gap: 8px; }
    .logo { width: 22px; height: 22px; border-radius: 6px; }
    .brand { flex: 1; color: #a9bfdf; font-size: 9px; font-weight: 700; letter-spacing: .15em; }
    .keys { color: #bdc9db; font-size: 10px; }
    h1 { margin: 8px 0 3px; font-size: 17px; letter-spacing: -.02em; }
    .hint { margin: 0 0 8px; color: #aeb9ca; font-size: 10px; }
    .list { display: grid; gap: 5px; min-height: 0; overflow: auto; }
    .loading { padding: 13px 10px; color: #b7c2d3; font-size: 11px; }
    .row { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 43px; padding: 7px 9px; border: 1px solid transparent; border-radius: 8px; background: #202b3e; color: #f2f5fb; text-align: left; }
    .row.selected { border-color: #86aaf1; background: #2b3d5b; }
    .row.current .title::after { content: "CURRENT"; margin-left: 6px; color: #abc4f2; font-size: 8px; }
    .icon { width: 22px; height: 22px; flex: 0 0 22px; border-radius: 5px; object-fit: contain; background: #36455c; }
    .fallback { display: grid; place-items: center; font-weight: 700; }
    .meta { display: grid; min-width: 0; gap: 2px; }
    .title, .site { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .title { font-size: 11px; font-weight: 600; }
    .site { color: #a7b3c4; font-size: 9px; }
    footer { display: flex; justify-content: space-between; margin-top: 8px; padding-top: 7px; border-top: 1px solid #303b4c; color: #aab5c5; font-size: 9px; }
    kbd { padding: 2px 4px; border: 1px solid #4b5870; border-radius: 4px; background: #26334a; color: #e5ecf7; font: inherit; }
  `;

  let host;
  let root;
  let list;
  let mountObserver = null;
  let switcher = null;
  let opening = false;
  let releasedWhileOpening = false;
  let extraPresses = 0;
  let selectedIndex = 0;
  let finishing = false;
  let openRequest = 0;

  function makeRow(item) {
    const row = document.createElement("div");
    row.className = "row";
    row.setAttribute("role", "option");
    row.classList.toggle("current", item.id === switcher.originTabId);

    const icon = item.favIconUrl ? document.createElement("img") : document.createElement("span");
    icon.className = item.favIconUrl ? "icon" : "icon fallback";
    if (item.favIconUrl) {
      icon.src = item.favIconUrl;
      icon.alt = "";
      icon.addEventListener("error", () => {
        const fallback = document.createElement("span");
        fallback.className = "icon fallback";
        fallback.textContent = (item.title || "T").slice(0, 1).toUpperCase();
        icon.replaceWith(fallback);
      }, { once: true });
    } else icon.textContent = (item.title || "T").slice(0, 1).toUpperCase();

    const meta = document.createElement("span");
    meta.className = "meta";
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = item.title || "Untitled tab";
    const site = document.createElement("span");
    site.className = "site";
    try { site.textContent = new URL(item.url).hostname || item.url; }
    catch { site.textContent = item.url || "Chrome tab"; }
    meta.append(title, site);
    row.append(icon, meta);
    return row;
  }

  function render() {
    if (!isCurrentContext()) return;
    if (!switcher?.items?.length && !opening) return;
    if (!host) {
      host = document.createElement("div");
      host.id = "tabflip-switcher-host";
      root = host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = styles;
      const panel = document.createElement("section");
      panel.className = "panel";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "TabFlip recent tabs");
      const header = document.createElement("header");
      const logo = document.createElement("img");
      logo.className = "logo";
      try {
        logo.src = chrome.runtime.getURL("assets/icons/icon32.png");
      } catch {
        logo.hidden = true;
      }
      logo.alt = "";
      const brand = document.createElement("span");
      brand.className = "brand";
      brand.textContent = "TABFLIP";
      const keys = document.createElement("span");
      keys.className = "keys";
      keys.textContent = "ALT + Q";
      header.append(logo, brand, keys);
      const heading = document.createElement("h1");
      heading.textContent = "Switch tabs";
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "Hold Alt and tap Q. Release Alt to switch.";
      list = document.createElement("div");
      list.className = "list";
      list.setAttribute("role", "listbox");
      const footer = document.createElement("footer");
      footer.innerHTML = "<span><kbd>Q</kbd> next</span><span>Release Alt to switch</span>";
      panel.append(header, heading, hint, list, footer);
      root.append(style, panel);
      const mountHost = () => {
        const parent = document.documentElement || document.body;
        if (!parent || !host || host.parentNode) return false;
        parent.append(host);
        mountObserver?.disconnect();
        mountObserver = null;
        return true;
      };
      if (!mountHost() && !mountObserver) {
        mountObserver = new MutationObserver(() => mountHost());
        mountObserver.observe(document, { childList: true, subtree: true });
      }
    }
    if (!switcher?.items?.length) {
      const loading = document.createElement("div");
      loading.className = "loading";
      loading.textContent = "Loading recent tabs…";
      list.replaceChildren(loading);
      return;
    }
    list.replaceChildren(...switcher.items.map(makeRow));
    select(selectedIndex);
  }

  function select(index) {
    if (!switcher?.items?.length) return;
    selectedIndex = (index + switcher.items.length) % switcher.items.length;
    [...list.children].forEach((row, rowIndex) => {
      const chosen = rowIndex === selectedIndex;
      row.classList.toggle("selected", chosen);
      row.setAttribute("aria-selected", String(chosen));
    });
    list.children[selectedIndex]?.scrollIntoView({ block: "nearest" });
  }

  function reset() {
    opening = false;
    releasedWhileOpening = false;
    extraPresses = 0;
    switcher = null;
    finishing = false;
    openRequest += 1;
    try {
      mountObserver?.disconnect();
    } catch {
      // Ignore cleanup errors if Chrome invalidated this content-script context.
    }
    mountObserver = null;
    try {
      host?.remove();
    } catch {
      // The page may already be tearing down this content-script context.
    }
    host = null;
    root = null;
    list = null;
  }

  function finish(commit) {
    if (finishing) return;
    finishing = true;
    const selectedTabId = commit ? switcher?.items?.[selectedIndex]?.id : undefined;
    const originTabId = switcher?.originTabId;
    reset();
    if (commit && Number.isInteger(selectedTabId)) {
      try {
        chrome.runtime.sendMessage({ type: "tabflip-commit", originTabId, selectedTabId })?.catch?.(() => {});
      } catch {
        // The extension can be reloaded between Alt release and this message.
      }
    }
  }

  function open() {
    if (opening || switcher) return;
    opening = true;
    releasedWhileOpening = false;
    extraPresses = 0;
    const request = ++openRequest;
    render();

    requestAnimationFrame(() => {
      if (request !== openRequest || !opening) return;
      try {
        if (!isCurrentContext()) return;
        chrome.runtime.sendMessage({ type: "tabflip-open" }, (response) => {
          if (context.controller.signal.aborted || !isCurrentContext() || request !== openRequest) return;
          try {
            if (chrome.runtime.lastError || !response?.items?.length) {
              reset();
              return;
            }
            switcher = response;
            selectedIndex = (response.index + extraPresses) % response.items.length;
            if (releasedWhileOpening) {
              finish(true);
              return;
            }
            opening = false;
            render();
          } catch {
            reset();
          }
        });
      } catch {
        reset();
      }
    });
  }

  window.addEventListener("keydown", (event) => {
    if (!isCurrentContext()) return;
    const isSwitchKey = event.altKey && !event.ctrlKey && !event.metaKey &&
      (event.code === "KeyQ" || event.key.toLowerCase() === "q");
    if (isSwitchKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (opening) {
        releasedWhileOpening = false;
        extraPresses += 1;
      }
      else if (switcher) select(selectedIndex + 1);
      else open();
      return;
    }
  }, { capture: true, signal: context.controller.signal });

  window.addEventListener("keyup", (event) => {
    if (!isCurrentContext()) return;
    if (event.key !== "Alt" && event.code !== "AltLeft" && event.code !== "AltRight") return;
    if (opening) releasedWhileOpening = true;
    else if (switcher) finish(true);
  }, { capture: true, signal: context.controller.signal });

})();








