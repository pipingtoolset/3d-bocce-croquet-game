# Player art: Brad, JBock, Haus, Ari

Make one image per player in your image tool. Attach two things each time:

1. The player's headshot.
2. One existing card as the style reference: `art\players\polo-hero.webp` in the repo folder.

Save each result as a PNG or JPG in `art\players\incoming\` in the repo folder, named `brad`, `jbock` and `haus`. I crop each to the two sizes the app uses (600 x 800 hero, 420 x 560 card), wire them in and replace the photo placeholders.

## Style block (paste at the start of every prompt)

> Stylised 3D cartoon character render in exactly the same style as the attached reference image: smooth soft-plastic skin, large friendly head with a big open smile showing teeth, simplified clean clothing with soft folds, soft studio-quality lighting from the upper left, a long soft shadow on the grass. Full body, standing on a mown lawn with fine grass texture that fills the whole background (no sky, no horizon). Portrait orientation, 3:4. The likeness of the face, hair and skin tone must come from the attached photo of the person. No text, no logo, no frame.

## Brad

> [style block] The person is Brad: ginger hair, short and neatly side-swept; fair, slightly ruddy skin with rosy cheeks; blue eyes; clean-shaven; a round friendly face. Build: noticeably pudgy and soft through the middle with a small round belly, not athletic, a bit shorter and stockier than the reference character. Outfit: light blue short-sleeved polo shirt, untucked; mid-grey chino shorts to just above the knee; navy boat shoes. Pose: playing bocce, leaning slightly forward and holding a red bocce ball low in his right hand, ready to roll it underhand, looking toward the viewer.

## JBock

> [style block] The person is JBock: short brown hair, textured and pushed up at the front; fair skin; light stubble; hazel eyes; a slim face. Build: fit and lean, athletic, about the same height as the reference character. Outfit: orange athletic training T-shirt (moisture-wicking, fitted); navy running shorts; white running shoes with orange stripes. Pose: playing croquet, gripping a wooden croquet mallet with both hands in front of him, the head resting by a blue croquet ball, looking toward the viewer.

## Haus

> [style block] The person is Haus: hair buzzed very short, light brown; fair skin; a short light-brown goatee and moustache; dark sunglasses worn on the face. Build: broad and bulky through the shoulders, chest and arms, strong but not sculpted (little muscle definition), the same height as the reference character. Outfit: casual navy T-shirt; light grey shorts to just above the knee; white tennis shoes. Pose: playing bocce, relaxed stance, holding a green bocce ball in his right hand at waist height, looking toward the viewer.

## Ari

Added 2026-12-14. Done 2026-12-17: his card, hero and mood faces are Matthew's ChatGPT art (`C:\dev\game_content\chatgpt\`). The prompt below is how the first stand-in was replaced; keep it for a redraw. Make his art the same way, from his photo (Cooper has it; keep the photo out of the repo), save it as `ari`, and set `HERO_CROP.ari` and `FACE_CROP.ari` in `lib\portraits.js` again once it is cropped.

> [style block] The person is Ari, a young boy with short sandy-blond hair. Build: a child, slim, far shorter than the reference character (about 4 ft 2 in), with a child's larger head for his body. Outfit: bright red short-sleeved polo shirt, untucked, no logo; charcoal grey track pants; white trainers. Pose: playing croquet, holding a child-size wooden croquet mallet with both hands in front of him, the head resting by a blue croquet ball, looking toward the viewer.

## Checks before saving

- The face matches the photo (hair colour, hairline, facial hair).
- Brad looks shorter and rounder, JBock lean, Haus broad, next to the existing cards.
- Ari looks like a child next to the existing cards, not a small adult.
- Lawn background, no sky, same soft light and shadow as `polo-hero.webp`.

## Clara and Luigi (made-up players, added 2026-12-17)

No photo and no prompt here: Matthew made them in Gemini as framed hero cards and playing scenes. The framed cards carry a rank badge and Precision / Power / Spin bars, which the game does not have, so nothing is cut from them.

- `clara-hero.webp`: the croquet scene, a 3:4 cut round her. The three people watching behind her were covered with hedge and flowers copied from further along the same hedge.
- `clara-card.webp`: one frame of her clip (about 7 seconds in, before the medal and the name ribbon come on), cut clear of the people at its left edge.
- `luigi-hero.webp`: the bocce scene, a 3:4 cut round him. Everything behind him on the left (the people watching, the bench and the lettered board) was covered with hedge, flowers, grass and a plain board copied from the croquet scene, and the scoreboard and the man at the right edge with hedge from the same place.
- `luigi-card.webp`: the head and shoulders of that same picture.

If Matthew makes plain-lawn art of them like the other seven (the style block above, no frame, no text), replace all four and set `HERO_CROP` and `FACE_CROP` again.

## Mood faces

`art\players\<look>-moods.webp` holds four faces of a player (happy, focused, shocked, laughing), each 180 px square, two across and two down. They are cut from Matthew's grid of faces. The third column of that grid (a man in a navy polo) is not in: his outfit matches no player's card. Clara's sheet is cut from her four 2026-12-17 avatar PNGs (`avatars_transparent`): the file named `neutral` is her smile (happy), `focused`, `surprised` (shocked), and the one named `happy` is her laugh (laughing), each the top square of the picture on the same light grey (#e7e7e7) as the others.
