import shutil
import subprocess
import tempfile
from pathlib import Path

OUT_DIR = Path("public/audio/voices")

PROFILES = {
    # 川伯：親切沉穩的台味大叔聲線（降音高與共振峰 + 溫暖低頻）
    "chuan-uncle": {
        "voice": "Meijia",
        "rate": "165",
        "filter": (
            "asetrate=22050*0.73,aresample=22050,atempo=1.32,"
            "highpass=f=85,equalizer=f=180:width_type=o:width=1.4:g=3.5,"
            "equalizer=f=3200:width_type=o:width=1.2:g=-2,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
    # 8+9 男：爽朗俐落的街頭少年聲線（中低音高 + 俐落語速）
    "89-man": {
        "voice": "Meijia",
        "rate": "205",
        "filter": (
            "asetrate=22050*0.81,aresample=22050,atempo=1.24,"
            "highpass=f=95,equalizer=f=220:width_type=o:width=1.4:g=2,"
            "equalizer=f=2600:width_type=o:width=1.2:g=2.5,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
    # 8+9 妹：活潑清亮的少女聲線（微高音高 + 明亮人聲）
    "89-woman": {
        "voice": "Meijia",
        "rate": "195",
        "filter": (
            "asetrate=22050*1.09,aresample=22050,atempo=0.95,"
            "highpass=f=120,equalizer=f=3500:width_type=o:width=1.2:g=2.5,"
            "loudnorm=I=-16:TP=-1.5:LRA=11"
        ),
    },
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
                    "-af", profile["filter"],
                    "-ac", "1", "-ar", "24000", "-b:a", "64k",
                    str(mp3),
                ],
                check=True,
            )
            print(f"OK {mp3.name} ({mp3.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
