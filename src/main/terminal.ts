import { spawn } from 'node:child_process'

type Command = [program: string, ...args: string[]]

/**
 * From the best to the most basic. The folder is never part of the command, as
 * its name could contain anything: they all start in the one they are run from.
 */
function commands(folder: string): Command[] {
  switch (process.platform) {
    case 'win32':
      return [
        ['wt.exe', '-d', '.'],
        // `start` gives it a window of its own.
        ['cmd.exe', '/d', '/c', 'start', 'powershell.exe'],
      ]
    case 'darwin':
      return [['open', '-a', 'Terminal', folder]]
    default: {
      const own = process.env.TERMINAL
      const known = ['xdg-terminal-exec', 'x-terminal-emulator', 'gnome-terminal', 'konsole', 'xfce4-terminal']
      const others = ['ghostty', 'kitty', 'alacritty', 'foot', 'xterm']
      return [...(own ? [own] : []), ...known, ...others].map((program) => [program])
    }
  }
}

/** Whether the program exists and was started. It stays open when MoMark is closed. */
const start = ([program, ...args]: Command, cwd: string) =>
  new Promise<boolean>((resolve) => {
    const child = spawn(program, args, { cwd, detached: true, stdio: 'ignore', windowsHide: program === 'cmd.exe' })
    child.once('error', () => resolve(false))
    child.once('spawn', () => {
      child.unref()
      resolve(true)
    })
  })

/** Open the terminal of the system in a folder. False if there is none. */
export async function openTerminal(folder: string): Promise<boolean> {
  for (const command of commands(folder)) {
    if (await start(command, folder)) return true
  }
  return false
}
