# incoming — images delivered by ChatGPT (Dragon Tide)

ChatGPT puts the generated images here as `incoming/<request id>/<file name>` (for example `incoming/DT-688/beach_deco_palm.png`).
The instructions are in `../requests/README.md`.

Claude finishes them with `python3 tools/finish_sprite_requests.py finish`
(transparent / trim / resize → placed directly under `assets/`) and deletes the originals from here.
Files here are not used by the game.

（日本語：ChatGPT が描いた絵の受け取り口。ゲームは読まない。仕上げて assets/ に置いたら元の絵は消す。DT-688）
