# Image requests for ChatGPT (Dragon Tide)

**ChatGPT: this file is your instruction sheet.** When the user says
"assets/requests の依頼を処理して" (or "process the image requests"), follow the steps below.
Japanese notes for the studio are at the bottom.

## Progress status (both ChatGPT and Claude read and write it)

Each request file has **one** `- status:` line near the top, and a short history in `- log:` lines just below it.
This is how ChatGPT and Claude (both run on a schedule) tell whose turn it is. Keep both up to date.

| status | meaning | whose turn |
|---|---|---|
| `open` | Claude requested the images (also used for a redo request, which has a `- redo-of: DT-xxx` line) | **ChatGPT** |
| `partial` | ChatGPT delivered some of the images | **ChatGPT** (the rest) |
| `delivered` | ChatGPT delivered every image | Claude |
| `received` | Claude finished the images and put them in `assets/` | Claude (putting them in the game) |
| `done` | The images are in the game on `master` | nobody |

- ChatGPT only changes `open` → `partial` / `delivered`, and `partial` → `delivered`. Claude writes every other change.
- Whenever you change the status, add one `- log:` line under the last `- log:` line (or under `- requested:`), in this form:
  `- log: 2026-12-05 10:39 JST chatgpt delivered: 6/6 images (branch chore/dt-659-images)`
  (date and time in Japan time, `chatgpt`, the new status, how many images, and where you pushed: `master` or the branch name).
- A redo is a **new** request file (`DT-xxx-2.md`, with `- redo-of: DT-xxx`) and its own folder `assets/incoming/DT-xxx-2/`.
  Do not reopen an old request.

## What you do

1. Open every `DT-*.md` file in `prototypes/dragon-tide/assets/requests/` whose line `- status:` is `open` or `partial`.
   Ignore `README.md`, `TEMPLATE.md`, and requests whose status is `delivered`, `received` or `done`.
2. **Do not draw an image twice.** If you pushed to a branch last time, `master` may still say `open`.
   Before drawing, check the branch `chore/<request id in lower case>-images` (for example `chore/dt-659-images`): if that branch already has the
   request with `delivered`, or already has the image in `assets/incoming/<request id>/`, skip it. Claude will pick it up.
3. Each `## <file name>` section is **one image**. Skip sections that have a line `- done: yes`.
4. For each image, generate it with your image generation, following the request's `prompt` and the rules below.
5. Save the image as PNG to
   `prototypes/dragon-tide/assets/incoming/<request id>/<file name>`
   — for example the section `## beach_deco_palm.png` in `requests/DT-688.md`
   goes to `assets/incoming/DT-688/beach_deco_palm.png`. Use exactly that file name.
6. Update the status (see the table above): every image saved → `- status: delivered`; only some → `- status: partial`
   (and say which ones are missing). Add the `- log:` line.
7. Commit with a message like `chore: DT-688 の絵を incoming に置いた`, and push.
   Pushing to `master` is best (then Claude sees the status at once). If you cannot push to `master`,
   push to a branch named `chore/<request id in lower case>-images` (for example `chore/dt-684-images`) (Claude looks at every branch); tell the user the branch name.
8. Do **not** edit anything else (no game code, no files directly under `assets/`, no `- done:` lines, no statuses other than the ones in step 6).
   Claude finishes the images (cropping, resizing) and places them in the game.

## Image rules

- **Background**
  - `- background: green` (the default): a **transparent background** PNG is best.
    If you cannot make it transparent, use a **solid flat pure green (#00FF00)** background, with no gradient, ground, shadow or pattern.
    Never white, grey, checkerboard-painted, or a scene.
  - `- background: black`: a solid pure black (#000000) background (used for glows and light effects; black becomes transparent).
  - `- background: full`: an **opaque ground texture that fills the whole square canvas to all four edges**. No transparency, no margin, no border,
    no single subject. It is repeated like tiles, so the left/right edges and the top/bottom edges must join without a visible seam.
- **Size**: generate at your normal size (1024 px is fine). Claude shrinks it to `- size:` px (long side) afterwards,
  so keep the shapes **bold and readable when small** — thick dark outlines, high contrast, few tiny details.
- **One subject, centred**, with an empty margin on all four sides (not for `background: full`). No text, no frame, no signature.
- **`- view: top`** (the default) means the game's top-down view. Add this to your image prompt:
  > Strict overhead map view: the camera is directly above, looking straight down. Only the top surfaces are visible —
  > no perspective, no side faces. Flat cel-shaded illustration, bold clean silhouette, thick dark ink outlines, high contrast,
  > no painterly texture. The forward direction of the subject points toward the TOP of the image.
- **`- view: raw`** means use the `prompt` as it is (for icons, effects and other non-map images).
- If a request has `- reference:` lines, look at those existing images in the repository and match their style.

## Request format (for reference)

See `TEMPLATE.md`. Fields under each `## <file name>`:
`prompt` (what to draw), `size` (final long side in px), `background` (green / black / full), `view` (top / raw),
`reference` (optional existing images to match), `done` (added by Claude after finishing — skip those).
At the top of the file: `status`, `ticket`, `requested`, `redo-of` (only for a redo), and `log` lines.

---

## 日本語メモ（スタジオ向け）

- この README は ChatGPT がそのまま読んで動く手順書。英語なのは ChatGPT の画像生成への指示がぶれないようにするため
- 依頼票を書く・届いた絵を仕上げる Claude 側の手順は `docs/process/dragon-tide-tools.md` の「ChatGPT に絵を頼む」（DT-688）
- **進み具合**（12/5 DT-659 で決めた）：依頼票ごとの `- status:`（open 依頼中 → partial 一部届いた → delivered 全部届いた → received Claude が受け取って仕上げた → done ゲームに組み込み済み）と、
  状態を変えた側が足す `- log:` の行で、ChatGPT と Claude の両方が「次はだれの番か」を判断する。作り直しは新しい依頼票（`DT-xxx-2.md`・`- redo-of:`）。
  Claude 側は `python3 tools/finish_sprite_requests.py` の「次の番」と最後の行「Claude の番の依頼票」で見る（ChatGPT がブランチに置いて master が open のままでも、ブランチの依頼票と届いた絵から判断する）
- Shooter が ChatGPT に言う一言：「game-studio の prototypes/dragon-tide/assets/requests/README.md を読んで、依頼を処理して」（ChatGPT の定期チェックでも同じ）
