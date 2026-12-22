WEEKLY PLANNER
Open index.html in Chrome, Edge or another modern browser after extracting the ZIP.
No internet connection or installation is required.

Use the arrow buttons, This week, or the date picker to navigate weeks.
Click a day to type, or use + Text. Add images using + Image, drag/drop or paste into a text area. Tap/click a sticker to select it. Move it inside its day box, drag the corner or use the size slider to resize it, bring it in front of other images or remove it.
The planner saves each week in browser storage. This storage is specific to the browser/device and site address, so use Backup and Restore to transfer data or avoid losing it. Print / PDF opens your browser's print menu; choose Save as PDF to export the current week. Only the visible region of overflowing notes is printed.
For GitHub Pages, upload index.html, style.css, script.js, and the assets folder to your repository.

TEXT FORMATTING AND IMAGE ROTATION
Click/tap a text area, select the words to format, then use Bold, Italic, Underline, Strikethrough, Bulleted list or Numbered list on the toolbar. You can also choose a format before typing. Click Done to close the toolbar.
Select an image and type a rotation angle in degrees (0 to 360); use 0° to reset. Rotation and text formatting are included in automatic saving, backups and printing. Older backups are supported.

SUNDAY START AND ANNOTATIONS
Weeks now run from Sunday through Saturday. Old Monday-start backups are migrated by calendar date; top priorities remain with the week containing the original Monday. Week numbers use Sunday-start numbering (the week containing January 1 is week 1).
Choose Start annotating in the panel alongside the planner. Select Pen, Highlight, Line, Rectangle, Circle or Eraser, pick a color and thickness, and draw on any colored planner box using a mouse or touch. Tap an existing stroke with Eraser to remove it. Undo removes the latest annotation change; Clear week's drawings leaves text and stickers intact. Done annotating restores the normal text and image controls. Drawings save with each date and appear in print and backups.

MOVING ANNOTATIONS
Choose Start annotating, then Move. Tap or click any existing annotation, including a line, freehand mark, highlight, rectangle or circle. Drag it within its box or to a different day or Top Priorities box. The moved object keeps its shape, color and thickness. Undo returns it to its previous position or box. Choose another drawing tool to resume annotating.

RESIZING AND ROTATING ANNOTATIONS
Use Move to select a drawing. Four white corner handles appear around it: drag a handle toward or away from the center to resize proportionally, or use − Size / + Size. Drag the circular rotation wheel or enter an exact degree number in the Rotation field. Reset 0° restores the original angle. Changes are saved with the planner, and Undo restores the previous transform. To keep annotations within a box, large rotations or size changes may reposition or reduce the drawing slightly.

UNDO AND REDO
In annotation mode, use Undo or Redo in the panel. On Windows press Ctrl+Z to undo, Ctrl+Y or Ctrl+Shift+Z to redo. On Mac use Cmd+Z and Cmd+Shift+Z. Text areas retain the browser's normal text editing shortcuts. Annotation moves, cross-box moves, resizing, rotations, erasing, drawing and clearing the week's annotations can all be undone and redone. A new annotation change after undo clears the redo history. Undo/redo history is kept during the current browser session; the latest drawing state itself is saved automatically.

DRAWING EDITOR
Open Drawing Editor in the side panel or + Drawing in any planner box. Draw freehand or choose lines, arrows, rectangles, ellipses, triangles and stars. Choose outline and fill colors independently, enable Fill shapes for solid shapes, or use Fill bucket to color a connected area of the canvas. The checkerboard represents transparency. Eraser clears to transparency. Ctrl+Z and Ctrl+Y work in the editor. Add drawing inserts a cropped transparent PNG as a movable sticker in the selected box, with the existing resize and rotation controls. Select a drawing sticker and click Edit drawing to reopen its pixels and make further edits. Download PNG exports the artwork alone. The editor uses independently movable raster object layers, and exports the combined artwork as PNG.

UNIFIED OBJECT CONTROLS
Click or tap a placed image, drawing sticker or annotation to select it. A solid blue outline highlights it. Drag the gold rotation handle above it (the black label shows the angle), use the bottom-right square to resize, or click the red X to remove it. Click elsewhere or press Esc to deselect. Annotation removals support Undo. Image/drawing removal asks for confirmation. The controls appear outside the card without being cut off, and are hidden when printing.

Rotation controls always show 0–360 degrees. Counterclockwise movement wraps from 0 to 359; older negative angles are converted to their equivalent positive angles.

FREE IMAGE AND DRAWING PLACEMENT
Images and drawings now share a single layer covering the entire planner, rather than being clipped inside the original box. Drag them across days, across the star wallpaper or over the title. They remain within the planner paper and save their positions by week. Dropping an item over a day anchors its position to that day for responsive layouts; dropping elsewhere uses the whole paper. Resize, rotate, remove, edit drawing and bring-to-front work on the entire paper. Old backups still open with their original placements.

TEXT INDENTATION
Place the cursor in a note or select multiple lines, then press Tab to indent and Shift+Tab to outdent. In bulleted and numbered lists these commands change the nesting level where supported by the browser. The text toolbar also has Increase and Decrease Indent buttons for mouse and touch. Indentation is saved as rich text, not spaces.

ANNOTATION ARROWS
Select Arrow in Annotate, then drag from the tail to the point where the arrowhead should appear. Arrows support the same Move, selection, resize, rotation, erasing, saving, undo and redo controls as other annotations.

SELECTABLE DRAWING EDITOR OBJECTS
Choose Select / Move inside the Drawing Editor. Select an individual shape, arrow, line or pen stroke. The blue outline, gold rotation handle (0–360 degrees), red X and lower-right resize corner work just as they do on the planner. Use the numeric rotation, size buttons, Undo and Redo for exact changes. New shapes automatically select after creation; pen strokes remain separate. Drawings added from this version preserve each editable layer when reopened using Edit drawing. Older drawings were saved as flattened PNG files and can be selected as a single composite object; individual old marks cannot be reconstructed. Filling and erasing affect pixels on the object layers; fills spanning separate strokes may become their own separate layer.

ORGANIZED SHAPE CATALOG
The Drawing Editor now has a grouped Shape dropdown: Lines and arrows (Line, Arrow, Double arrow), Basic shapes (Rectangle, Rounded rectangle, Square, Oval, Circle, Triangle, Right triangle, Diamond, Pentagon, Hexagon, Octagon, Parallelogram, Trapezoid), and Other shapes (Star, Heart). Square and Circle preserve equal dimensions while drawing. Every shape becomes its own selectable layer and keeps all existing move, rotation, size, undo, redo and fill features.

PHONE LAYOUT
The phone uses the same Sunday-first, two-column planner grid as the laptop, with the title and weekly date in their own boxes. On portrait phones, Previous / date range / Next share one row and This week / Jump to / Clear week share the next row so navigation remains readable. The drawing and annotation shortcuts sit in one compact bar above the planner; the active annotation controls are scrollable. Desktop and print styles are unchanged. Existing saved weeks use the same storage format.

DEVICE SYNCHRONIZATION AND STORAGE MANAGER
See SYNC-SETUP.md for step-by-step instructions: keep your existing GitHub Pages website public and create a separate private weekly-planner-data repository, generate a fine-grained token with Contents read/write only, and connect both devices. The new scripts device-sync.js, planner-sync-adapter.js, planner-restore-worker.js and device-sync.css must be deployed alongside the previous files. The existing IndexedDB storage format and backup format remain compatible.

MULTI-ITEM COPY AND PASTE
Click or tap Select items in the clipboard toolbar. Tap notes, individual images/drawing stickers or individual annotations to select them (blue outlines). Use Select box to select an entire day, or Select all for every populated item in the current week. Tap selected items again to deselect them. Copy and Paste are available with mouse, touch and Ctrl+C / Ctrl+V (Cmd+C / Cmd+V on Mac). To paste to another week, copy the items, navigate to that week, then choose Original days or select a specific day in Paste to. Text is appended, never overwrites another note. The copied items retain bold, italic, underline, strikethrough, lists, indentation, supported text styles, image dimensions/rotation, annotation geometry and editable drawing layers. Copies receive independent IDs. When pasting into the same day/week, objects are slightly offset where possible to make duplication visible.
For a portion of a note, select the words using your mouse or touch selection handles and use normal Copy/Paste or the buttons. Rich HTML is preserved rather than converted into plain text. The Paste button uses the most recent planner copy in the current tab for reliable offline and phone operation. Native shortcuts and long-press Paste use the system clipboard; browsers may restrict clipboard permissions or rich formats. Clipboard contents are temporary, not included in device sync or backups.
For GitHub Pages, deploy ALL files in this ZIP, including clipboard.js, and keep the same website URL so that your old device storage stays accessible. Back up your planner before updating.

COPY AND PASTE TEXT POSITION UPDATE
Copying a highlighted passage or a complete note into an empty day box now removes invisible leftover blank paragraphs and preserves the copied formatting and layout. A complete note keeps its original markup and line breaks. A partial selection carries its first text position and uses a bounded offset when needed. Existing nonempty notes are never erased just to match the original position: normal text paste uses the caret and full item paste appends to the existing note. Ctrl+C / Ctrl+V and the Copy and Paste buttons share this behavior.


IMAGE AND DRAWING TEXT LAYERS
Select an inserted image or drawing. Bring to back puts it behind the planner text, while Bring to front puts it over the text. These choices preserve positions, sizes, rotations and editable drawing data. When an image is behind text, the note stays editable; use the Behind-text items dropdown above the planner to select any covered object, then drag the selection, resize, rotate, edit or bring it in front again. In Select items mode, the same dropdown toggles selection of a covered image/drawing for copy and paste. The layer choice is saved with each item and travels with a copy, backup and device sync. Existing images and drawings remain in front until changed. Freehand annotations retain their original layer.

SELECTED-TEXT HIGHLIGHTER
Select the words in a note that you want to highlight. Open Highlighter and pick a preset, last-used color or custom color; the choice is applied directly to the selected words. Clear highlight inside the palette removes the selection's highlight. No highlight is applied without selected text. The rich text and highlight colors are included in the saved notes, copying, backups, device sync and printing. The previous empty bullet/number row fix is retained.


SELECTED-TEXT FONT COLOR
Select the words you want to change in any note. Open Color and choose a preset, last-used color or custom font color. It applies directly without a separate Apply button. The selected words change color, not the whole note, and any existing highlight or other formatting remains in place. Font colors are saved and included in text copy/paste, backups, device sync and printing.


Checkbox lists: Click or tap a day (or Top Priorities), then choose the ☑ List button beside the bullet and numbered lists. Type tasks or select existing lines first. Tap a square to check or uncheck it; Ctrl/Command+Enter toggles the task at the caret. Enter makes another unchecked row. Empty rows hide their marker. Checkbox states are kept in saved rich HTML, backup/restore, copying planner notes and device synchronization. Print includes the visible checked/unchecked squares.

List color update: Bullet markers, numbered markers, and checkbox squares now automatically follow the first visible text color in their own item. Each item is independent, including nested lists. Marker colors are recalculated on typing, formatting, paste and reopening weeks; saved text colors stay unchanged.
