# Lorebook Monitor

SillyTavern extension. Shows which lorebook (World Info) entries went into the last request, and **why** each of them was activated.

Version **1.2.3** ([changelog](CHANGELOG.md))

## AI Disclaimer

This extension was made with an AI assistant. Read the code before you rely on it.

## Install

Needs SillyTavern **1.19.0** or newer.

1. In SillyTavern open **Extensions → Install Extension**.
2. Paste:

```
https://github.com/Egoxode/LorebookMonitor
```

3. Reload the page.

Or copy the `LorebookMonitor` folder into `SillyTavern/data/<user>/extensions/` and reload the page.

## Usage

Open a chat, press the **magic wand** next to the message box and choose **Lorebook Monitor**. The number beside it is the count of entries activated for the last request, including the ones under **Not inserted**. While no chat is open, the item is not in the menu.

- The same item, or the cross in the corner, closes the list.
- **Click an entry** to open it in SillyTavern's lorebook editor. Hover over it to read its text. The list stays open beside the chat; if there is no room for it there (on a phone, or with a very wide chat), it closes so as not to cover the editor.
- **Book / Position** switches the grouping:
  - **Book**: entries that something has triggered come first, the constant ones are folded into one line. Click **Constant** to see them. If the whole book goes to one place in the prompt, the place is written once, under the name of the book.
  - **Position**: all entries in the order of the prompt.

Every entry shows:

- the reason:
  - the keyword that matched, with the secondary keywords and their logic: `key: dragon AND ANY fire`;
  - `constant`, `sticky` or `@@activate`;
  - `vector search or another extension`;
  - `key unknown` if SillyTavern did not report the keyword in a form this extension knows;
- where the text goes in the prompt, for example `@ Depth 4, System`;
- `loop 2` and higher if it was activated by a later scan loop (recursion, for example);
- on the right, its size in tokens. The total is under the number of entries.

Two things worth a look:

- **Did not fit into the World Info budget**: entries that matched but were left out. The number in the menu changes its color then.
- **Not inserted**: the entry was activated, but SillyTavern does not put its text into the prompt, because the entry has no valid position or its outlet has no name.

## Good to know

- Only real requests are shown. The dry runs that SillyTavern makes to count tokens, and background requests of other extensions (`quiet`), are ignored.
- The list is kept in memory only. Nothing is written into your chats. After a page reload or in another chat the list is empty until the next reply.
- Tokens are counted by SillyTavern, the same way as in its lorebook editor, and only while the list is open. The numbers are approximate: the tokenizer may differ from the one of your model, and regex scripts for World Info are not applied. The total leaves out the entries that did not fit or are not inserted.
- Entries around the Author's Note are sent only while the Author's Note itself is on. The list does not check that.
- SillyTavern reports the matched keyword only in the browser console, so `console.debug` is watched while a request is being scanned and put back right after.

## License

MIT. See `LICENSE`.

The idea comes from [WorldInfo Info](https://github.com/LenAnderson/SillyTavern-WorldInfoInfo) by LenAnderson and its fork by [aikohanasaki](https://github.com/aikohanasaki/SillyTavern-WorldInfoInfo). This is a separate implementation with no code from it.
