"""Rebuild the original illustrated demo with Pillow, NumPy and FFmpeg."""
import math
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / 'app' / 'assets'
W, H, FPS, SECONDS = 960, 540, 24, 15
font_path = '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'
cinema_font = ImageFont.truetype(font_path, 22)
title_font = ImageFont.truetype(font_path, 36)
small_font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 15)
rng = np.random.default_rng(23)
v, u = np.mgrid[0:H, 0:W]
# Painted night sky and off-center glow behind the theatre.
glow = np.exp(-((u-555)**2/162000 + (v-318)**2/34000))
sky = np.stack([17+38*v/H+143*glow, 20+7*v/H+51*glow, 45+11*v/H+46*glow], axis=-1)
stars = [(int(rng.integers(W)),int(rng.integers(8,242))) for _ in range(160)]
grain = rng.normal(0,1.7,(H,W,1))
BASE = Image.fromarray(np.uint8(np.clip(sky + grain,0,255)))
d = ImageDraw.Draw(BASE)
for x,y in stars:
 d.point((x,y), fill=(177,144,159))
d.ellipse((687,52,733,98), fill='#f2c9a4')
# Distant terraces and windows at different depths.
for layer, floor in enumerate((334,359,381)):
 x=-22
 while x<W:
  w=int(rng.integers(38,92)); y=floor-int(rng.integers(20,83)); color=['#584557','#423747','#302d3c'][layer]
  d.rectangle((x,y,x+w,floor),fill=color)
  d.line((x-2,y,x+w+2,y),fill='#84616b',width=2)
  for xx in range(x+7,x+w-6,14):
   if rng.random()<.46: d.rectangle((xx,y+8,xx+3,y+15),fill='#d3a383')
  x+=w+2
d.polygon([(0,370),(960,370),(960,540),(0,540)],fill='#252939')
for i in range(70):
 y=int(rng.integers(379,539));x=int(rng.integers(0,W))
 d.line((x,y,x+int(rng.integers(2,27)),y),fill='#45404c',width=1)
# Art deco premiere theatre, painted in layers.
d.rectangle((278,237,694,375),fill='#a47775')
d.rectangle((289,244,683,374),fill='#754f5e')
d.rectangle((318,205,653,252),fill='#c39787')
d.rectangle((330,212,642,244),fill='#654453')
for x in (340,627):
 d.rectangle((x,216,x+4,242),fill='#ddb493')
d.text((485,226),'A S T E R',anchor='mm',font=cinema_font,fill='#ffe6b8')
d.rectangle((272,254,700,281),fill='#c78c80')
d.rectangle((266,258,706,271),fill='#e5b18e')
for x in range(273,706,10):d.ellipse((x,262,x+3,265),fill='#fff0ba')
for x in (299,359,609,669):
 d.rectangle((x,283,x+5,370),fill='#bc8f81')
for x in (316,390,544,621):
 d.rectangle((x,293,x+27,347),fill='#402f40',outline='#cf9c83',width=2)
 d.rectangle((x+4,298,x+23,337),fill='#75525f')
for x in (432,470,508):
 d.rectangle((x,285,x+34,373),fill='#ebb88c',outline='#443742',width=3)
 d.rectangle((x+4,293,x+30,350),fill='#f6d5a3',outline='#bb8f77',width=1)
for y in range(375,385,3):d.line((275-(y-375),y,700+(y-375),y),fill='#b18c88')
d.polygon([(442,384),(526,384),(667,540),(300,540)],fill='#805165')
d.line((442,384,300,540),fill='#c38b8e',width=2)
d.line((526,384,667,540),fill='#c38b8e',width=2)
def palm(x,y,h,direction):
 for i in range(h):
  shift=direction*16*((h-i)/h)**2
  d.line((x+shift-4,y-h+i,x+shift+4+i//47,y-h+i),fill='#212333')
 top=x+direction*16
 for ang in np.linspace(0,2*math.pi,13,endpoint=False):
  pts=[]
  for t in np.linspace(0,1,23):
   a=ang;xx=top+math.cos(a)*72*t;yy=y-h+(math.sin(a)*37-49)*t+54*t*t
   pts.append((xx,yy))
  d.line(pts,fill='#252537',width=3)
  for k in range(4,20,2):
   xx,yy=pts[k];d.line((xx,yy,xx+9*math.cos(ang),yy+10),fill='#252537',width=2)
palm(149,379,144,1);palm(788,388,161,-1)
def person(draw,x,y,scale,dress):
 col='#202433'
 draw.ellipse((x-4*scale,y-35*scale,x+4*scale,y-27*scale),fill=col)
 if dress:draw.polygon([(x-3*scale,y-27*scale),(x+3*scale,y-27*scale),(x+10*scale,y-3*scale),(x-10*scale,y-3*scale)],fill=col)
 else:draw.rounded_rectangle((x-6*scale,y-27*scale,x+6*scale,y-13*scale),radius=2,fill=col)
 for offset in (-3,3):draw.line((x+offset*scale,y-14*scale,x+offset*scale,y),fill=col,width=max(2,int(3*scale)))
def scene(t, titles=True):
 im=BASE.convert('RGBA');layer=Image.new('RGBA',im.size); pen=ImageDraw.Draw(layer)
 for n,(x,offset) in enumerate(((298,-1),(670,1))):
  stop=x+offset*(140+100*math.sin(t*.32+n))
  pen.polygon([(x,252),(stop-53,0),(stop+53,0)],fill=(255,230,182,21))
 im=Image.alpha_composite(im,layer);pen=ImageDraw.Draw(im)
 for shift,dress in ((-10,True),(10,False)):
  person(pen,483+shift,419-1.7*t,1.0-.016*t,dress)
 zoom=1+.004*t; cw,ch=int(W/zoom),int(H/zoom);offx=(W-cw)//2;offy=(H-ch)//2
 im=im.crop((offx,offy,offx+cw,offy+ch)).resize((W,H),Image.Resampling.BILINEAR)
 if titles:
  beats=[(0,4.8,'They met outside this cinema.'),(5,9.7,'One ticket. Two seats.'),(10,15,'Tonight, the doors open for them.')]
  for a,b,words in beats:
   if a<=t<b:
    alpha=int(255*max(0,min(1,(t-a)*2,(b-t)*2)))
    overlay=Image.new('RGBA',im.size);brush=ImageDraw.Draw(overlay)
    brush.rectangle((0,444,W,H),fill=(17,20,29,int(alpha*.78)))
    brush.text((W/2,489),words,font=title_font,anchor='mm',fill=(255,239,217,alpha))
    im=Image.alpha_composite(im,overlay)
 return im.convert('RGB')
def write_music(path):
 rate=32000
 t=np.arange(rate*SECONDS)/rate
 samples=np.zeros_like(t)
 for i,notes in enumerate(((50,57,62,65),(46,53,58,62),(48,55,60,64),(53,57,60,65))):
  for j,m in enumerate(notes):
   start=i*3.75+j*.22
   dt=np.maximum(0,t-start)
   f=440*2**((m-69)/12)
   env=(1-np.exp(-dt*18))*np.exp(-dt*.72)*(t>=start)
   samples+=.065*env*(np.sin(2*np.pi*f*dt)+.19*np.sin(4*np.pi*f*dt))
 samples*=np.minimum(1,(SECONDS-t)*1.7)
 with wave.open(str(path),'wb') as snd:
  snd.setparams((1,2,rate,0,'NONE',''));snd.writeframes((np.clip(samples,-1,1)*32767).astype('<i2').tobytes())
if __name__=='__main__':
 OUT.mkdir(exist_ok=True)
 scene(3,False).save(OUT/'cinema-poster.jpg',quality=91)
 with tempfile.TemporaryDirectory() as temp:
  music=Path(temp)/'score.wav';write_music(music)
  cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i',str(music),'-c:v','libx264','-preset','veryfast','-crf','22','-pix_fmt','yuv420p','-c:a','aac','-b:a','80k','-movflags','+faststart',str(OUT/'cinema-excerpt.mp4')]
  proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
  for i in range(FPS*SECONDS):proc.stdin.write(scene(i/FPS).tobytes())
  proc.stdin.close()
  if proc.wait():raise RuntimeError('FFmpeg failed')
