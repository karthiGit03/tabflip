# TabFlip

TabFlip is a lightweight Chrome extension for moving through recently used tabs with **Alt+Q**. It brings fast, keyboard-first tab switching to Chrome without adding a framework or runtime dependency.

## Features

- Hold Alt and tap Q to move through tabs in recent-use order.
- The switcher stays over the active page while Alt is held and closes as soon as you release it.
- Use Enter to select or Esc to cancel.
- Works across Chrome windows and leaves out localhost development tabs. The switcher opens in a compact, focused window at the top-left so it can receive Alt release.
- Includes the supplied rounded-square swirl icon.

## Technologies

- Chrome Extensions Manifest V3
- JavaScript ES modules
- Chrome Tabs, Commands, and Storage APIs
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

1. Check that **Alt+Q** is assigned at `chrome://extensions/shortcuts`.
2. Switch through the tabs you want TabFlip to remember.
3. Press **Alt+Q** to open the switcher.
4. Keep Alt held and tap Q to move through recent tabs. Release Alt to switch.
5. Press Enter to select or Esc to cancel.

TabFlip remembers activated tabs for the current Chrome session. It works across Chrome windows and skips tabs you have not visited.

## Project structure

```text
TabFlip/
├── assets/icons/           # Extension icons
├── src/
│   ├── background.js       # Tab history and switching logic
│   ├── history.js          # Recent-use ordering and filtering
│   └── switcher.js         # Switcher keyboard and display behavior
├── switcher.html           # Focused switcher window
├── switcher.css            # Switcher window styling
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

















