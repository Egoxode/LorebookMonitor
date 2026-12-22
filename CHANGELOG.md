# Changelog

## 1.1.1

- Fixed: on a phone, opening an entry could shift the whole SillyTavern page up until a reload.
- Fixed: the title of the opened entry could be hidden under the top edge of the editor. The entry is now placed at the top of the editor.

## 1.1.0

- Tokens of every entry and their total.
- Grouping by book: constant entries are folded into one line under the others, and a place that is the same for the whole book is written once.
- The header stays in place while the list is scrolled.
- The grouping button is now a switch, "Book / Position", that shows the current choice.

## 1.0.1

- The panel says "6 entries activated" instead of "6 entries in the last request": the number includes entries that SillyTavern inserts nowhere.

## 1.0.0

First release.

- List of the lorebook entries that went into the last request, grouped by book or by position in the prompt.
- The reason for every entry: matched keywords with their logic, constant, sticky, `@@activate`, another extension; and the scan loop.
- Entries that did not fit into the World Info budget, and entries that SillyTavern inserts nowhere.
- Click an entry to open it in SillyTavern's lorebook editor.
- Draggable icon with the number of entries.
