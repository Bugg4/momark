`ui.desktop` of Blood 0.0.28 (`pkg/ui/desktop`, MIT), with what it lacks on Windows, all in `win/desktop_win.c`:

- it can be built (https://github.com/anomalyco/blood/issues/214);
- the file dialogs belong to the window, and are not behind it (https://github.com/anomalyco/blood/issues/3081);
- a picture that is copied only as a bitmap, as with the Print Screen key, is read too (https://github.com/anomalyco/blood/issues/13387);
- `DesktopSys.show_process` brings the window of another process to the front, for `src/app/alone.blood`.

When Blood has these, this folder and `workspace.blood` can go: put `ui.desktop` with `source: .Blood` back in
`package.blood`, and its name in `src/app/dialogs.blood` and `src/app/main.blood`.
