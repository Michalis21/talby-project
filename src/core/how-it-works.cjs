'use strict';
// How an environment works, told to the planner along with what is on screen (CAT-A594). Matched on the window's
// title and app. Only the line for what is in front is sent, and no line matches a private window on its own.
const GUIDES=[
  [/\bspotify\b/,'Spotify: appearance is under Profile > Settings. For playlist renaming open More options, then Edit details. In that dialog click Name, select the old text, type the new title and click the visible Save button. No Ctrl+S. Never assume a track is editable.'],
  [/\bdiscord\b/,'Discord: change availability from your avatar or My status, then choose the requested presence. Do not disturb is a presence, not a setting.'],
  [/\bwhatsapp\b/,'WhatsApp: for the current conversation, open Menu or chat info, then Mute notifications and choose the requested duration. Do not mute the whole app.'],
  [/\b2048\b/,'2048: arrow keys slide all tiles; equal tiles merge. Keep the largest tile in one corner and avoid moving away from it.'],
  [/\bchess\b|lichess/,'Chess: play only against the computer (on lichess choose “Play with the computer”), never against people. If the pieces are not listed, press “Accessibility: Enable blind mode” first: they are then listed as text and a move is typed in the move box, then Enter. Click the piece, then its square. Move only on your turn; keep the king safe and do not give pieces away.'],
  [/wordle/,'Wordle: type a five-letter word, then Enter. Green is right place, yellow is in the word elsewhere, grey is not in it.'],
  [/minesweeper/,'Minesweeper: click opens a square, right-click flags it. A number counts the mines touching that square; open only squares the numbers prove safe.'],
  [/sudoku/,'Sudoku: click a cell, then type 1 to 9. Each row, column and 3×3 box holds every digit once; fill only forced cells.'],
  [/solitaire|klondike|freecell|spider/,'Solitaire: drag cards onto the next rank (alternate colours in Klondike), double-click to send to the foundation, click the deck to draw.'],
  [/snake/,'Snake: arrow keys steer; never reverse into yourself or a wall.'],
  [/tic.?tac.?toe|connect ?(?:4|four)/,'Grid game: win now if you can, else block the other player, else take the centre.'],
  [/minecraft|roblox|fortnite|valorant|counter.?strike|league of legends/,'Online 3D game: menus and settings can be clicked. Do not play live matches for the person.'],
  [/excel|sheets|calc\b/,'Spreadsheet: click a cell, type, Enter moves down, Tab moves right. A formula starts with =.'],
  [/word\b|docs\b|writer/,'Document editor: select text before formatting it. Styles give headings.'],
  [/powerpoint|slides|impress/,'Slides: add a slide, click a title or body box, then type.'],
  [/photoshop|gimp|paint|figma|canva/,'Drawing tool: pick the tool first, then drag on the canvas. Undo with Ctrl+Z.'],
  [/blender/,'Blender: actions apply to the selected object under the mouse; Shift+A adds an object.'],
  [/premiere|resolve|capcut|clipchamp/,'Video editor: import, drag to the timeline, cut at the playhead, then export.'],
  [/gmail|outlook|mail/,'Mail: Compose opens a new message; Send is final, so ask first.'],
  [/youtube|netflix|twitch|prime video/,'Video site: search box at the top; click a result to play; the player has its own full screen button.'],
  [/amazon|ebay|skroutz|shop|cart|checkout/,'Shop: search, open the item, add to cart. Never pay or place an order without asking.'],
  [/booking|airbnb|skyscanner|flights|airlines|opentable/,'Booking site: fill place and dates, search, compare. Never confirm a booking without asking.'],
  [/steam|epic games/,'Game launcher: the Library lists owned games, each with a Play button. Buying needs a yes.'],
];
const guideFor=window=>{const where=`${window?.title||''} ${window?.app||''}`.toLowerCase();return where.trim()?GUIDES.find(([re])=>re.test(where))?.[1]||'':'';};
module.exports={guideFor,GUIDES};
