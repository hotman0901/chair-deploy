import shutil
import subprocess
import tempfile
from pathlib import Path

OUT_DIR = Path("public/audio/voices")

# macOS built-in Taiwanese Mandarin voices, one per character. Levels are matched, nothing else is altered.
FILTER = "loudnorm=I=-16:TP=-1.5:LRA=11"
PROFILES = {
    "chuan-uncle": {"voice": "Grandpa (中文（台灣）)", "rate": "165"},
    "89-man": {"voice": "Reed (中文（台灣）)", "rate": "205"},
    "89-woman": {"voice": "Shelley (中文（台灣）)", "rate": "195"},
}

LINES = [
    ("chuan-uncle", "start", "各位同學，安全帶繫好，出發囉！"),
    ("chuan-uncle", "overtook", "有沒有想偶？"),
    ("chuan-uncle", "passed", "你們會喜歡我的早安圖嗎？"),
    ("chuan-uncle", "boost", "老當益壯，衝啊！"),
    ("chuan-uncle", "hit", "哎唷喂，差點翻車！"),
    ("chuan-uncle", "finish", "各位辛苦了，早安順心！"),

    ("89-man", "start", "別擋路喔，今天這條街我包了！"),
    ("89-man", "overtook", "椅子才塑膠啦！"),
    ("89-man", "passed", "你當我塑膠喔？"),
    ("89-man", "boost", "全油門啦，看我尾燈！"),
    ("89-man", "hit", "誰放的三角錐啦！"),
    ("89-man", "finish", "輕鬆啦，這條街我坐鎮！"),

    ("89-woman", "start", "開拍囉，大家看鏡頭！"),
    ("89-woman", "overtook", "哥，你退後一點，我要入鏡。"),
    ("89-woman", "passed", "哥，你不是說要等我？"),
    ("89-woman", "retook", "哥，剛剛那段刪掉，現在重拍。"),
    ("89-woman", "boost", "濾鏡開起來，衝呀！"),
    ("89-woman", "hit", "欸！不要弄壞我的妝啦！"),
    ("89-woman", "finish", "完美收工，記得幫我按讚喔！"),
]


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    raw_dir = OUT_DIR / "raw"
    if raw_dir.exists():
        shutil.rmtree(raw_dir)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        for driver, cue, text in LINES:
            profile = PROFILES[driver]
            aiff = tmp_path / f"{driver}-{cue}.aiff"
            mp3 = OUT_DIR / f"{driver}-{cue}.mp3"
            subprocess.run(
                ["say", "-v", profile["voice"], "-r", profile["rate"], "-o", str(aiff), text],
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-loglevel", "error",
                    "-i", str(aiff),
                    "-af", FILTER,
                    "-ac", "1", "-ar", "24000", "-b:a", "64k",
                    str(mp3),
                ],
                check=True,
            )
            print(f"OK {mp3.name} ({mp3.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
