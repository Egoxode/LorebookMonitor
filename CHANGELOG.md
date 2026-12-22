# Changelog

## 1.2.3

- Fixed: with light theme colors, the entry under the mouse, the chosen "Book / Position" button and the line under the header were almost invisible. They now take their color from the text color of the theme.

## 1.2.2

- Fixed: in a window narrower than about 1400 px, or with a wider chat, the list covered the left part of the lorebook editor. It now becomes narrower to fit beside the chat.
- If there is no room beside the chat even for a narrow list, it closes when you click an entry, as it already did on a phone.

## 1.2.1

- The matched keyword is marked as `key: Dragon`. Without it, a keyword that is the same as the title looked like a second title.

## 1.2.0

- The floating icon is gone. The list is opened from the magic wand menu next to the message box, and only while a chat is open.
- The list has a cross to close it, and stays above the message box. In a wide window it is placed beside the chat and does not cover the lorebook editor.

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
