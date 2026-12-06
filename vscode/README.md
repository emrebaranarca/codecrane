# CodeCrane

Your codebase as a living construction site, in the sidebar.

![A pixel-art building with a tower crane beside it](https://raw.githubusercontent.com/emrebaranarca/codecrane/master/docs/codecrane.png)

CodeCrane draws the folder you have open as a small pixel-art building that
grows as you and your coding agent write code. Write code and a floor goes
up. Delete code and floors come down. Break a test and a crack runs down the
facade.

## Use

Open the **CodeCrane** section at the bottom of the Explorer. That is all:
the extension carries everything it needs, and nothing has to be installed
beside it. Drag the section to another side bar or the panel if you prefer.

- **Tests become cracks.** Run your tests in the integrated terminal, by
  hand or through an agent, and the failures show on the building. This needs
  the terminal's shell integration, which most shells have and the old
  Windows Command Prompt does not.
- **CodeCrane: Choose Building Type** in the Command Palette picks between
  twenty-eight kinds of building, from an office tower to a castle, a dam or a
  launch pad.
- **CodeCrane: Open Building in Browser** shows it in a browser tab.

## What it touches

CodeCrane runs entirely on your machine and sends nothing anywhere. It reads
the open folder's files to count lines, serves one page on `127.0.0.1`, and
writes to a `.codecrane` folder in the project. It does none of this until
you open its section, and it never runs your tests.

## More

The same building is available outside the editor, as a floating window, with
`npx codecrane`. `npx codecrane init` connects Claude Code, Codex and
Antigravity so the building shows when an agent is at work.
