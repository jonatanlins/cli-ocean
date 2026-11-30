# Charm VHS tape for generating the 1280x640 GitHub Social Preview image.
# Usage: npm run record:social   (or: nix run nixpkgs#vhs -- scripts/social-preview.tape)

Set Shell "bash"
Set TypingSpeed 1ms
Set FontFamily "JetBrainsMono Nerd Font"
Set FontSize 14
Set Width 1280
Set Height 640
Set Padding 0
Set Framerate 15
Set LineHeight 1.0
Set LetterSpacing 0
Set Theme "TokyoNight"

Hide
Type "node bin/cli-ocean.mjs --seed 42 --biome reef --fps 15"
Enter
Sleep 1.5s
Show

Sleep 2.5s
Screenshot assets/social-preview.png

Hide
Type "q"
Sleep 0.3s
