# Image requests for ChatGPT (Dragon Tide)

**ChatGPT: this file is your instruction sheet.** When the user says
"assets/requests の依頼を処理して" (or "process the image requests"), follow the steps below.
Japanese notes for the studio are at the bottom.

## What you do

1. Open every `DT-*.md` file in `prototypes/dragon-tide/assets/requests/` whose line `- status:` is `open` or `partial`.
   Ignore `README.md`, `TEMPLATE.md`, and requests whose status is `delivered` or `done`.
2. Each `## <file name>` section is **one image**. Skip sections that have a line `- done: yes`.
3. For each image, generate it with your image generation, following the request's `prompt` and the rules below.
4. Save the image as PNG to
   `prototypes/dragon-tide/assets/incoming/<request id>/<file name>`
   — for example the section `## beach_deco_palm.png` in `requests/DT-688.md`
   goes to `assets/incoming/DT-688/beach_deco_palm.png`. Use exactly that file name.
5. When every image of a request is saved, change that request's line `- status: open` (or `partial`) to `- status: delivered`.
   If you could only make some of them, leave the status as it is and say which ones are missing.
6. Commit with a message like `chore: DT-688 の絵を incoming に置いた`, and push.
   Pushing to `master` is best. A separate branch or a pull request is also fine (Claude looks at every branch);
   just tell the user the branch name.
7. Do **not** edit anything else (no game code, no files directly under `assets/`, no `- done:` lines).
   Claude finishes the images (cropping, resizing) and places them in the game.

## Image rules

- **Background**
  - `- background: green` (the default): a **transparent background** PNG is best.
    If you cannot make it transparent, use a **solid flat pure green (#00FF00)** background, with no gradient, ground, shadow or pattern.
    Never white, grey, checkerboard-painted, or a scene.
  - `- background: black`: a solid pure black (#000000) background (used for glows and light effects; black becomes transparent).
- **Size**: generate at your normal size (1024 px is fine). Claude shrinks it to `- size:` px (long side) afterwards,
  so keep the shapes **bold and readable when small** — thick dark outlines, high contrast, few tiny details.
- **One subject, centred**, with an empty margin on all four sides. No text, no frame, no signature.
- **`- view: top`** (the default) means the game's top-down view. Add this to your image prompt:
  > Strict overhead map view: the camera is directly above, looking straight down. Only the top surfaces are visible —
  > no perspective, no side faces. Flat cel-shaded illustration, bold clean silhouette, thick dark ink outlines, high contrast,
  > no painterly texture. The forward direction of the subject points toward the TOP of the image.
- **`- view: raw`** means use the `prompt` as it is (for icons, effects and other non-map images).
- If a request has `- reference:` lines, look at those existing images in the repository and match their style.

## Request format (for reference)

See `TEMPLATE.md`. Fields under each `## <file name>`:
`prompt` (what to draw), `size` (final long side in px), `background` (green / black), `view` (top / raw),
`reference` (optional existing images to match), `done` (added by Claude after finishing — skip those).

---

## 日本語メモ（スタジオ向け）

- この README は ChatGPT がそのまま読んで動く手順書。英語なのは ChatGPT の画像生成への指示がぶれないようにするため
- 依頼票を書く・届いた絵を仕上げる Claude 側の手順は `docs/process/dragon-tide-tools.md` の「ChatGPT に絵を頼む」（DT-688）
- Shooter が ChatGPT に言う一言：「game-studio の prototypes/dragon-tide/assets/requests/README.md を読んで、依頼を処理して」
