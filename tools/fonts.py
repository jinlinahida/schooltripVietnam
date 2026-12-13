"""Check display text coverage with fonttools[woff]."""
from pathlib import Path
from fontTools.ttLib import TTFont
import re
root=Path('node_modules/@fontsource')
body=''.join(p.read_text() for p in [*Path('src').glob('*.ts*'),Path('public/questions.json')])
for family,weights,subsets,text in [
('noto-sans-sc',[600,900],['chinese-simplified','vietnamese'],body),
('lobster',[400],['latin','latin-ext','vietnamese'],'Hành trình Việt Nam'),
('alfa-slab-one',[400],['latin'],'VIETNAM QUEST 0123456789 MEKONG EXPRESS')]:
 for weight in weights:
  known=set()
  for sub in subsets:
   path=root/family/'files'/f'{family}-{sub}-{weight}-normal.woff2'
   known.update(TTFont(path).getBestCmap())
  missing=sorted(set(ord(t) for t in text if t.isprintable() and ord(t) not in known))
  print(family,weight,'missing', ''.join(map(chr,missing)))
