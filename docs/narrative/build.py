"""Build with python -B build.py OUTPUT_DIRECTORY. No network or dependencies."""
from check import ROOT, check, main, side, prefs
from pathlib import Path
import json,sys
check()
out=Path(sys.argv[1])
out.mkdir(exist_ok=True,parents=True)
story=json.dumps(dict(main=main,side=side,prefs=prefs),ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
(out/'WildArk-Amiya-V2.html').write_text((ROOT/'reader.html.in').read_text().replace('__WILDARK_STORY__',story))
labels=dict(prefs)
for data in main.values():
    for rule,kind,txt,*etc in data['lines']:
        if kind=='>':
            labels.setdefault(etc[1],txt)
def render(key,head,lines):
    result=['','### '+'　'.join(head)+'　·　'+key,'']
    for cond,kind,txt,*fields in lines:
        hint=''
        if cond:
            hint='〔'+('未满足 · ' if cond.startswith('!') else '')+labels[cond.lstrip('!')]+'〕'
        if kind=='>':
            line='- '+hint+'**'+txt+'**　→　'+fields[0]
        elif kind=='!':
            line='> '+hint+'编导批注　'+txt
        else:
            line=hint+('**'+kind+'**　' if kind else '')+txt
        result.extend([line,''])
    return '\n'.join(result)
book=(ROOT/'Direction.md').read_text()
for title,script in [('05　主线全分支台本',main),('06　沿途短章与实装条件',side)]:
    book+='\n## '+title+'\n\n方括号内为条件。选项后的英文编号指向场景，不显示给玩家。\n'
    for key,data in script.items():
        book+=render(key,**data)
(out/'WildArk-Amiya-V2-Script.md').write_text(book)
