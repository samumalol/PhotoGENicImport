"""Render a captioned demo from captured React UI screens; no camera claims."""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'video-tools'))
from PIL import Image, ImageDraw, ImageFont, ImageOps
import imageio_ffmpeg

W, H, FPS = 1280, 720, 24
BG = '#101415'
WHITE = '#f4f5f2'
MUTED = '#aab5af'
GREEN = '#baddab'
FONT = Path('C:/Windows/Fonts')
def font(size, bold=False):
    return ImageFont.truetype(str(FONT / ('segoeuib.ttf' if bold else 'segoeui.ttf')), size)

def text(draw, xy, value, size, color=WHITE, bold=False):
    draw.text(xy, value, font=font(size, bold), fill=color)

def screen(filename, title, subtitle):
    frame = Image.new('RGB', (W,H), BG)
    draw = ImageDraw.Draw(frame)
    text(draw, (64, 30), title, 32, bold=True)
    text(draw, (64, 77), subtitle, 19, MUTED)
    shot = Image.open(ROOT / 'design' / filename).convert('RGB')
    shot = ImageOps.contain(shot, (1152, 520), Image.Resampling.LANCZOS)
    x, y = (W-shot.width)//2, 132 + (520-shot.height)//2
    frame.paste(shot, (x,y))
    draw.rounded_rectangle((x-1,y-1,x+shot.width,y+shot.height), radius=12, outline='#3b4541', width=1)
    text(draw, (64,676), 'PhotoGENic  /  React prototype', 16, MUTED)
    text(draw, (815,676), 'Sample advice · No camera connected', 16, MUTED)
    return frame

def title_card(final=False):
    frame = Image.new('RGB',(W,H),BG)
    draw = ImageDraw.Draw(frame)
    text(draw,(80,150),'PhotoGENic',64,bold=True)
    text(draw,(84,260),'One clear suggestion for your next shot.',35,GREEN)
    text(draw,(84,334),'Landscape coaching for photographers.',26,MUTED)
    if final:
        text(draw,(84,440),'Look. Reposition. Shoot again.',36,bold=True)
    else:
        text(draw,(84,440),'Photo overlay · Shooting map · Last shot',26)
    text(draw,(84,626),'React UI demo · Mock photo and guidance · Not live tracking',18,MUTED)
    return frame

scenes = [
    (title_card(), 3),
    (screen('video-guidance.jpg','One movement. One reason.','A suggested camera position stays beside the guidance.'),5),
    (screen('react-photo-unprotected.jpg','Bright backgrounds compete with the text.','Contrast protection off — smaller labels are harder to read.'),3),
    (screen('video-guidance.jpg','Keep the photo. Protect the guidance.','A dark gradient helps the text and map stand out.'),5),
    (screen('video-review.jpg','Your photograph is one tap away.','Open Last shot to review the photo, then return to shooting.'),5),
    (title_card(True),3),
]
output = ROOT / 'video' / 'PhotoGENic-demo.mp4'
encoder = imageio_ffmpeg.get_ffmpeg_exe()
command = [encoder,'-y','-f','rawvideo','-vcodec','rawvideo','-s',f'{W}x{H}',
           '-pix_fmt','rgb24','-r',str(FPS),'-i','-','-an','-c:v','libx264',
           '-preset','fast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(output)]
with (ROOT / 'video' / 'encode.log').open('w') as log:
    process = subprocess.Popen(command,stdin=subprocess.PIPE,stderr=log)
    for index,(frame,duration) in enumerate(scenes):
        for n in range(duration*FPS):
            if index and n < 10:
                rendered = Image.blend(scenes[index-1][0],frame,(n+1)/10)
            else:
                rendered = frame
            process.stdin.write(rendered.tobytes())
    process.stdin.close()
    if process.wait() != 0:
        raise RuntimeError('Video encoding failed; see encode.log')
scenes[1][0].save(ROOT / 'video' / 'poster.jpg',quality=92)
print(f'Created {output} — 24 seconds, 1280×720, 24 fps')
check = subprocess.run([encoder,'-v','error','-i',str(output),'-f','null','-'],capture_output=True,text=True)
if check.returncode or check.stderr:
    raise RuntimeError(check.stderr or 'Decode failed')
print('Full video decode passed.')
