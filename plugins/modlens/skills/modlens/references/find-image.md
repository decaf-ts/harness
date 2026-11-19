# Finding the image path in the decaf harness

The image must reach `modlens_read_image` as a path or URL. Never search the
filesystem for an image the conversation did not name.

## A visible path

Use it as-is. Absolute paths are best; a relative path resolves against the
harness process working directory.

## A `[Image: source: <path>]` line

The harness writes that line when a client attaches an image it cannot render.
Extract the path and pass it. Read it, never move or delete it.

## A URL

Pass the http(s) URL. The tool downloads it through the SSRF-guarded path, so
private and reserved address ranges are refused. For an internal image, save it
to a file and pass the file path instead.

## `[Image #1]` or `[Unsupported Image]` with no path

This harness does not recover images from another harness's session store. Ask
the user for the file path, or ask them to attach the image again with a path.

## Attachment ids

`sha256:...` attachment ids from another harness are not valid here. The tool
refuses them with a fixed message; ask for the file path instead.
