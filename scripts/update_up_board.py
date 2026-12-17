import re, html, urllib.request, urllib.parse
from datetime import date
from pathlib import Path
from html.parser import HTMLParser
class Rows(HTMLParser):
 def __init__(self):
  super().__init__(); self.rows=[]; self.row=None
 def handle_starttag(self,t,a):
  if t=='tr': self.row=['',[]]
  if t=='a' and self.row is not None:
   self.row[1].append(dict(a).get('href',''))
 def handle_data(self,d):
  if self.row is not None: self.row[0]+=' '+d.strip()
 def handle_endtag(self,t):
  if t=='tr' and self.row is not None: self.rows.append(self.row); self.row=None
def get(u):
 with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'SarkariJobAlert link monitor'}),timeout=15) as r: return r.read()
base='https://upmsp.edu.in/'
p=Rows()
try:
 p.feed(get(base).decode('utf-8',errors='replace'))
except (OSError, ValueError) as e:
 raise SystemExit(f'Official UPMSP source unavailable; previous page kept: {e}')
today=date.today()
exam_year=today.year + (today.month >= 7)
items=[]
for label,urls in p.rows:
 label=' '.join(label.split())
 if not re.search(rf'(?<!\d){exam_year}(?!\d)',label): continue
 if re.search(r'के[न्]+द्र निर्धारण|केंद्र निर्धारण',label) and 'अन्तिम सूची' not in label and 'अंतिम सूची' not in label: continue
 if not re.search(r'परीक्षा कार्यक्रम|समय सारिणी|समय सारणी|प्रवेश पत्र|प्रवेशपत्र|परीक्षाफल|मॉडल पेपर|पाठ्यक्रम|प्रयोगात्मक परीक्षा|परीक्षा के[न्]+द्र|परीक्षा केंद्र',label): continue
 for u in urls:
  u=urllib.parse.urljoin(base,u)
  parsed=urllib.parse.urlparse(u)
  if parsed.scheme != 'https' or parsed.hostname not in ('upmsp.edu.in','www.upmsp.edu.in') or not parsed.path.lower().endswith('.pdf'): continue
  if u in [x[1] for x in items]: continue
  try:
   if not get(u).startswith(b'%PDF'): continue
  except Exception: continue
  items.append((label,u));break
 if len(items)>=5: break
if not items: raise SystemExit('No verified notices; preserving previous page')
f=Path('up-board/index.html');s=f.read_text()
block='<ul>'+''.join('<li><a href="'+html.escape(u,quote=True)+'">'+html.escape(t)+'</a></li>' for t,u in items)+'</ul><p><a href="'+base+'">सभी आधिकारिक सूचनाएँ</a></p>'
updated,count=re.subn(r'<!-- UPDATES_START -->.*?<!-- UPDATES_END -->',lambda m:'<!-- UPDATES_START -->'+block+'<!-- UPDATES_END -->',s,flags=re.S)
if count != 1: raise SystemExit('UP Board notice block missing or ambiguous; previous page kept')
if updated != s: f.write_text(updated,encoding='utf-8')
