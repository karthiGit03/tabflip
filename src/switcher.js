const list = document.querySelector("#list");
let state = null;
let finishing = false;
let blurTimer;

function render(items) {
  list.replaceChildren(...items.map((item, index) => {
    const row = document.createElement("button");
    row.className = "row";
    row.type = "button";
    row.dataset.index = String(index);
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(index === state.index));
    if (item.id === state.originTabId) row.classList.add("current");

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
    row.addEventListener("mouseenter", () => select(index));
    row.addEventListener("click", () => finish("tabflip-commit", index));
    return row;
  }));
  select(state.index);
}

function select(index) {
  const rows = [...list.children];
  if (!rows.length) return;
  state.index = (index + rows.length) % rows.length;
  rows.forEach((row, rowIndex) => {
    const selected = rowIndex === state.index;
    row.classList.toggle("selected", selected);
    row.setAttribute("aria-selected", String(selected));
  });
  rows[state.index].scrollIntoView({ block: "nearest" });
}

function finish(type, index) {
  if (finishing) return;
  finishing = true;
  chrome.runtime.sendMessage({ type, index }).catch(() => {
    finishing = false;
  });
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "tabflip-update") {
    state = message.state;
    render(message.items);
  }
});

window.addEventListener("keyup", (event) => {
  if (event.key !== "Alt" && event.code !== "AltLeft" && event.code !== "AltRight") return;
  event.preventDefault();
  finish("tabflip-commit", state?.index);
}, true);

document.addEventListener("keydown", (event) => {
  if (!state || finishing) return;
  if (event.key === "Escape") {
    event.preventDefault();
    finish("tabflip-cancel");
  } else if (event.key === "Enter") {
    event.preventDefault();
    finish("tabflip-commit", state.index);
  } else if (event.key === "ArrowDown" || event.key === "ArrowRight") {
    event.preventDefault();
    select(state.index + 1);
  } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
    event.preventDefault();
    select(state.index - 1);
  }
}, true);

window.addEventListener("blur", () => {
  // Alt can briefly move focus to browser chrome on release; let keyup handle it first.
  blurTimer = setTimeout(() => finish("tabflip-cancel"), 350);
});
window.addEventListener("focus", () => clearTimeout(blurTimer));

chrome.runtime.sendMessage({ type: "tabflip-switcher-ready" }, (response) => {
  if (chrome.runtime.lastError || !response) {
    window.close();
    return;
  }
  state = response.state;
  render(response.items);
});
