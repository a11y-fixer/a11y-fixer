# Demo recording for the README hero GIF.
# Produce it with https://github.com/charmbracelet/vhs :
#   vhs .github/assets/demo.tape      # writes .github/assets/demo.gif
#
# Run from the repo root. Uses the deliberately-broken HTML fixture in
# examples/demo-site/ so the scan→fix story is real, not staged.

Output .github/assets/demo.gif

Set Theme "Catppuccin Mocha"
Set FontSize 20
Set Width 1200
Set Height 700
Set Padding 24
Set PlaybackSpeed 1.0

# Let the first frame breathe so link-card thumbnails look intentional.
Sleep 1s

Type "# Scan a site for WCAG violations — deterministic, no API key"
Enter
Sleep 800ms
Type "npx @a11y-fixer/cli scan examples/demo-site/site-html --html"
Enter
Sleep 4s

Type "# Fix them in place and show the diff"
Enter
Sleep 800ms
Type "npx @a11y-fixer/cli fix examples/demo-site/site-html --html"
Enter
Sleep 4s
Type "git --no-pager diff --stat examples/demo-site/site-html"
Enter
Sleep 3s

# Hold the final frame.
Sleep 2s
