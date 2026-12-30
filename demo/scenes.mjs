// The scenes of the film. Places are in the points of the window, 1240 by 800: look at the pictures in
// demo/out/<scene>/frames (twice as large) to find them.
export const SCENES = {
  write: {
    folders: false,
    play: (s) => s
      .zoom(600, 260, 1.5, 0.02).hold(0.5)
      .say('Just write', 'Markdown becomes a document while you type')
      .type('# Notes from the tower').key('Enter', { show: false, wait: 0.15 })
      .type('The lamp must be **steady** before the *first ship* appears.', 26).key('Enter', { show: false, wait: 0.15 })
      .type('- [ ] Trim the wick', 20).key('Enter', { show: false, wait: 0.1 }).type('Polish the brass', 20).hold(0.7)
      .say('Always a plain Markdown file', 'Ctrl+E shows the source, and brings you back')
      .wide(0.8).hold(0.5).key('Ctrl+e', { wait: 1.6 }).key('Ctrl+e', { wait: 1.0 }),
  },
  blocks: {
    folders: false,
    play: (s) => s
      .say('More than text', 'Callouts, tables, notes, code: from the keyboard or the toolbar')
      .zoom(600, 280, 1.35, 0.02)
      .type('> [!WARNING]', 22).key('Enter', { show: false, wait: 0.15 }).type('Never open the gallery door in a gale.', 30)
      .key('Enter', { show: false, wait: 0.05 }).key('Enter', { show: false, wait: 0.1 })
      .wide(0.7).click(759, 88, { wait: 0.4 }).zoom(600, 330, 1.25, 0.8)
      .type('Wind').key('Tab', { show: false, wait: 0.05 }).type('Flag').key('Tab', { show: false, wait: 0.05 }).type('Do').key('Tab', { show: false, wait: 0.05 })
      .type('Breeze', 24).key('Tab', { show: false, wait: 0.05 }).type('Blue', 24).key('Tab', { show: false, wait: 0.05 }).type('Nothing', 24).key('Tab', { show: false, wait: 0.05 })
      .type('Gale', 24).key('Tab', { show: false, wait: 0.05 }).type('Red', 24).key('Tab', { show: false, wait: 0.05 }).type('**Hide**', 24).hold(1),
  },
  book: {
    docs: ['handbook.md'],
    play: (s) => s
      .say('Many files, one document', 'Chapters stay in their own files, and are shown together').hold(0.7)
      .scroll(300, 1.5).hold(0.4)
      .click(69, 259, { wait: 0.7 })
      .say('Write in any chapter, right where it is', 'Each change goes to the right file')
      .zoom(620, 290, 1.4, 0.9).click(530, 259, { wait: 0.3 })
      .type(' Trust the glass, not the sky.', 24).hold(0.9).wide(0.6).hold(0.5),
  },
  commands: {
    docs: ['handbook.md'],
    play: (s) => s
      .say('Every command, a few letters away', 'Ctrl+Space, then type anything close to its name').hold(0.4)
      .zoom(620, 260, 1.3, 0.8).key('Ctrl+Space', { wait: 0.8 }).type('numbr head', 14).hold(0.5)
      .key('Down', { show: false, wait: 0.18 }).key('Down', { show: false, wait: 0.5 }).key('Enter', { wait: 0.3 })
      .wide(0.8).hold(1.4)
      .key('Ctrl+Space', { wait: 0.5 }).type('justif', 14).hold(0.5).key('Enter', { wait: 1.3 }),
  },
  goto: {
    docs: ['handbook.md'],
    play: (s) => s
      .say('Go anywhere', 'Ctrl+P finds documents, chapters and titles').hold(0.3)
      .zoom(620, 260, 1.3, 0.8).key('Ctrl+p', { wait: 0.9 }).type('strms', 12).hold(0.7).key('Enter', { wait: 0.2 }).wide(0.7).hold(1.0)
      .say('Find what you wrote', 'In all the chapters at once')
      .key('Ctrl+f', { wait: 0.4 }).type('lamp', 12).hold(0.8).key('Enter', { show: false, wait: 0.7 }).key('Enter', { show: false, wait: 0.9 }),
  },
  split: {
    docs: ['handbook.md'],
    play: (s) => s
      .say('A section became too long?', 'Right-click its title, and it moves to a file of its own')
      .click(52, 344, { wait: 0.5 }).zoom(620, 420, 1.35, 0.8).click(420, 385, { kind: 'right', wait: 0.6 })
      .click(500, 432, { wait: 0.8 }).key('Enter', { wait: 0.4 }).wide(0.8).hold(1.6),
  },
  picture: {
    docs: ['photo.md'],
    play: (s) => s
      .say('Pictures', 'Drag a corner to resize').hold(0.3)
      .drag(930, 578, 800, 498, 0.9)
      .say('Double-click to draw on them', 'Arrows, circles, highlights and text, always editable')
      .click(560, 400, { kind: 'double', wait: 0.8 })
      .click(63, 26, { wait: 0.15 }).drag(660, 190, 420, 285, 0.7)
      .click(98, 26, { wait: 0.15 }).drag(815, 450, 960, 592, 0.7)
      .click(133, 26, { wait: 0.15 }).drag(440, 550, 590, 672, 0.6)
      .click(168, 26, { wait: 0.1 }).click(412, 26, { wait: 0.1 }).click(672, 180, { wait: 0.2 }).type('The lamp', 14).key('Enter', { show: false, wait: 0.4 })
      .say('Crop without losing anything', 'The original picture is never changed')
      .click(203, 26, { wait: 0.3 }).drag(57, 76, 200, 112, 0.7).drag(1183, 779, 1090, 740, 0.6).key('Enter', { wait: 0.8 })
      .click(1193, 26, { wait: 1.2 }),
  },
  word: {
    docs: ['photo.md'],
    play: (s, docs) => s
      .say('Word documents become Markdown', 'With their titles, lists, tables and notes').hold(0.3)
      .key('Ctrl+Space', { wait: 0.4 }).type('word', 12).hold(0.5).key('Enter', { wait: 0.3 })
      .raw(`chosen ${docs}/Supplies.docx`, 'wait 40', `chosen ${docs}/Supplies.md`, 'wait 60', 'wait 40').shot().hold(1.0).scroll(260, 1.2).hold(1.0),
  },
  zen: {
    docs: ['handbook.md'], dark: true,
    play: (s) => s.hide().hold(0.8)
      .say('Zen', 'Alt+Z leaves only the document, to read')
      .key('Alt+z', { wait: 1.2 }).scroll(1500, 5.2).hold(0.8),
  },
}
