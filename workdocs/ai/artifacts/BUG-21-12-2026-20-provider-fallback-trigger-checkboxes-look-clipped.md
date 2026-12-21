# Provider routing "Fallback triggers" checkboxes look clipped

Screen: `/settings/providers`, Routing policy panel, light and dark. The three "Fallback triggers" controls render as narrow pills at the right edge of the panel, with a faint second shape beside each one, although the markup is a 20px checkbox.

Seen in screenshots only; cause not investigated and not compared with the build before commit 17dd829. The colour rules of that commit do not target checkbox backgrounds or sizes.

Next step: inspect the checkbox rows in the routing panel and confirm whether it reproduces on bef845e.
