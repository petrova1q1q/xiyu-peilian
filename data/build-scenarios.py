#!/usr/bin/env python3
"""Build scenarios.json for the Spanish business-lunch tutor app.
Sources (read-only):
- pilot 3 passages: data/pilot-*.json (Notion fetch snapshots)
- round-2 3 passages: scenario-20261210-args.json (Notion build args)
- word list: ~/workspace/user/files/4000.xlsx (EN col0, ES col1, ZH col4)
Output: scenarios.json next to this script.
"""
import json, re, glob
import openpyxl

BASE = '/home/hatch/workspace/merry-shipmas/spanish-tutor/data'
ARGS = '/home/hatch/workspace/goals/english-spanish-learning-corpus/hidden_files/scenario-20261210-args.json'
XLSX = '/home/hatch/workspace/user/files/4000.xlsx'

STOP = set('''a an the and or but so if then than that this it its is are was were be been being
have has had do does did will would can could should may might i you he she we they him her his their
my your our us me in on at to of for with from by as about after before when where who what which how
not no yes very much more most some any all each every other another first next last also too only just
now here there then once twice'''.split())

# --- word list EN -> (ES, ZH) ---
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb.active
wordmap = {}
for row in ws.iter_rows(min_row=2, values_only=True):
    if not row or not row[0]:
        continue
    en = str(row[0]).strip().lower()
    es = str(row[1]).strip() if len(row) > 1 and row[1] else ''
    zh = str(row[4]).strip() if len(row) > 4 and row[4] else ''
    if en and en not in wordmap:
        wordmap[en] = (es, zh)
print('wordlist entries:', len(wordmap))

def vocab_from_en(en_text, limit=12):
    """Words in the EN passage that are in the 4000 list, content words first."""
    tokens = re.findall(r"[a-z]+(?:'[a-z]+)?", en_text.lower())
    seen, out = set(), []
    for t in tokens:
        if t in STOP or t in seen:
            continue
        seen.add(t)
        if t in wordmap and wordmap[t][0]:
            out.append({'en': t, 'es': wordmap[t][0], 'zh': wordmap[t][1]})
    # prefer longer / content words: sort by length desc, keep order otherwise
    out.sort(key=lambda w: -len(w['en']))
    return out[:limit]

def parse_vocab_list(content):
    """Parse '## 生词' section lines: EN — ES — ZH."""
    m = re.search(r'## 生词.*?\n(.*?)\n## ', content, re.S)
    if not m:
        m = re.search(r'## 生词.*?\n(.*)', content, re.S)
    vocab = []
    if m:
        for line in m.group(1).splitlines():
            line = line.strip().lstrip('-').strip()
            parts = [p.strip() for p in line.split('—')]
            if len(parts) == 3 and parts[0]:
                vocab.append({'en': parts[0], 'es': parts[1], 'zh': parts[2]})
    return vocab

def parse_props(text):
    m = re.search(r'<properties>\n(.*?)</properties>', text, re.S)
    return json.loads(m.group(1)) if m else {}

def parse_content(text):
    m = re.search(r'<content>\n(.*?)</content>', text, re.S)
    return m.group(1) if m else ''

scenarios = []

# --- pilot 3 (Notion fetch snapshots) ---
for f in sorted(glob.glob(f'{BASE}/pilot-*.json')):
    d = json.load(open(f))
    inner = json.loads(d['content'][0]['text'])
    props = parse_props(inner['text'])
    en = props.get('英文短文', '')
    scenarios.append({
        'id': 'pilot-' + props.get('标题', ''),
        'title': props.get('标题', ''),
        'level': props.get('难度', '初级'),
        'theme': props.get('主题', '商务午餐'),
        'en': en,
        'es': props.get('西语短文', ''),
        'zh': props.get('中文翻译', ''),
        'vocab': vocab_from_en(en, 12),
        'source': 'pilot 2026-11-29',
    })

# --- round-2 3 (build args) ---
args = json.load(open(ARGS))
for pg in args['pages']:
    p = pg['properties']
    scenarios.append({
        'id': 'r2-' + p['标题'],
        'title': p['标题'],
        'level': p['难度'],
        'theme': p['主题'],
        'en': p['英文短文'],
        'es': p['西语短文'],
        'zh': p['中文翻译'],
        'vocab': parse_vocab_list(pg.get('content', '')),
        'source': 'round-2 2026-12-10',
    })

# order: pilot in story order, then round-2 in story order
order = ['在餐厅见到客户', '点菜与餐桌礼仪', '午饭时谈合作',
         '点主菜与甜点', '午餐时聊聊旅行和家庭', '晚餐庆祝签约成功']
scenarios.sort(key=lambda s: order.index(s['title']))

# client persona + opening line per scenario (AI client opens the chat)
openers = {
    '在餐厅见到客户': {'client': 'Carlos · 墨西哥客户', 'opening': '¡Hola, Elías! Qué bueno verte por fin en persona. Madrid es precioso, ¿verdad?'},
    '点菜与餐桌礼仪': {'client': 'Carlos · 墨西哥客户', 'opening': 'Elías, el menú se ve delicioso. ¿Qué me recomiendas? Tú conoces bien la comida de aquí.'},
    '午饭时谈合作': {'client': 'Carlos · 墨西哥客户', 'opening': 'Bueno, Elías, ya comimos bien. Cuéntame, ¿cómo ves nuestra colaboración? Estoy muy interesado.'},
    '点主菜与甜点': {'client': 'Carlos · 墨西哥客户', 'opening': 'Elías, tengo mucha hambre. ¿Ya sabes qué vas a pedir de plato principal?'},
    '午餐时聊聊旅行和家庭': {'client': 'Carlos · 墨西哥客户', 'opening': 'Elías, me encanta hablar contigo. Cuéntame, ¿tienes familia? ¿Te gusta viajar?'},
    '晚餐庆祝签约成功': {'client': 'Carlos · 合作伙伴', 'opening': '¡Elías, brindemos! Firmamos el contrato y ahora somos socios. ¡Salud!'},
}
for s in scenarios:
    s.update(openers[s['title']])

with open(f'{BASE}/scenarios.json', 'w', encoding='utf-8') as f:
    json.dump({'scenarios': scenarios}, f, ensure_ascii=False, indent=2)

for s in scenarios:
    print(f"{s['title']} [{s['level']}] vocab={len(s['vocab'])} es_chars={len(s['es'])}")
    print('  ', '、'.join(f"{v['es']}({v['zh']})" for v in s['vocab'][:12]))
print('wrote scenarios.json')
