# TabFlip

TabFlip is a lightweight Chrome extension for moving through recently used tabs with **Alt+Q**. It brings fast, keyboard-first tab switching to Chrome without adding a framework or runtime dependency.

## Features

- Hold Alt and tap Q to move through recently used tabs.
- A small switcher appears at the top-left of the current page and closes when you release Alt.
- Use Enter to select or Esc to cancel.
- Works across Chrome windows and leaves out localhost development tabs.
- Includes the supplied rounded-square swirl icon.

## Technologies

- Chrome Extensions Manifest V3
- JavaScript ES modules
- Chrome Tabs and Storage APIs
- Node.js built-in test runner for unit tests

There are no runtime or development package dependencies.

## Download

[Download the latest source ZIP from the `main` branch](https://github.com/karthiGit03/tabflip/archive/refs/heads/main.zip). After extracting it, open the `tabflip-main` folder; it contains the extension files.

This link downloads the current source snapshot and works without a GitHub Release. For versioned downloads, publish a GitHub Release and attach a ZIP file under its **Assets** section.

## Installation

1. Download and extract the ZIP file.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the extracted `tabflip-main` folder containing `manifest.json`.

## First run and use

1. Reload TabFlip in `chrome://extensions` and allow website access if Chrome asks.
2. Visit and switch between the tabs you want it to remember.
3. Hold **Alt**, tap **Q** to move through recent tabs, then release **Alt** to switch.
4. Press **Esc** to cancel, or **Enter** to choose the highlighted tab.

TabFlip runs on regular HTTP and HTTPS pages. It remembers recent tabs through extension reloads and clears its history when Chrome starts again. Chrome internal pages such as `chrome://extensions` cannot run the switcher.

TabFlip asks to run on HTTP and HTTPS websites so it can catch Alt+Q and Alt release immediately. It only reads tab titles and addresses for the switcher; it does not send browsing data anywhere.
## Project structure

```text
TabFlip/
├── assets/icons/           # Extension icons
├── src/
│   ├── background.js       # Recent-tab history and switching
│   ├── content-switcher.js # Preloaded, compact page overlay
│   └── history.js          # Recent-use ordering and URL filtering
├── tests/
│   ├── history.test.js     # History behavior tests
│   └── manifest.test.js    # Extension configuration checks
├── manifest.json
├── package.json
├── README.md
├── CONTRIBUTING.md
└── LICENSE
```
## Run checks

Install Node.js, then run:

```sh
npm test
npm run check
```

The automated checks cover the history rules and manifest wiring. Changes to Chrome API behavior should also be tried in Chrome by reloading the unpacked extension and switching through several tabs and windows.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the project guidelines and development steps.

## License

See [LICENSE](LICENSE).

























