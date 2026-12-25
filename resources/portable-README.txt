ETHIO ELECTRIC — MatchTag engine, version 0.3.0 (portable, no install)
=======================================================================

HOW TO OPEN:
  1. Extract this zip anywhere (right-click -> Extract All).
  2. Open the folder "win-unpacked".
  3. Double-click the .exe file inside it (ETHIO ELECTRIC.exe).

IF WINDOWS WARNS YOU — there are TWO different messages, and they are
handled differently:

  A) Blue screen: "Windows protected your PC" (SmartScreen)
     -> click "More info" -> "Run anyway". One click, done.

  B) "Smart App Control blocked ..." — this one has NO "Run anyway"
     button. Smart App Control (SAC) only trusts apps Microsoft has
     already seen on many PCs; a freshly built, unsigned app like this
     one is blocked outright. To run the app, turn SAC off:

       1. Press the Start button and type:  Smart App Control
       2. Open "Smart App Control settings"
          (or: Settings -> Privacy & security -> Windows Security ->
          App & browser control -> Smart App Control settings)
       3. Set it to Off.
       4. Run the exe again. (SmartScreen message "A" above may still
          appear once — that one CAN be clicked through.)

     Heads-up (Microsoft's design, not ours): once SAC is Off, it stays
     Off until Windows is reset/reinstalled — Windows will not offer to
     turn it back on. On a shared family PC, make that choice for
     yourself. If you would rather not, use the app on a PC where SAC
     is not turned on, or ask for the installer route — CI can be set
     up to code-sign it, which is what satisfies Windows long-term.

Why this happens: the app is safe — it is your own build — but it is
not code-signed (signing certificates cost money), so Windows has no
reputation for it yet.

NOTES:
  - Nothing is installed; this folder is the whole app. To remove it,
    just delete the folder.
  - Your data (squads, sessions, autosave) lives in your Windows user
    profile (AppData/Roaming/ETHIO ELECTRIC), so deleting the folder
    does not delete your saved matches.
